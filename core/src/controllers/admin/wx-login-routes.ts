import crypto from 'node:crypto';
import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
import { WxLoginService } from '../../services/wx-login/service';
import type { ScanStatus, WxLoginSession } from '../../services/wx-login/service';

export { };

const { getClientIp } = require('./middleware');

const TARGET_APP_ID = 'wx5306c5978fdb76e4';
const TASK_TTL_MS = 110_000;
// 登录凭证有效期与任务一致：task 销毁后凭证立即失效
const CODE_TTL_MS = TASK_TTL_MS;
type Status = ScanStatus | 'ready_for_code' | 'failed';
interface Task { id: string; createdAt: number; status: Status; session: WxLoginSession; qr: Buffer; code?: string; pending?: Promise<void>; }
const tasks = new Map<string, Task>();
// 已签发的登录凭证：code -> openid，登录接口用它校验凭证归属
const issuedCodes = new Map<string, { openid: string; createdAt: number }>();
const wxLogin = new WxLoginService();

function destroy(task: Task): void { wxLogin.destroy(task.session); task.code = undefined; tasks.delete(task.id); }
function publicTask(task: Task) { return { task_id: task.id, app_id: TARGET_APP_ID, status: task.status, expires_at: Math.floor((task.createdAt + TASK_TTL_MS) / 1000) }; }
function findTask(req: Request, res: Response): Task | null {
    const task = tasks.get(String(req.params.taskId || ''));
    if (!task || Date.now() - task.createdAt > TASK_TTL_MS) { if (task) destroy(task); res.status(404).json({ ok: false, error: 'Login task not found or expired' }); return null; }
    return task;
}
async function createTask(): Promise<Task> {
    const { session, qr } = await wxLogin.createQrSession();
    const task: Task = { id: crypto.randomBytes(32).toString('hex'), createdAt: Date.now(), status: 'waiting', session, qr };
    tasks.set(task.id, task);
    return task;
}
async function poll(task: Task): Promise<void> { if (task.status === 'authorized' || task.status === 'ready_for_code') return; task.status = await wxLogin.poll(task.session); }
async function confirm(task: Task): Promise<void> {
    if (task.status !== 'authorized') throw new Error('Waiting for scan authorization');
    await wxLogin.confirm(task.session);
    task.status = 'ready_for_code';
}
async function consumeCode(task: Task): Promise<void> { if (task.status !== 'ready_for_code') throw new Error('Login code is not ready'); task.code = await wxLogin.issueCode(task.session, TARGET_APP_ID); issuedCodes.set(task.code, { openid: task.session.openid || '', createdAt: Date.now() }); }

function mountWxLoginRoutes(app: Application, ctx: AdminContext): void {
    // 微信扫码登录面向未登录的登录页，整组放行公开访问；
    // task 使用 64 位随机 ID 且 110 秒过期，凭证受 task 链路保护。
    app.use('/api/wx-login', (_req: Request, res: Response, next: any) => next());

    app.post('/api/wx-login/tasks', async (req, res) => { if (req.body?.app_id && req.body.app_id !== TARGET_APP_ID) return res.status(400).json({ ok: false, error: 'Unsupported app_id' }); try { const task = await createTask(); res.json({ ok: true, data: { ...publicTask(task), qr_url: `/api/wx-login/tasks/${task.id}/qr` } }); } catch (error: any) { res.status(502).json({ ok: false, error: error.message }); } });
    app.get('/api/wx-login/tasks/:taskId/qr', (req, res) => { const task = findTask(req, res); if (task) res.type('jpeg').send(task.qr); });
    app.delete('/api/wx-login/tasks/:taskId', (req, res) => {
        const task = tasks.get(String(req.params.taskId || ''));
        if (!task) return res.status(404).json({ ok: false, error: 'Login task not found or expired' });
        destroy(task);
        return res.json({ ok: true });
    });
    app.get('/api/wx-login/tasks/:taskId/status', async (req, res) => { const task = findTask(req, res); if (!task) return; try { if (!task.pending) task.pending = poll(task).finally(() => { task.pending = undefined; }); await task.pending; const data = publicTask(task); if (task.status === 'cancelled' || task.status === 'expired') destroy(task); res.json({ ok: true, data }); } catch (error: any) { task.status = 'failed'; destroy(task); res.status(502).json({ ok: false, error: error.message }); } });
    app.post('/api/wx-login/tasks/:taskId/confirm', async (req, res) => { const task = findTask(req, res); if (!task) return; try { if (!task.pending) task.pending = confirm(task).finally(() => { task.pending = undefined; }); await task.pending; res.json({ ok: true, data: publicTask(task) }); } catch (error: any) { task.status = 'failed'; destroy(task); res.status(502).json({ ok: false, error: error.message }); } });
    app.post('/api/wx-login/tasks/:taskId/code', async (req, res) => { const task = findTask(req, res); if (!task) return; try { if (!task.pending) task.pending = consumeCode(task).finally(() => { task.pending = undefined; }); await task.pending; const data = { openid: task.session.openid, app_id: TARGET_APP_ID, code: task.code, nickname: task.session.nickname || '', err_msg: 'login:ok' }; destroy(task); res.json({ ok: true, data }); } catch (error: any) { task.status = 'failed'; destroy(task); res.status(502).json({ ok: false, error: error.message }); } });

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
