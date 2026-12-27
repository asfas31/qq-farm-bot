import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

/**
 * 安全管理 + 免费领取卡密活动路由（全新设计）。
 *
 * 公开：    GET  /api/free-claim/info            活动信息（当前 IP 能否领取、剩余配额）
 *           POST /api/free-claim/claim           领取免费卡密（可选携带登录 token，登录用户受每用户限领约束）
 * 管理员：  GET  /api/admin/security/overview    安全总览（IP/日志/登录统计）
 *           GET  /api/admin/security/ips         IP 列表（?keyword=&status=blocked|normal）
 *           POST /api/admin/security/ips/block   封禁 IP { ip, note }
 *           POST /api/admin/security/ips/unblock 解封 IP { ip }
 *           POST /api/admin/security/ips/note    备注 IP { ip, note }
 *           POST /api/admin/security/ips/delete  删除 IP 记录 { ip }
 *           GET  /api/admin/security/logs        安全日志（?type=&level=&keyword=&ip=&limit=&offset=）
 *           POST /api/admin/security/logs/clear  清空安全日志
 *           GET  /api/admin/free-claim           活动配置 + 统计 + 领取记录
 *           POST /api/admin/free-claim/config    保存活动配置
 *           POST /api/admin/free-claim/reset     重置活动（清空领取记录）
 */

const userStore = require('../../models/user-store');
const securityStore = require('../../models/security-store');
const freeClaimStore = require('../../models/free-claim-store');
const botNotify = require('../../services/bot-notify');

const {
    getClientIp,
    createAdminRequired,
    getAuth,
    handleApiError,
} = require('./middleware');

function resolveOptionalAuth(ctx: AdminContext, req: Request): { userId: string, username: string, role: 'admin' | 'user' } | null {
    try {
        const token = String(req.headers['x-admin-token'] || '');
        if (!token) return null;
        const session = userStore.getSession(token);
        if (!session) return null;
        if (session.role === 'admin' && !ctx.tokens.has(token)) return null;
        return { userId: String(session.userId), username: String(session.username), role: session.role === 'admin' ? 'admin' : 'user' };
    } catch {
        return null;
    }
}

function adminActor(req: Request): { userId: string, username: string } {
    const auth = getAuth(req);
    return { userId: auth?.userId || 'admin', username: auth?.username || 'admin' };
}

function mountSecurityRoutes(app: Application, ctx: AdminContext): void {
    const adminRequired = createAdminRequired(ctx);

    // ---------------- 免费领取活动：公开接口 ----------------
    app.get('/api/free-claim/info', (req: Request, res: Response) => {
        try {
            const ip = getClientIp(req);
            const auth = resolveOptionalAuth(ctx, req);
            res.json({ ok: true, data: freeClaimStore.getPublicInfo(ip, auth) });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/free-claim/claim', (req: Request, res: Response) => {
        try {
            const ip = getClientIp(req);
            const auth = resolveOptionalAuth(ctx, req);
            const result = freeClaimStore.claim({ ip, auth });
            if (!result.ok) {
                securityStore.touchIp(ip, { username: auth?.username });
                securityStore.log({
                    type: 'free_claim_failed', level: 'warn', ip,
                    userId: auth?.userId, username: auth?.username || '', role: auth?.role || '',
                    detail: `领取免费卡密失败：${result.error || '未知原因'}`,
                });
                return res.status(400).json({ ok: false, error: result.error || '领取失败', errorType: result.errorType || '' });
            }
            securityStore.touchIp(ip, { username: auth?.username, claim: true });
            securityStore.log({
                type: 'free_claim', level: 'info', ip,
                userId: auth?.userId, username: auth?.username || '', role: auth?.role || '',
                detail: `免费领取 ${result.days} 天卡密成功（剩余配额 ${result.remaining}）`,
            });
            void botNotify.notifyEvent('freeClaim', {
                title: `免费领取卡密：${auth?.username || '游客'}`,
                content: `${auth?.username ? `用户 ${auth.username}` : '游客'} 领取了一张 ${result.days} 天免费卡密，IP：${ip}，剩余配额 ${result.remaining} 张。`,
                label: '免费领取通知',
            });
            res.json({ ok: true, data: { code: result.code, days: result.days, remaining: result.remaining } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // ---------------- 管理员：安全总览 / IP 管理 ----------------
    app.get('/api/admin/security/overview', adminRequired, (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: { security: securityStore.overview(), freeClaim: freeClaimStore.adminOverview().stats } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.get('/api/admin/security/ips', adminRequired, (req: Request, res: Response) => {
        try {
            const q = req.query || {};
            res.json({ ok: true, data: securityStore.listIps({ keyword: String(q.keyword || ''), status: String(q.status || '') }) });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/security/ips/block', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const ip = String(body.ip || '').trim();
            if (!ip) return res.status(400).json({ ok: false, error: '请输入 IP' });
            const actor = adminActor(req);
            const result = securityStore.blockIp(ip, { note: body.note, by: actor.username });
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '封禁失败' });
            securityStore.log({
                type: 'ip_block', level: 'warn', ip: result.ip.ip, userId: actor.userId, username: actor.username, role: 'admin',
                detail: `封禁 IP ${result.ip.ip}${body.note ? `：${String(body.note).slice(0, 100)}` : ''}`,
            });
            void botNotify.notifyEvent('security', {
                title: `安全告警 · 封禁 IP ${result.ip.ip}`,
                content: `管理员 ${actor.username} 封禁了 IP ${result.ip.ip}${body.note ? `（备注：${String(body.note).slice(0, 60)}）` : ''}。`,
                label: '安全告警',
            });
            res.json({ ok: true, data: result.ip });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/security/ips/unblock', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const ip = String(body.ip || '').trim();
            const actor = adminActor(req);
            const result = securityStore.unblockIp(ip);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '解封失败' });
            securityStore.log({ type: 'ip_unblock', level: 'info', ip, userId: actor.userId, username: actor.username, role: 'admin', detail: `解封 IP ${ip}` });
            res.json({ ok: true, data: result.ip });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/security/ips/note', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const ip = String(body.ip || '').trim();
            const actor = adminActor(req);
            const result = securityStore.setIpNote(ip, body.note);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '备注失败' });
            securityStore.log({ type: 'ip_note', level: 'info', ip, userId: actor.userId, username: actor.username, role: 'admin', detail: `修改 IP 备注：${result.ip.note || '（空）'}` });
            res.json({ ok: true, data: result.ip });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/security/ips/delete', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const ip = String(body.ip || '').trim();
            const actor = adminActor(req);
            const result = securityStore.removeIp(ip);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '删除失败' });
            securityStore.log({ type: 'ip_delete', level: 'info', ip, userId: actor.userId, username: actor.username, role: 'admin', detail: `删除 IP 记录 ${ip}` });
            res.json({ ok: true });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // ---------------- 管理员：安全日志 ----------------
    app.get('/api/admin/security/logs', adminRequired, (req: Request, res: Response) => {
        try {
            const q = req.query || {};
            res.json({
                ok: true,
                data: securityStore.listLogs({
                    type: String(q.type || ''),
                    level: String(q.level || ''),
                    keyword: String(q.keyword || ''),
                    ip: String(q.ip || ''),
                    limit: q.limit,
                    offset: q.offset,
                }),
            });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/security/logs/clear', adminRequired, (req: Request, res: Response) => {
        try {
            const actor = adminActor(req);
            const result = securityStore.clearLogs();
            securityStore.log({ type: 'security_logs_clear', level: 'warn', ip: getClientIp(req), userId: actor.userId, username: actor.username, role: 'admin', detail: `清空安全日志（共 ${result.cleared} 条）` });
            res.json({ ok: true, data: result });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // ---------------- 管理员：免费领取活动 ----------------
    app.get('/api/admin/free-claim', adminRequired, (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: freeClaimStore.adminOverview() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/free-claim/config', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const patch = body.config && typeof body.config === 'object' ? body.config : body;
            const before = freeClaimStore.adminOverview().config;
            const result = freeClaimStore.updateConfig(patch);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '保存失败' });
            const cfg = result.config;
            const actor = adminActor(req);
            // 记录本次保存到底改了什么（尤其是「开启→关闭」这类开关变化，方便事后追溯是谁/哪次保存关掉的）
            const changed: string[] = [];
            if (before.enabled !== cfg.enabled) changed.push(`开关：${before.enabled ? '开启' : '关闭'} → ${cfg.enabled ? '开启' : '关闭'}`);
            if (before.days !== cfg.days) changed.push(`每张天数 ${before.days}→${cfg.days}`);
            if (before.totalQuota !== cfg.totalQuota) changed.push(`总配额 ${before.totalQuota}→${cfg.totalQuota}`);
            if (before.perIpLimit !== cfg.perIpLimit) changed.push(`每IP限领 ${before.perIpLimit}→${cfg.perIpLimit}`);
            if (before.perUserLimit !== cfg.perUserLimit) changed.push(`每用户限领 ${before.perUserLimit}→${cfg.perUserLimit}`);
            if (before.requireLogin !== cfg.requireLogin) changed.push(`需登录 ${before.requireLogin ? '是' : '否'}→${cfg.requireLogin ? '是' : '否'}`);
            if (before.startAt !== cfg.startAt || before.endAt !== cfg.endAt) changed.push('活动起止时间调整');
            if (before.title !== cfg.title) changed.push('标题修改');
            if (before.desc !== cfg.desc) changed.push('说明修改');
            const turnedOff = before.enabled && !cfg.enabled;
            securityStore.log({
                type: 'free_claim_config', level: turnedOff ? 'warn' : 'info', ip: getClientIp(req), userId: actor.userId, username: actor.username, role: 'admin',
                detail: `免费领取活动配置：${cfg.enabled ? '开启' : '关闭'}${changed.length ? `（变更：${changed.join('，')}）` : '（无变化）'}，${cfg.days} 天/张，总配额 ${cfg.totalQuota}，每 IP 限 ${cfg.perIpLimit}，每用户限 ${cfg.perUserLimit}${cfg.requireLogin ? '，需登录' : ''}`,
            });
            res.json({ ok: true, data: freeClaimStore.adminOverview() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/free-claim/reset', adminRequired, (req: Request, res: Response) => {
        try {
            const actor = adminActor(req);
            const result = freeClaimStore.resetRecords();
            securityStore.log({ type: 'free_claim_reset', level: 'warn', ip: getClientIp(req), userId: actor.userId, username: actor.username, role: 'admin', detail: `重置免费领取活动（清空 ${result.cleared} 条领取记录，已发出的卡密不受影响）` });
            res.json({ ok: true, data: freeClaimStore.adminOverview() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // ---- 领取池：管理员把卡密放进/移出免费领取池；或把已领取的卡密重新放回领取池 ----
    function maskCode(code: any): string {
        const s = String(code || '');
        return s.length > 8 ? `${s.slice(0, 4)}****${s.slice(-4)}` : s;
    }

    app.post('/api/admin/free-claim/pool/add', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const actor = adminActor(req);
            const result = freeClaimStore.poolAdd(body.keyId, actor.username);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '加入领取池失败' });
            securityStore.log({
                type: 'free_claim_pool_add', level: 'info', ip: getClientIp(req), userId: actor.userId, username: actor.username, role: 'admin',
                detail: `卡密 ${maskCode(result.code)} 加入免费领取池${result.recycledRecords ? `（同时回收旧领取记录 ${result.recycledRecords} 条）` : ''}`,
            });
            res.json({ ok: true, data: freeClaimStore.adminOverview() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/free-claim/pool/remove', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const actor = adminActor(req);
            const result = freeClaimStore.poolRemove(body.keyId);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '移出领取池失败' });
            securityStore.log({
                type: 'free_claim_pool_remove', level: 'info', ip: getClientIp(req), userId: actor.userId, username: actor.username, role: 'admin',
                detail: `卡密 ${maskCode(result.code)} 移出免费领取池`,
            });
            res.json({ ok: true, data: freeClaimStore.adminOverview() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/free-claim/pool/recycle', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const actor = adminActor(req);
            const result = freeClaimStore.recycleRecord(body.recordId, actor.username);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '重新加入领取池失败' });
            securityStore.log({
                type: 'free_claim_pool_recycle', level: 'info', ip: getClientIp(req), userId: actor.userId, username: actor.username, role: 'admin',
                detail: `领取记录 #${String(body.recordId)} 已撤销，卡密 ${maskCode(result.code)} 重新加入免费领取池`,
            });
            res.json({ ok: true, data: freeClaimStore.adminOverview() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });
}

module.exports = { mountSecurityRoutes };
