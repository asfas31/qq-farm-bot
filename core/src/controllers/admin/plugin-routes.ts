import type { Application } from 'express';
import type { AdminContext } from './context';
export {};

/**
 * 活动插件宿主（主进程侧）：扫描 core/plugins/<slug>/plugin.json，
 * 加载插件 register(ctx) 登记 provider 与 /api/activity/* 路由，
 * 对外提供 /api/plugins 列表与 /plugins/<slug>/ 前端静态资源。
 */

const fs = require('node:fs');
const path = require('node:path');
const { createAuthRequired, getAccId, handleApiError } = require('./middleware');

const MIME: Record<string, string> = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
};
const ALLOWED_STATIC_EXT = new Set(Array.from(Object.keys(MIME)));

function resolveCoreRoot(): string {
    // 编译后 __dirname = core/dist/controllers/admin；开发 tsx 时 = core/src/controllers/admin
    return path.resolve(__dirname, '..', '..', '..');
}

function stripQuery(value: any): string {
    return String(value || '').split('?')[0].replace(/^\.?\//, '');
}

interface LoadedPlugin {
    slug: string;
    id: string;
    dir: string;
    manifest: any;
    status: 'loaded' | 'error';
    error?: string;
    providers: Map<string, any>;
    routeRegistrars: Array<(ctx: any) => void>;
}

function scanPluginDirs(pluginsDir: string): Array<{ slug: string, dir: string, manifest: any }> {
    const out: Array<{ slug: string, dir: string, manifest: any }> = [];
    try {
        if (!fs.existsSync(pluginsDir)) return out;
        for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const dir = path.join(pluginsDir, entry.name);
            const manifestPath = path.join(dir, 'plugin.json');
            if (!fs.existsSync(manifestPath)) continue;
            let manifest: any = null;
            try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { continue; }
            if (!manifest || manifest.enabled === false) continue;
            out.push({ slug: entry.name, dir, manifest });
        }
    } catch {}
    return out;
}

function buildListEntry(slug: string, manifest: any, status: string, error?: string): any {
    const version = String(manifest.version || '0');
    const fe = manifest.frontend || {};
    const entry = stripQuery(fe.entry);
    const css = stripQuery(fe.css);
    return {
        slug,
        id: String(manifest.id || slug),
        name: String(manifest.name || manifest.id || slug),
        version,
        domain: String(manifest.domain || 'farm'),
        groupId: Number(manifest.groupId) || 0,
        window: manifest.window || null,
        windowText: String(manifest.windowText || ''),
        automation: Array.isArray(manifest.automation) ? manifest.automation : [],
        frontend: {
            entry: entry ? `/plugins/${slug}/${entry}?v=${encodeURIComponent(version)}` : '',
            css: css ? `/plugins/${slug}/${css}?v=${encodeURIComponent(version)}` : '',
        },
        status,
        error: error || '',
    };
}

function mountPluginRoutes(app: Application, ctx: AdminContext): void {
    const authRequired = createAuthRequired(ctx);
    const pluginsDir = path.join(resolveCoreRoot(), 'plugins');
    const loaded: LoadedPlugin[] = [];

    // 插件前端静态资源（自包含 ES 模块 / CSS），只允许读取插件目录下的前端文件
    app.get('/plugins/:slug/*', (req: any, res: any, next: any) => {
        const slug = String(req.params.slug || '');
        if (!/^[\w.-]+$/.test(slug)) return res.status(404).end();
        const pluginDir = path.join(pluginsDir, slug);
        if (!fs.existsSync(path.join(pluginDir, 'plugin.json'))) return next();
        const rel = decodeURIComponent(String(req.params[0] || ''));
        const abs = path.resolve(pluginDir, rel);
        if (!abs.startsWith(pluginDir + path.sep)) return res.status(403).end();
        if (!ALLOWED_STATIC_EXT.has(path.extname(abs).toLowerCase())) return res.status(404).end();
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return res.status(404).end();
        res.setHeader('Content-Type', MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(abs);
    });

    // 已加载插件列表（登录可用，按 domain 过滤）
    app.get('/api/plugins', authRequired, (req: any, res: any) => {
        const domain = String(req.query && req.query.domain ? req.query.domain : '').trim();
        const items = loaded
            .filter(record => record.status === 'loaded')
            .map(record => buildListEntry(record.slug, record.manifest, record.status, record.error))
            .filter(item => !domain || item.domain === domain);
        res.json({ ok: true, data: { plugins: items } });
    });

    // 扫描并加载每个插件
    for (const { slug, dir, manifest } of scanPluginDirs(pluginsDir)) {
        const record: LoadedPlugin = {
            slug,
            id: String(manifest.id || slug),
            dir,
            manifest,
            status: 'loaded',
            providers: new Map(),
            routeRegistrars: [],
        };
        try {
            // 清理 require 缓存，保证源码/重载后取到磁盘最新实现
            for (const key of Object.keys(require.cache)) {
                if (key === dir || key.startsWith(dir + path.sep)) delete require.cache[key];
            }
            const host = {
                callWorkerApi: (accountId: string, method: string, ...args: any[]) => ctx.provider.callWorkerApi(accountId, method, ...args),
                resolveAccountId: (ref: any) => (ctx.provider && typeof ctx.provider.resolveAccountId === 'function'
                    ? ctx.provider.resolveAccountId(ref)
                    : ref),
            };
            const pluginCtx = {
                side: 'main',
                pluginId: record.id,
                host,
                provider: (id: string, api: any) => { record.providers.set(String(id || record.id), api); },
                routes: (registrar: any) => { if (typeof registrar === 'function') record.routeRegistrars.push(registrar); },
                log: (message: any) => console.log(`[plugin:${record.id}] ${message}`),
            };
            const entry = require(path.join(dir, 'index.js'));
            if (!entry || typeof entry.register !== 'function') throw new Error('插件缺少 register(ctx) 入口');
            entry.register(pluginCtx);

            // 路由统一挂上登录鉴权；provider 合并插件的 provider 与宿主状态查询
            const appForPlugin = {
                get: (p: string, h: any) => app.get(p, authRequired, h),
                post: (p: string, h: any) => app.post(p, authRequired, h),
                put: (p: string, h: any) => app.put(p, authRequired, h),
                delete: (p: string, h: any) => app.delete(p, authRequired, h),
            };
            const providerFacade: any = {};
            for (const api of record.providers.values()) Object.assign(providerFacade, api);
            providerFacade.getStatus = (accountId: string) => {
                try { return ctx.provider && typeof ctx.provider.getStatus === 'function' ? ctx.provider.getStatus(accountId) : null; } catch { return null; }
            };
            const routeCtx = {
                app: appForPlugin,
                provider: providerFacade,
                getAccountIdFromRequest: (req: any) => getAccId(ctx, req),
                canAccessAccount: (_accountId: string, _req: any) => true,
                sendProviderError: (res: any, error: any) => handleApiError(res, error),
            };
            for (const registrar of record.routeRegistrars) registrar(routeCtx);
            loaded.push(record);
        } catch (error: any) {
            record.status = 'error';
            record.error = String((error && error.message) || error);
            console.warn(`[plugin:${slug}] 加载失败：${record.error}`);
        }
    }
}

module.exports = { mountPluginRoutes };
