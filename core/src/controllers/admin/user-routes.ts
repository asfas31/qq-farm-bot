import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

/**
 * 多用户系统 / 卡密系统路由（全新设计）。
 *
 * 公开：    POST /api/register                 卡密 + 用户名 + 密码 注册并自动登录
 * 登录用户：POST /api/cardkeys/redeem          已登录用户用新卡密续期
 * 管理员：  GET/POST /api/admin/cardkeys       卡密列表 / 批量生成
 *           POST /api/admin/cardkeys/status    批量启用/停用
 *           POST /api/admin/cardkeys/delete    批量删除
 *           GET /api/admin/users               用户列表
 *           POST /api/admin/users/:id/extend   续期
 *           POST /api/admin/users/:id/enabled  启用/禁用
 *           POST /api/admin/users/:id/reset-password 重置密码
 *           DELETE /api/admin/users/:id        删除用户
 */

const userStore = require('../../models/user-store');
const cardkeyStore = require('../../models/cardkey-store');
const securityStore = require('../../models/security-store');
const botNotify = require('../../services/bot-notify');

const {
    getClientIp,
    createAuthRequired,
    createAdminRequired,
    getAuth,
    handleApiError,
} = require('./middleware');

function mountUserRoutes(app: Application, ctx: AdminContext): void {
    const authRequired = createAuthRequired(ctx);
    const adminRequired = createAdminRequired(ctx);

    app.post('/api/register', (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const username = String(body.username ?? '').trim();
            const password = String(body.password ?? '');
            const cardKey = String(body.cardKey || body.cardkey || body.key || '').trim();
            const regIp = getClientIp(req);
            securityStore.touchIp(regIp, { username: username.slice(0, 64) });
            const regFail = (reason: string) => {
                securityStore.log({ type: 'register_failed', level: 'warn', ip: regIp, username, role: 'user', detail: `卡密注册失败：${reason}` });
                return res.status(400).json({ ok: false, error: reason });
            };
            if (!cardKey) return regFail('请输入卡密');
            const checked = cardkeyStore.verify(cardKey);
            if (!checked.ok) return regFail(checked.error || '卡密无效');
            const created = userStore.createUser({ username, password, days: checked.key.days, cardKeyId: checked.key.id });
            if (!created.ok) return regFail(created.error || '注册失败');
            const consumed = cardkeyStore.consume(cardKey, { id: created.user.id, username: created.user.username });
            if (!consumed.ok) {
                try { userStore.deleteUser(created.user.id); } catch {}
                return regFail(consumed.error || '卡密兑换失败');
            }
            const session = userStore.createSession({
                userId: created.user.id,
                username: created.user.username,
                role: 'user',
                ip: regIp,
            });
            // 普通用户会话只存 sessions.json，不进 ctx.tokens（上限 32 条的管理员令牌集合，混入会把管理员挤掉线）
            securityStore.touchIp(regIp, { username: created.user.username, login: true });
            securityStore.log({ type: 'register', level: 'info', ip: regIp, userId: created.user.id, username: created.user.username, role: 'user', detail: `卡密注册成功（+${checked.key.days} 天）` });
            void botNotify.notifyEvent('register', {
                title: `新用户注册：${created.user.username}`,
                content: `用户 ${created.user.username}（#${created.user.id}）使用卡密注册成功，有效期 +${checked.key.days} 天，到期时间 ${new Date(Number(created.user.expiresAt) || Date.now()).toLocaleString()}，IP：${regIp}`,
                label: '新用户通知',
            });
            return res.json({
                ok: true,
                data: {
                    token: session.token,
                    role: 'user',
                    user: created.user,
                    expiresAt: created.user.expiresAt,
                },
            });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/cardkeys/redeem', authRequired, (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            if (!auth) return res.status(401).json({ ok: false, error: 'Unauthorized' });
            if (auth.role !== 'user') return res.status(400).json({ ok: false, error: '只有普通用户需要续期卡密' });
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const cardKey = String(body.cardKey || body.cardkey || body.key || '').trim();
            const redeemLog = (level: string, type: string, detail: string) => securityStore.log({ type, level, ip: getClientIp(req), userId: auth.userId, username: auth.username, role: 'user', detail });
            if (!cardKey) return res.status(400).json({ ok: false, error: '请输入卡密' });
            const v = cardkeyStore.verify(cardKey);
            if (!v.ok) {
                redeemLog('warn', 'cardkey_redeem_failed', `续期失败：${v.error || '卡密无效'}`);
                return res.status(400).json({ ok: false, error: v.error || '卡密无效' });
            }
            const extended = userStore.extendUser(auth.userId, v.key.days);
            if (!extended.ok) {
                redeemLog('warn', 'cardkey_redeem_failed', `续期失败：${extended.error || '续期失败'}`);
                return res.status(400).json({ ok: false, error: extended.error || '续期失败' });
            }
            const consumed = cardkeyStore.consume(cardKey, { id: auth.userId, username: auth.username });
            if (!consumed.ok) {
                redeemLog('warn', 'cardkey_redeem_failed', `续期失败：${consumed.error || '卡密兑换失败'}`);
                return res.status(400).json({ ok: false, error: consumed.error || '卡密兑换失败' });
            }
            redeemLog('info', 'cardkey_redeem', `使用卡密续期 +${v.key.days} 天`);
            return res.json({ ok: true, data: { user: extended.user, days: v.key.days, expiresAt: extended.user.expiresAt } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // ---------------- 管理员：卡密管理 ----------------
    app.get('/api/admin/cardkeys', adminRequired, (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: cardkeyStore.listKeys() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/cardkeys', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const created = cardkeyStore.createKeys({
                count: body.count,
                days: body.days,
                maxUses: body.maxUses,
                note: body.note,
                expiresAt: body.expiresAt,
                createdBy: 'admin',
            });
            if (!created.ok) return res.status(400).json({ ok: false, error: created.error || '生成失败' });
            securityStore.log({ type: 'cardkey_generate', level: 'info', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `生成 ${created.keys.length} 张卡密（${body.days} 天/张，可用 ${body.maxUses || 1} 次${body.note ? `，备注：${String(body.note).slice(0, 60)}` : ''}）` });
            res.json({ ok: true, data: created.keys });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/cardkeys/status', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const ids = Array.isArray(body.ids) ? body.ids : (body.id ? [body.id] : []);
            const status = String(body.status || '');
            if (!ids.length) return res.status(400).json({ ok: false, error: '请选择卡密' });
            if (status !== 'active' && status !== 'disabled') return res.status(400).json({ ok: false, error: '状态无效' });
            const statusResult = cardkeyStore.setStatusMany(ids, status);
            securityStore.log({ type: 'cardkey_status', level: 'info', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `${status === 'disabled' ? '停用' : '启用'} ${statusResult.updated} 张卡密` });
            res.json({ ok: true, data: statusResult });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/cardkeys/delete', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const ids = Array.isArray(body.ids) ? body.ids : (body.id ? [body.id] : []);
            if (!ids.length) return res.status(400).json({ ok: false, error: '请选择卡密' });
            const deleteResult = cardkeyStore.deleteKeys(ids);
            securityStore.log({ type: 'cardkey_delete', level: 'warn', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `删除 ${deleteResult.deleted} 张卡密` });
            res.json({ ok: true, data: deleteResult });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // ---------------- 管理员：用户管理 ----------------
    app.get('/api/admin/users', adminRequired, (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: userStore.listUsers() });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/users/:id/extend', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const result = userStore.extendUser(String(req.params.id || ''), body.days);
            if (!result.ok) {
                securityStore.log({ type: 'user_extend_failed', level: 'warn', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `续期用户 ${req.params.id} 失败：${result.error || ''}` });
                return res.status(400).json({ ok: false, error: result.error || '续期失败' });
            }
            securityStore.log({ type: 'user_extend', level: 'info', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `用户 ${result.user.username}（#${result.user.id}）续期 ${body.days} 天` });
            res.json({ ok: true, data: result.user });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/users/:id/enabled', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const result = userStore.setUserEnabled(String(req.params.id || ''), body.enabled === true);
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '操作失败' });
            securityStore.log({ type: 'user_enabled', level: result.user.enabled ? 'info' : 'warn', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `${result.user.enabled ? '启用' : '禁用'}用户 ${result.user.username}（#${result.user.id}）` });
            res.json({ ok: true, data: result.user });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/users/:id/reset-password', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const result = userStore.resetUserPassword(String(req.params.id || ''), String(body.newPassword || ''));
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '重置失败' });
            securityStore.log({ type: 'user_reset_password', level: 'warn', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `重置用户 #${req.params.id} 的密码` });
            res.json({ ok: true });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.delete('/api/admin/users/:id', adminRequired, (req: Request, res: Response) => {
        try {
            const result = userStore.deleteUser(String(req.params.id || ''));
            if (!result.ok) return res.status(400).json({ ok: false, error: result.error || '删除失败' });
            securityStore.log({ type: 'user_delete', level: 'warn', ip: getClientIp(req), userId: 'admin', username: 'admin', role: 'admin', detail: `删除用户 #${req.params.id}` });
            res.json({ ok: true });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });
}

module.exports = { mountUserRoutes };
