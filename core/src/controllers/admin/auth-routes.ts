import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

const { version } = require('../../../package.json');
const { getRuntimeConfig } = require('../../config/config');
const { getSchedulerRegistrySnapshot } = require('../../services/scheduler');
const { createModuleLogger } = require('../../services/logger');
const adminStore = require('../../models/admin-store');
const userStore = require('../../models/user-store');
const securityStore = require('../../models/security-store');
const botNotify = require('../../services/bot-notify');
const { getActiveWebBuildId } = require('./web-version');

const {
    getClientIp,
    issueToken,
    createAuthRequired,
    getAccId,
    getAuth,
    handleApiError,
} = require('./middleware');

const adminLogger = createModuleLogger('admin');

function mountAuthRoutes(app: Application, ctx: AdminContext): void {
    const authRequired = createAuthRequired(ctx);

    app.post('/api/login', (req: Request, res: Response) => {
        const { username, password } = req.body || {};
        if (!username || !password) {
            return res.status(401).json({ ok: false, error: '请输入用户名和密码' });
        }

        const clientIp = getClientIp(req);
        securityStore.touchIp(clientIp, { username: String(username).slice(0, 64) });
        const adminInfo = adminStore.getAdminInfo();
        if (String(username) === String(adminInfo.username)) {
            const result = adminStore.validateAdmin(String(username), String(password), clientIp);
            if (result?.error) {
                const statusCode = result.error === 'rate_limit' ? 429 : result.error === 'locked' ? 423 : 401;
                adminLogger.warn('登录失败', { username, error: result.error, ip: clientIp });
                securityStore.touchIp(clientIp, { fail: true });
                securityStore.log({ type: 'login_failed', level: 'warn', ip: clientIp, userId: 'admin', username: String(username), role: 'admin', detail: `超级管理员登录失败：${result.message || result.error}` });
                void botNotify.recordLoginFailure(clientIp, String(username));
                return res.status(statusCode).json({
                    ok: false,
                    error: result.message,
                    errorType: result.error,
                    remainingMs: result.remainingMs,
                });
            }
            const session = userStore.createSession({ userId: 'admin', username: result.username, role: 'admin', ip: clientIp });
            const token = session.token;
            ctx.tokens.add(token);
            adminLogger.info('超级管理员登录成功', { username: result.username, ip: clientIp });
            securityStore.touchIp(clientIp, { username: result.username, login: true });
            securityStore.log({ type: 'login_success', level: 'info', ip: clientIp, userId: 'admin', username: result.username, role: 'admin', detail: '超级管理员登录成功' });
            return res.json({
                ok: true,
                data: {
                    token,
                    role: 'admin',
                    user: { username: result.username },
                    mustChangePassword: result.mustChangePassword === true,
                },
            });
        }

        const userResult = userStore.validateUser(String(username), String(password), clientIp);
        if (!userResult.ok) {
            adminLogger.warn('用户登录失败', { username, error: userResult.errorType, ip: clientIp });
            securityStore.touchIp(clientIp, { fail: true });
            securityStore.log({ type: 'login_failed', level: 'warn', ip: clientIp, username: String(username), role: 'user', detail: `用户登录失败：${userResult.message || userResult.error || '用户名或密码错误'}` });
            void botNotify.recordLoginFailure(clientIp, String(username));
            return res.status(401).json({
                ok: false,
                error: userResult.message || userResult.error || '用户名或密码错误',
                errorType: userResult.errorType,
                remainingMs: userResult.remainingMs,
            });
        }
        const userToken = userStore.createSession({
            userId: userResult.user.id,
            username: userResult.user.username,
            role: 'user',
            ip: clientIp,
        }).token;
        // 普通用户会话只存 sessions.json，不放进 ctx.tokens：
        // ctx.tokens 是上限 32 条的持久化管理员令牌集合（session-tokens.ts），用户登录塞进去会把管理员/其他用户挤掉线。
        adminLogger.info('用户登录成功', { username: userResult.user.username, ip: clientIp });
        securityStore.touchIp(clientIp, { username: userResult.user.username, login: true });
        securityStore.log({ type: 'login_success', level: 'info', ip: clientIp, userId: userResult.user.id, username: userResult.user.username, role: 'user', detail: '用户登录成功' });
        return res.json({
            ok: true,
            data: {
                token: userToken,
                role: 'user',
                user: userResult.user,
                expiresAt: userResult.user.expiresAt,
            },
        });
    });

    app.post('/api/user/change-password', authRequired, (req: Request, res: Response) => {
        const { oldPassword, newPassword } = req.body || {};
        if (!oldPassword || !newPassword) {
            return res.status(400).json({ ok: false, error: '请提供原密码和新密码' });
        }
        const auth = getAuth(req);
        if (!auth) return res.status(401).json({ ok: false, error: 'Unauthorized' });
        if (auth.role === 'admin') {
            const result = adminStore.changePassword(String(oldPassword), String(newPassword));
            if (result.ok) {
                userStore.revokeRoleSessions('admin');
                ctx.tokens.clear();
                ctx.io?.disconnectSockets(true);
                securityStore.log({ type: 'password_change', level: 'info', ip: getClientIp(req), userId: 'admin', username: auth.username, role: 'admin', detail: '超级管理员修改密码' });
            } else {
                securityStore.log({ type: 'password_change_failed', level: 'warn', ip: getClientIp(req), userId: 'admin', username: auth.username, role: 'admin', detail: `修改密码失败：${result.error || '原密码不正确'}` });
            }
            return res.json(result);
        }
        const result = userStore.changeUserPassword(auth.userId, String(oldPassword), String(newPassword));
        if (!result.ok) {
            securityStore.log({ type: 'password_change_failed', level: 'warn', ip: getClientIp(req), userId: auth.userId, username: auth.username, role: 'user', detail: `修改密码失败：${result.error || '原密码不正确'}` });
            return res.json(result);
        }
        securityStore.log({ type: 'password_change', level: 'info', ip: getClientIp(req), userId: auth.userId, username: auth.username, role: 'user', detail: '用户修改密码' });
        userStore.revokeUserSessions(auth.userId);
        try { ctx.tokens.delete(String(req.headers['x-admin-token'] || '')); } catch {}
        return res.json({ ok: true });
    });

    app.use('/api', (req: Request, res: Response, next: any) => {
        if (req.path === '/login' || req.path === '/game-version' || req.path === '/register'
            || req.path === '/free-claim/info' || req.path === '/free-claim/claim') return next();
        return authRequired(req, res, next);
    });

    app.get('/api/ping', (_req: Request, res: Response) => {
        res.json({ ok: true, data: { ok: true, uptime: process.uptime(), version, webBuildId: getActiveWebBuildId() } });
    });

    app.get('/api/game-version', async (_req: Request, res: Response) => {
        const { clientVersion, wxClientVersion } = getRuntimeConfig();
        const { getServiceSummary } = require('../../session/ipc');
        res.json({ ok: true, clientVersion, wxClientVersion, botVersion: version, serviceSummary: await getServiceSummary() });
    });

    app.get('/api/auth/validate', (_req: Request, res: Response) => {
        res.json({ ok: true, data: { valid: true } });
    });

    app.get('/api/scheduler', async (req: Request, res: Response) => {
        try {
            const id = getAccId(ctx, req);
            if (ctx.provider && typeof ctx.provider.getSchedulerStatus === 'function') {
                const data = await ctx.provider.getSchedulerStatus(id);
                return res.json({ ok: true, data });
            }
            return res.json({
                ok: true,
                data: {
                    runtime: getSchedulerRegistrySnapshot(),
                    worker: null,
                    workerError: 'DataProvider does not support scheduler status',
                },
            });
        } catch (e: any) {
            return handleApiError(res, e);
        }
    });

    app.post('/api/logout', (req: Request, res: Response) => {
        const token = (req as any).adminToken;
        if (token) {
            try { userStore.revokeSession(String(token)); } catch {}
            ctx.tokens.delete(token);
        }
        if (ctx.io && token) {
            for (const socket of ctx.io.sockets.sockets.values()) {
                if (String((socket.data as any).adminToken || '') === String(token)) socket.disconnect(true);
            }
        }
        const logoutAuth = getAuth(req);
        securityStore.log({ type: 'logout', level: 'info', ip: getClientIp(req), userId: logoutAuth?.userId, username: logoutAuth?.username || '', role: logoutAuth?.role || '', detail: '退出登录' });
        res.json({ ok: true });
    });

    app.get('/api/user/me', (req: Request, res: Response) => {
        const auth = getAuth(req);
        if (!auth) return res.status(401).json({ ok: false, error: 'Unauthorized' });
        if (auth.role === 'admin') {
            return res.json({ ok: true, data: { ...adminStore.getAdminInfo(), role: 'admin', userId: 'admin' } });
        }
        const user = userStore.getPublicUser(auth.userId);
        if (!user) return res.status(401).json({ ok: false, error: '账号不存在或已到期' });
        return res.json({ ok: true, data: { ...user, role: 'user' } });
    });
}

module.exports = { mountAuthRoutes };
