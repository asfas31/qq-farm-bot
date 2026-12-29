import type { AdminContext } from './context';
export {};

/**
 * Admin panel HTTP server orchestrator.
 * Thin wrapper that wires up Express, routes, Socket.IO, and shared context.
 */
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const { CONFIG } = require('../../config/config');
const { getResourcePath } = require('../../config/runtime-paths');
const { createModuleLogger } = require('../../services/logger');

const { createAdminContext } = require('./context');
const { mountAuthRoutes } = require('./auth-routes');
const { mountAccountRoutes } = require('./account-routes');
const { mountUserRoutes } = require('./user-routes');
const { mountSecurityRoutes } = require('./security-routes');
const { mountNotifyRoutes } = require('./notify-routes');
const { mountPublicQrRoutes, mountAdminQrMetaRoute } = require('./public-qr-routes');
const securityStore = require('../../models/security-store');
const botNotify = require('../../services/bot-notify');
const { getClientIp } = require('./middleware');
const { mountFarmRoutes } = require('./farm-routes');
const { mountFriendRoutes } = require('./friend-routes');
const { mountActivityCenterRoutes } = require('./activity-center-routes');
const { mountCommerceRoutes } = require('./commerce-routes');
const { mountDebugRoutes } = require('./debug-routes');
const { mountUpdateRoutes } = require('./update-routes');
const { mountSystemUpdateRoutes } = require('./system-update-routes');
const { readWebBuildInfo } = require('./web-version');
const { mountWxLoginRoutes } = require('./wx-login-routes');
const { mountQqLoginRoutes } = require('./qq-login-routes');
const { mountGiftCodeRoutes } = require('./giftcode-routes');
const { mountCloseFriendRoutes } = require('./close-friend-routes');
const { mountPluginRoutes } = require('./plugin-routes');
const { mountRestaurantRoutes } = require('./restaurant-routes');
const {
    setupSocketIO,
    emitRealtimeStatus: _emitStatus,
    emitRealtimeLog: _emitLog,
    emitRealtimeAccountLog: _emitAccountLog,
} = require('./socket');

const adminLogger = createModuleLogger('admin');

let ctx: AdminContext | null = null;

function startAdminServer(dataProvider: any): void {
    if (ctx) return;

    ctx = createAdminContext(dataProvider);

    const app = express();
    app.set('trust proxy', true);
    app.use(express.json());

    ctx.app = app;

    app.use((req: any, res: any, next: any) => {
        const allowedOrigins: string[] = CONFIG.ALLOWED_ORIGINS || ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'];
        const origin = req.headers.origin;

        if (origin && allowedOrigins.includes(origin)) {
            res.header('Access-Control-Allow-Origin', origin);
        } else if (!origin) {
            res.header('Access-Control-Allow-Origin', '*');
        }

        res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS, PUT');
        res.header('Access-Control-Allow-Headers', 'Content-Type, x-account-id, x-admin-token, x-proxy-api-key, x-proxy-api-url, x-proxy-app-id');
        res.header('Access-Control-Allow-Credentials', 'true');
        res.header('Access-Control-Max-Age', '86400');

        if (req.method === 'OPTIONS') return res.sendStatus(200);
        next();
    });

    // 安全管理：被封禁的 IP 拦截在 /api 之外，同时记录每个 API 访问 IP 的活跃度
    app.use((req: any, res: any, next: any) => {
        if (!req.path.startsWith('/api')) return next();
        try {
            const ip = getClientIp(req);
            if (securityStore.isBlocked(ip)) {
                securityStore.hitBlocked(ip, req.path);
                void botNotify.notifyEvent('security', {
                    title: '安全告警 · 封禁 IP 尝试访问',
                    content: `被封禁的 IP ${ip} 正在尝试访问面板（${String(req.method || '')} ${String(req.path || '').slice(0, 80)}）。`,
                    key: `blocked:${ip}`,
                    throttleMs: 60 * 60 * 1000,
                    label: '安全告警',
                });
                return res.status(403).json({ ok: false, error: '当前 IP 已被封禁，请联系管理员', errorType: 'ip_blocked' });
            }
            securityStore.touchIp(ip);
        } catch {}
        next();
    });

    const { getWebRootInfo } = require('../../config/runtime-paths');
    const resolveActiveWebDirs = (): string[] => {
        const { webRoot, fallbackRoots } = getWebRootInfo();
        return [webRoot, ...fallbackRoots];
    };
    const staticMiddlewareCache = new Map<string, any>();
    const setNoStoreHeaders = (res: any) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
    };
    const serveDynamicWeb = (req: any, res: any, next: any) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/game-config') || req.path.startsWith('/socket.io')) return next();
        const dirs = resolveActiveWebDirs();
        for (const cached of staticMiddlewareCache.keys()) {
            if (!dirs.includes(cached)) staticMiddlewareCache.delete(cached);
        }
        let idx = 0;
        const step = (err?: any) => {
            if (err) return next(err);
            if (idx >= dirs.length) return next();
            const dir = dirs[idx++];
            let mw = staticMiddlewareCache.get(dir);
            if (!mw) {
                mw = express.static(dir, {
                    setHeaders: (staticRes: any, filePath: string) => {
                        const base = path.basename(filePath).toLowerCase();
                        if (base === 'index.html' || base === 'version.json') {
                            setNoStoreHeaders(staticRes);
                        }
                    },
                });
                staticMiddlewareCache.set(dir, mw);
            }
            mw(req, res, step);
        };
        step();
    };
    const sendDynamicIndex = (res: any, fallbackStatus: number) => {
        for (const dir of resolveActiveWebDirs()) {
            const indexPath = path.join(dir, 'index.html');
            if (fs.existsSync(indexPath)) {
                setNoStoreHeaders(res);
                return res.sendFile(indexPath);
            }
        }
        if (fallbackStatus !== 200) res.status(fallbackStatus);
        res.send('web build not found. Please build the web project.');
    };
    app.get('/version.json', (_req: any, res: any) => {
        setNoStoreHeaders(res);
        const { webRoot } = getWebRootInfo();
        const info = readWebBuildInfo(webRoot);
        if (info) {
            return res.json(info);
        }
        return res.json({ buildId: '', appVersion: '', builtAt: 0 });
    });
    const [webDist] = resolveActiveWebDirs();
    app.use(serveDynamicWeb);
    if (!fs.existsSync(webDist)) {
        adminLogger.warn('web build not found', { webDist });
        app.get('/', (_req: any, res: any) => sendDynamicIndex(res, 200));
    }
    app.use('/game-config', express.static(getResourcePath('gameConfig')));
    // Public game assets are also shipped by the frontend (for example resource-icons).
    app.use('/game-config', (req: any, res: any, next: any) => {
        const dirs = resolveActiveWebDirs();
        let index = 0;
        const serve = (error?: any) => {
            if (error) return next(error);
            if (index >= dirs.length) return next();
            express.static(path.join(dirs[index++], 'game-config'))(req, res, serve);
        };
        serve();
    });

    // Mount route modules
    // 公开的掉线登录二维码（走 3007 端口，免登录但随机 token + 短时有效），必须在 /api 鉴权网关之前注册
    mountPublicQrRoutes(app);
    mountAuthRoutes(app, ctx);
    mountUserRoutes(app, ctx);
    mountSecurityRoutes(app, ctx);
    mountNotifyRoutes(app, ctx);
    mountAdminQrMetaRoute(app, ctx);

    // QQ 机器人事件通知：每日播报/到期提醒依赖账号实时状态，这里把状态查询接入并启动定时器
    botNotify.setStatusProvider((accountId: string) => {
        try {
            return ctx && ctx.provider && typeof ctx.provider.getStatus === 'function' ? ctx.provider.getStatus(accountId) : null;
        } catch {
            return null;
        }
    });
    botNotify.startScheduler();
    mountWxLoginRoutes(app, ctx);
    mountQqLoginRoutes(app, ctx);
    mountFarmRoutes(app, ctx);
    mountFriendRoutes(app, ctx);
    mountAccountRoutes(app, ctx);
    mountActivityCenterRoutes(app, ctx);
    mountCommerceRoutes(app, ctx);
    mountDebugRoutes(app, ctx);
    mountUpdateRoutes(app, ctx);
    mountSystemUpdateRoutes(app, ctx);
    mountGiftCodeRoutes(app, ctx);
    mountCloseFriendRoutes(app, ctx);
    // 餐厅经营工作空间（协议 + 自动化，来自 602832789/qq-farm-bot）
    mountRestaurantRoutes(app, ctx);
    // 活动插件（core/plugins/*）：登记插件路由与 /api/plugins、/plugins 静态资源
    mountPluginRoutes(app, ctx);

    // SPA fallback
    app.get('*', (req: any, res: any) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/game-config')) {
             return res.status(404).json({ ok: false, error: 'Not Found' });
        }
        return sendDynamicIndex(res, 404);
    });

    const port: number = CONFIG.adminPort || 3007;
    ctx.server = app.listen(port, '0.0.0.0', () => {
        adminLogger.info('admin panel started', { url: `http://localhost:${port}`, port });
    });

    // Setup Socket.IO
    setupSocketIO(ctx);

}

async function stopAdminServer(): Promise<void> {
    const server = ctx?.server;
    if (!server) return;
    ctx?.io?.disconnectSockets(true);
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections?.();
    await closed;
}

function emitRealtimeStatus(accountId: string, status: any): void {
    if (!ctx) return;
    _emitStatus(ctx, accountId, status);
}

function emitRealtimeLog(entry: any): void {
    if (!ctx) return;
    _emitLog(ctx, entry);
}

function emitRealtimeAccountLog(entry: any): void {
    if (!ctx) return;
    _emitAccountLog(ctx, entry);
}

module.exports = {
    startAdminServer, stopAdminServer,
    emitRealtimeStatus,
    emitRealtimeLog,
    emitRealtimeAccountLog,
};
