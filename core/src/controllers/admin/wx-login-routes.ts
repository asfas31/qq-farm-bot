import crypto from 'node:crypto';
import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
import { WxLoginService, getWxCredentialSnapshot } from '../../services/wx-login/service';
import type { ScanStatus, WxLoginSession } from '../../services/wx-login/service';

export { };

const { getClientIp } = require('./middleware');
const { TARGET_APP_ID } = require('../../services/wx-login/constants');
const { wxCredentialHandoff } = require('../../services/wx-login/credential-handoff');
const { getChannel, listChannels, isChannelAvailable } = require('../../services/wx-login/channels/registry');

const TASK_TTL_MS = 110_000;
const MAX_TASKS = 64;
// 登录凭证有效期与任务一致：task 销毁后凭证立即失效
const CODE_TTL_MS = TASK_TTL_MS;
const LOGIN_OK_MESSAGE = 'login:ok';
type Status = ScanStatus | 'ready_for_code' | 'failed' | 'completed';

interface Task {
    id: string;
    createdAt: number;
    status: Status;
    session: WxLoginSession;
    qr: Buffer;
    code?: string;
    codeResult?: any;
    pollPending?: Promise<void>;
    confirmPending?: Promise<void>;
    codePending?: Promise<any>;
}

const tasks = new Map<string, Task>();
// 已签发的登录凭证：code -> openid，登录接口用它校验凭证归属
const issuedCodes = new Map<string, { openid: string; createdAt: number }>();
const wxLogin = new WxLoginService();

function clearSession(task: Task): void {
    wxLogin.destroy(task.session);
    task.code = undefined;
}

function destroy(task: Task): void {
    clearSession(task);
    tasks.delete(task.id);
}

function publicTask(task: Task) {
    const channel = getChannel(task.session.channel);
    return {
        task_id: task.id,
        app_id: TARGET_APP_ID,
        status: task.status,
        channel: channel.id,
        channel_label: channel.label,
        can_refresh: channel.canRefresh,
        expires_at: Math.floor((task.createdAt + TASK_TTL_MS) / 1000),
    };
}

function cleanupTasks(): void {
    const current = Date.now();
    for (const [id, task] of tasks) {
        if (current - task.createdAt > TASK_TTL_MS) {
            clearSession(task);
            tasks.delete(id);
        }
    }
    while (tasks.size > MAX_TASKS) {
        const oldest = tasks.keys().next().value;
        if (oldest === undefined) break;
        const task = tasks.get(oldest);
        if (task) clearSession(task);
        tasks.delete(oldest);
        console.warn(`[wx-login] 扫码任务数超过 ${MAX_TASKS}，已清理最旧任务`);
    }
}

function findTask(req: Request, res: Response): Task | null {
    cleanupTasks();
    const task = tasks.get(String(req.params.taskId || ''));
    if (!task) {
        res.status(404).json({ ok: false, error: 'Login task not found or expired' });
        return null;
    }
    return task;
}

async function createTask(channelId?: unknown): Promise<Task> {
    // cleanupTasks 允许 size 恰好等于 MAX_TASKS，新建前需要再腾出一个位置。
    cleanupTasks();
    if (tasks.size >= MAX_TASKS) {
        const oldest = tasks.values().next().value;
        if (oldest) destroy(oldest);
    }
    const { session, qr } = await wxLogin.createQrSession(typeof channelId === 'string' ? channelId : undefined);
    const task: Task = { id: crypto.randomBytes(32).toString('hex'), createdAt: Date.now(), status: 'waiting', session, qr };
    tasks.set(task.id, task);
    return task;
}

async function poll(task: Task): Promise<void> {
    if (task.status === 'authorized' || task.status === 'ready_for_code' || task.status === 'completed') return;
    task.status = await wxLogin.poll(task.session);
}

async function confirm(task: Task): Promise<void> {
    if (task.status !== 'authorized') throw new Error('Waiting for scan authorization');
    await wxLogin.confirm(task.session);
    task.status = 'ready_for_code';
}

async function consumeCode(task: Task): Promise<void> {
    if (task.status !== 'ready_for_code') throw new Error('Login code is not ready');
    task.code = await wxLogin.issueCode(task.session, TARGET_APP_ID);
}

async function ensurePolled(task: Task): Promise<void> {
    if (!task.pollPending) {
        task.pollPending = poll(task).finally(() => { task.pollPending = undefined; });
    }
    await task.pollPending;
}

async function ensureConfirmed(task: Task): Promise<void> {
    // 不重复调用 ensurePolled：调用方已保证 poll 至少完成一次，
    // 避免 pollPending 被 .finally 清空后再发起第二次 poll 请求。
    if (task.status !== 'authorized') return;
    if (!task.confirmPending) {
        task.confirmPending = confirm(task).finally(() => { task.confirmPending = undefined; });
    }
    await task.confirmPending;
}

function mountWxLoginRoutes(app: Application, ctx: AdminContext): void {
    // 微信扫码登录面向未登录的登录页，整组放行公开访问；
    // task 使用 64 位随机 ID 且 110 秒过期，凭证受 task 链路保护。
    app.use('/api/wx-login', (_req: Request, _res: Response, next: any) => next());

    app.get('/api/wx-login/channels', (_req, res) => {
        res.json({ ok: true, data: { channels: listChannels() } });
    });

    app.post('/api/wx-login/tasks', async (req, res) => {
        if (req.body?.app_id && req.body.app_id !== TARGET_APP_ID) {
            return res.status(400).json({ ok: false, error: 'Unsupported app_id' });
        }
        const requested = req.body?.channel;
        if (requested !== undefined && typeof requested !== 'string') {
            return res.status(400).json({ ok: false, error: 'Unsupported channel' });
        }
        if (typeof requested === 'string' && requested && !listChannels().some((item: any) => item.id === requested)) {
            return res.status(400).json({ ok: false, error: 'Unsupported channel' });
        }
        // 失效渠道在界面上已置灰，这里再挡一次，避免直接调接口拿到一个必然失败的二维码。
        if (typeof requested === 'string' && requested && !isChannelAvailable(requested)) {
            return res.status(400).json({ ok: false, error: '该扫码渠道当前不可用，请改用应用宝、腾讯手游助手或雷电模拟器' });
        }
        try {
            const task = await createTask(requested);
            res.json({ ok: true, data: { ...publicTask(task), qr_url: `/api/wx-login/tasks/${task.id}/qr` } });
        } catch (error: any) {
            res.status(502).json({ ok: false, error: error.message });
        }
    });

    app.get('/api/wx-login/tasks/:taskId/qr', (req, res) => {
        const task = findTask(req, res);
        if (task) res.type('jpeg').send(task.qr);
    });

    app.delete('/api/wx-login/tasks/:taskId', (req, res) => {
        const task = tasks.get(String(req.params.taskId || ''));
        if (!task) return res.status(404).json({ ok: false, error: 'Login task not found or expired' });
        destroy(task);
        return res.json({ ok: true });
    });

    app.get('/api/wx-login/tasks/:taskId/status', async (req, res) => {
        const task = findTask(req, res);
        if (!task) return;
        try {
            await ensurePolled(task);
            const data = publicTask(task);
            if (task.status === 'cancelled' || task.status === 'expired') destroy(task);
            res.json({ ok: true, data });
        } catch (error: any) {
            task.status = 'failed';
            destroy(task);
            res.status(502).json({ ok: false, error: error.message });
        }
    });

    app.post('/api/wx-login/tasks/:taskId/confirm', async (req, res) => {
        const task = findTask(req, res);
        if (!task) return;
        try {
            await ensurePolled(task);
            await ensureConfirmed(task);
            res.json({ ok: true, data: publicTask(task) });
        } catch (error: any) {
            task.status = 'failed';
            destroy(task);
            res.status(502).json({ ok: false, error: error.message });
        }
    });

    app.post('/api/wx-login/tasks/:taskId/code', async (req, res) => {
        const task = findTask(req, res);
        if (!task) return;
        try {
            if (task.codeResult) return res.json({ ok: true, data: task.codeResult });
            if (!task.codePending) {
                task.codePending = (async () => {
                    await ensurePolled(task);
                    if (task.confirmPending) await task.confirmPending;
                    if (task.status !== 'ready_for_code') await ensureConfirmed(task);
                    if (task.status !== 'ready_for_code') throw new Error('Login code is not ready');
                    if (!task.code) await consumeCode(task);
                    issuedCodes.set(task.code!, { openid: task.session.openid || '', createdAt: Date.now() });
                    const credential = getWxCredentialSnapshot(task.session);
                    const autoReloginReady = wxCredentialHandoff.register(task.code, credential);
                    const data = {
                        openid: task.session.openid,
                        app_id: TARGET_APP_ID,
                        code: task.code,
                        nickname: task.session.nickname || '',
                        auto_relogin_ready: autoReloginReady,
                        err_msg: LOGIN_OK_MESSAGE,
                    };
                    // 保留任务与一次性响应快照，供并发/重复请求复用；凭据 session 先销毁。
                    task.codeResult = data;
                    task.status = 'completed';
                    clearSession(task);
                    return data;
                })().finally(() => { task.codePending = undefined; });
            }
            const data = await task.codePending;
            res.json({ ok: true, data });
        } catch (error: any) {
            task.status = 'failed';
            destroy(task);
            res.status(502).json({ ok: false, error: error.message });
        }
    });

    // 微信扫码登录：用一次性 code 直接登录或建号，返回会话 token。
    // code 由 /code 接口签发，仅存在于内存映射中，消费即失效，防止重放。
    app.post('/api/wx-login/login', (req, res) => {
        const body = (req.body && typeof req.body === 'object') ? req.body : {};
        const code = String(body.code || '').trim();
        const openid = String(body.openid || '').trim();
        if (!code || !openid) return res.status(400).json({ ok: false, error: '缺少登录凭证' });

        const issued = issuedCodes.get(code);
        if (!issued || Date.now() - issued.createdAt > CODE_TTL_MS || issued.openid !== openid) {
            return res.status(401).json({ ok: false, error: '登录凭证无效或已过期', errorType: 'invalid_credentials' });
        }
        issuedCodes.delete(code);

        const userStore = require('../../models/user-store');
        const loginAudit = require('../../services/login-audit');
        const ip = getClientIp(req);
        const userAgent = String(req.headers['user-agent'] || '');

        try {
            // 已有微信用户直接登录，没有则建号（默认 1 天，与免费领取一致）
            const existing = userStore.findByWxOpenid(openid);
            let user;
            if (existing) {
                user = existing;
                if (!user.enabled) return res.status(403).json({ ok: false, error: '账号已被禁用', errorType: 'disabled' });
                if (user.expiresAt && user.expiresAt <= Date.now()) return res.status(401).json({ ok: false, error: '账号已到期，请续费后登录', errorType: 'expired' });
            } else {
                const created = userStore.createWxUser({ openid, nickname: String(body.nickname || '').trim(), days: 1 });
                if (!created.ok) return res.status(400).json({ ok: false, error: created.error });
                user = created.user;
            }

            user.lastLoginAt = Date.now();
            const session = userStore.createSession({
                userId: user.id,
                username: user.username,
                role: 'user',
                ip,
            });
            ctx.tokens.add(session.token);

            loginAudit.recordLoginAudit({
                username: user.username,
                role: 'user',
                ip,
                action: 'login',
                result: 'success',
                reason: 'wx_qr',
                userAgent,
            });

            res.json({
                ok: true,
                data: {
                    token: session.token,
                    role: 'user',
                    user: userStore.publicUser(user),
                    expiresAt: user.expiresAt,
                    mustChangePassword: false,
                },
            });
        }
        catch (error: any) {
            loginAudit.recordLoginAudit({
                username: openid,
                role: 'user',
                ip,
                action: 'login',
                result: 'failure',
                reason: String(error?.message || 'wx_login_error'),
                userAgent,
            });
            res.status(500).json({ ok: false, error: error.message });
        }
    });
}

module.exports = { mountWxLoginRoutes };
