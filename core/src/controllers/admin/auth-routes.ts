import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

const { version } = require('../../../package.json');
const { getRuntimeConfig } = require('../../config/config');
const { getSchedulerRegistrySnapshot } = require('../../services/scheduler');
const { createModuleLogger } = require('../../services/logger');
const adminStore = require('../../models/admin-store');
const userStore = require('../../models/user-store');
const loginAudit = require('../../services/login-audit');
const ipGeo = require('../../services/ip-geo');
const securityPolicy = require('../../services/security-policy');
const { getActiveWebBuildId } = require('./web-version');

const {
    getClientIp,
    issueToken,
    createAuthRequired,
    createAdminRequired,
    getAccId,
    getAuth,
    handleApiError,
} = require('./middleware');

const adminLogger = createModuleLogger('admin');

function mountAuthRoutes(app: Application, ctx: AdminContext): void {
    const authRequired = createAuthRequired(ctx);

    // 统一登录入口：先匹配内置管理员用户名，其余走普通用户校验。
    app.post('/api/login', (req: Request, res: Response) => {
        const { username, password } = req.body || {};
        if (!username || !password) {
            return res.status(401).json({ ok: false, error: '请输入用户名和密码' });
        }

        const clientIp = getClientIp(req);
        const userAgent = String(req.headers['user-agent'] || '');
        // 登录时就后台解析归属地：等浏览器跳到审计页时，缓存里通常已经有省市了
        ipGeo.warm(clientIp);
        const adminInfo = adminStore.getAdminInfo();
        const isAdminLogin = String(username) === adminInfo.username;

        if (isAdminLogin) {
            // 管理员登录 IP 白名单：即便密码泄漏，非白名单来源也拿不到会话。
            if (!securityPolicy.isAdminIpAllowed(clientIp)) {
                adminLogger.warn('管理员登录被 IP 白名单拦截', { username, ip: clientIp });
                loginAudit.recordLoginAudit({
                    username: String(username),
                    role: 'admin',
                    ip: clientIp,
                    action: 'login',
                    result: 'failure',
                    reason: 'ip_not_allowed',
                    userAgent,
                });
                return res.status(403).json({
                    ok: false,
                    error: '当前 IP 不在管理员登录白名单内',
                    errorType: 'ip_forbidden',
                });
            }

            const isNewIp = securityPolicy.getPolicy().flagNewAdminIp
                && !loginAudit.hasSeenAdminLoginIp(clientIp);
            const result = adminStore.validateAdmin(String(username), String(password), clientIp);
            if (result?.error) {
                const statusCode = result.error === 'rate_limit' ? 429 : result.error === 'locked' ? 423 : 401;
                adminLogger.warn('登录失败', { username, error: result.error, ip: clientIp });
                loginAudit.recordLoginAudit({
                    username: String(username),
                    role: 'admin',
                    ip: clientIp,
                    action: 'login',
                    result: 'failure',
                    reason: result.error || result.message,
                    userAgent,
                });
                return res.status(statusCode).json({
                    ok: false,
                    error: result.message,
                    errorType: result.error,
                    remainingMs: result.remainingMs,
                });
            }

            const session = userStore.createSession({
                userId: 'admin',
                username: result.username,
                role: 'admin',
                ip: clientIp,
            });
            const token = session.token;
            ctx.tokens.add(token);
            if (isNewIp) {
                // 新 IP 首次成功登录：单独一条高优先级日志，方便事后回溯「谁第一次从哪进来」。
                adminLogger.warn('管理员从新 IP 登录', { username: result.username, ip: clientIp, userAgent });
            }
            adminLogger.info('超级管理员登录成功', { username: result.username, ip: clientIp, newIp: isNewIp });
            loginAudit.recordLoginAudit({
                username: result.username,
                role: 'admin',
                ip: clientIp,
                action: 'login',
                result: 'success',
                reason: isNewIp ? 'new_ip' : '',
                userAgent,
            });
            return res.json({
                ok: true,
                data: {
                    token,
                    role: 'admin',
                    user: { username: result.username },
                    mustChangePassword: result.mustChangePassword === true,
                    newIp: isNewIp,
                },
            });
        }

        const result = userStore.validateUser(String(username), String(password), clientIp);
        if (!result.ok) {
            adminLogger.warn('用户登录失败', { username, error: result.error, ip: clientIp });
            loginAudit.recordLoginAudit({
                username: String(username),
                role: 'user',
                ip: clientIp,
                action: 'login',
                result: 'failure',
                reason: result.error || result.message,
                userAgent,
            });
            return res.status(401).json({
                ok: false,
                error: result.message,
                errorType: result.errorType,
                remainingMs: result.remainingMs,
            });
        }
        const token = userStore.createSession({
            userId: result.user.id,
            username: result.user.username,
            role: 'user',
            ip: clientIp,
        }).token;
        ctx.tokens.add(token);
        adminLogger.info('用户登录成功', { username: result.user.username, ip: clientIp });
        loginAudit.recordLoginAudit({
            username: result.user.username,
            role: 'user',
            ip: clientIp,
            action: 'login',
            result: 'success',
            userAgent,
        });
        return res.json({
            ok: true,
            data: {
                token,
                role: 'user',
                user: result.user,
                expiresAt: result.user.expiresAt,
                mustChangePassword: result.user.mustChangePassword === true,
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
            }
            return res.json(result);
        }

        const result = userStore.changeUserPassword(auth.userId, String(oldPassword), String(newPassword));
        if (!result.ok) return res.json(result);
        // 改密后作废该用户全部旧 token，签发新 token 返回给前端替换。
        userStore.revokeUserSessions(auth.userId);
        // PersistentTokenSet 不支持遍历，只有内存 Set 才需要按 user-store 清理失效 token
        if (ctx.tokens instanceof Set) {
            for (const token of Array.from(ctx.tokens as Set<string>)) {
                if (!userStore.getSession(token)) ctx.tokens.delete(token);
            }
        }
        const token = userStore.createSession({
            userId: auth.userId,
            username: auth.username,
            role: 'user',
            ip: getClientIp(req),
        }).token;
        ctx.tokens.add(token);
        return res.json({ ok: true, message: '密码修改成功', token });
    });

    app.use('/api', (req: Request, res: Response, next: any) => {
        // /wx-login 整组面向未登录的登录页，放行公开访问（见 wx-login-routes）
        if (req.path === '/login' || req.path === '/register' || req.path === '/game-version'
            || req.path === '/free-claim' || req.path === '/free-claim/config'
            || req.path === '/free-claim/challenge' || req.path === '/login-page-config'
            || req.path === '/wx-login' || req.path.startsWith('/wx-login/')) return next();
        return authRequired(req, res, next);
    });

    app.get('/api/ping', (_req: Request, res: Response) => {
        res.json({ ok: true, data: { ok: true, uptime: process.uptime(), version, webBuildId: getActiveWebBuildId() } });
    });

    // 登录/操作审计（仅超级管理员可看），供追溯谁在什么 IP 登录过、重启过服务。
    app.get('/api/admin/login-audits', createAdminRequired(), async (req: Request, res: Response) => {
        try {
            const data = await loginAudit.listLoginAudits({
                limit: req.query.limit,
                username: req.query.username,
                ip: req.query.ip,
                result: req.query.result,
                action: req.query.action,
                region: req.query.region,
            });
            res.json({ ok: true, data });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // 安全策略 + 在线会话：一次请求拿全，面板设置页直接渲染。
    app.get('/api/admin/security', createAdminRequired(), (req: Request, res: Response) => {
        try {
            const policy = securityPolicy.getPolicy();
            const currentIp = getClientIp(req);
            const currentToken = String(req.headers['x-admin-token'] || '');
            const sessions = userStore.listSessions().map((session: any) => {
                const geo = ipGeo.peek(session.ip || '');
                if (session.ip) ipGeo.warm(session.ip);
                return {
                    token: session.token,
                    username: session.username,
                    role: session.role,
                    ip: session.ip || '',
                    geo,
                    geoText: ipGeo.formatGeo(geo),
                    createdAt: session.createdAt,
                    expiresAt: session.expiresAt,
                    current: session.token === currentToken,
                };
            });
            res.json({
                ok: true,
                data: {
                    policy,
                    currentIp,
                    currentIpAllowed: securityPolicy.isAdminIpAllowed(currentIp),
                    sessions,
                },
            });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.put('/api/admin/security', createAdminRequired(), (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            const currentIp = getClientIp(req);
            const next = securityPolicy.savePolicy({
                adminIpAllowlist: req.body?.adminIpAllowlist,
                adminIpBinding: req.body?.adminIpBinding,
                trustedProxies: req.body?.trustedProxies,
                flagNewAdminIp: req.body?.flagNewAdminIp,
            });
            loginAudit.recordLoginAudit({
                username: auth?.username || 'admin',
                role: 'admin',
                ip: currentIp,
                action: 'policy',
                result: 'success',
                reason: `allowlist=${next.adminIpAllowlist.join(',') || 'ALL'} binding=${next.adminIpBinding}`,
                userAgent: String(req.headers['user-agent'] || ''),
            });
            adminLogger.info('安全策略已更新', {
                ip: currentIp,
                allowlist: next.adminIpAllowlist,
                binding: next.adminIpBinding,
            });
            res.json({
                ok: true,
                data: {
                    policy: next,
                    currentIp,
                    // 把自己关在门外时提前提示，避免保存后一脸懵
                    currentIpAllowed: securityPolicy.isAdminIpAllowed(currentIp),
                },
            });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // 踢下线：单个 token、整个角色、或全部会话。
    app.post('/api/admin/sessions/revoke', createAdminRequired(), (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            const currentToken = String(req.headers['x-admin-token'] || '');
            const targetToken = String(req.body?.token || '');
            const role = req.body?.role === 'admin' || req.body?.role === 'user' ? req.body.role : '';
            const all = req.body?.all === true;

            let revoked = 0;
            if (all) {
                revoked = userStore.revokeAllSessions();
                ctx.tokens.clear();
            } else if (targetToken) {
                userStore.revokeSession(targetToken);
                ctx.tokens.delete(targetToken);
                revoked = 1;
            } else if (role) {
                const before = userStore.listSessions().filter((item: any) => item.role === role).length;
                userStore.revokeRoleSessions(role);
                // PersistentTokenSet 里存的是 token 的 sha256，只能整体清空
                ctx.tokens.clear();
                revoked = before;
            } else {
                return res.status(400).json({ ok: false, error: '请指定要作废的会话' });
            }

            loginAudit.recordLoginAudit({
                username: auth?.username || 'admin',
                role: 'admin',
                ip: getClientIp(req),
                action: 'session',
                result: 'success',
                reason: all ? `revoke_all=${revoked}` : `revoke=${role || targetToken.slice(0, 8)}=${revoked}`,
                userAgent: String(req.headers['user-agent'] || ''),
            });
            res.json({
                ok: true,
                data: {
                    revoked,
                    selfRevoked: all || targetToken === currentToken || role === 'admin',
                },
            });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.get('/api/game-version', async (_req: Request, res: Response) => {
        const { clientVersion, wxClientVersion } = getRuntimeConfig();
        const { getServiceSummary } = require('../../session/ipc');
        res.json({ ok: true, clientVersion, wxClientVersion, botVersion: version, serviceSummary: await getServiceSummary() });
    });

    app.get('/api/auth/validate', (req: Request, res: Response) => {
        const auth = getAuth(req);
        let expiresAt = auth?.expiresAt || 0;
        // 会话有效期最长 7 天，这里向前端展示账号真实到期时间。
        if (auth && auth.role === 'user') {
            const user = userStore.findById(auth.userId);
            if (user) expiresAt = Number(user.expiresAt) || 0;
        }
        res.json({
            ok: true,
            data: {
                valid: !!auth,
                role: auth?.role || '',
                username: auth?.username || '',
                expiresAt,
            },
        });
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
        const auth = getAuth(req);
        const clientIp = getClientIp(req);
        loginAudit.recordLoginAudit({
            username: auth?.username || 'unknown',
            role: (auth?.role as any) || 'unknown',
            ip: clientIp,
            action: 'logout',
            result: 'success',
            userAgent: String(req.headers['user-agent'] || ''),
        });
        if (token) {
            userStore.revokeSession(String(token));
            ctx.tokens.delete(token);
        }
        if (ctx.io && token) {
            for (const socket of ctx.io.sockets.sockets.values()) {
                if (String((socket.data as any).adminToken || '') === String(token)) socket.disconnect(true);
            }
        }
        res.json({ ok: true });
    });

    app.get('/api/user/me', (req: Request, res: Response) => {
        const auth = getAuth(req);
        if (!auth) return res.status(401).json({ ok: false, error: 'Unauthorized' });
        if (auth.role === 'admin') {
            return res.json({ ok: true, data: { ...adminStore.getAdminInfo(), expiresAt: 0 } });
        }
        const user = userStore.findById(auth.userId);
        if (!user) return res.status(401).json({ ok: false, error: '用户不存在' });
        return res.json({ ok: true, data: userStore.publicUser(user) });
    });
}

module.exports = { mountAuthRoutes };
