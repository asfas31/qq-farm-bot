import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

/**
 * QQ 机器人事件通知设置路由（管理员 + 普通用户共用，按角色隔离）。
 *
 *   GET  /api/admin/notify/settings   管理员：全局事件开关 + 管理员 qqbot 渠道状态
 *                                     普通用户：自己的事件开关（上线/登录失效/流水/到期）+ 自己渠道状态
 *   POST /api/admin/notify/settings   保存（管理员改全局 notify-settings；普通用户改自己的 user.pushConfig）
 *   POST /api/admin/notify/test       立即发一条测试消息（管理员→管理员 QQ；普通用户→用户自己的渠道）
 *   POST /api/admin/notify/digest     管理员专用：立即发送一次「每日播报」
 *   GET  /api/admin/notify/preview    卡片样式预览（普通用户只能预览事件样例，不暴露管理数据）
 */

const notifyStore = require('../../models/notify-settings');
const botNotify = require('../../services/bot-notify');
const securityStore = require('../../models/security-store');
const userStore = require('../../models/user-store');
const { buildCard } = require('../../services/push-format');

const { getClientIp, createAuthRequired, createAdminRequired, getAuth, handleApiError } = require('./middleware');

const EVENT_LABELS: Record<string, string> = {
    online: '账号上线',
    codeInvalid: '登录失效',
    register: '新用户注册',
    freeClaim: '免费领取卡密',
    security: '安全告警',
    expire: '用户到期提醒',
    ledger: '流水推送',
    digest: '每日定时播报',
};
const USER_EVENT_KEYS = ['online', 'codeInvalid', 'ledger', 'expire'];

function pad(n: number): string { return String(n).padStart(2, '0'); }
function todayStr(d: Date = new Date()): string { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function userResponse(userId: string): any {
    const uc = userStore.getUserPushConfig(userId) || userStore.normalizeUserPushConfig({});
    const types = uc.notificationTypes || {};
    const events: Record<string, boolean> = {};
    for (const key of USER_EVENT_KEYS) events[key] = types[key] !== false;
    return {
        config: { enabled: uc.notifyEnabled !== false, events, digestTime: '', expireHours: 0, scope: 'user' },
        channel: botNotify.userQQBotChannelStatus(userId),
    };
}

function mountNotifyRoutes(app: Application, ctx: AdminContext): void {
    const adminRequired = createAdminRequired(ctx);
    // 这些接口管理员和普通用户都要用；/api 网关已经校验过 token，这里再要求一次有效会话
    const authRequired = createAuthRequired(ctx);

    app.get('/api/admin/notify/settings', authRequired, (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            if (auth && auth.role === 'user') {
                res.json({ ok: true, data: userResponse(auth.userId) });
                return;
            }
            res.json({ ok: true, data: { config: { ...notifyStore.getConfig(), scope: 'admin' }, channel: botNotify.qqbotChannelStatus() } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/notify/settings', authRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const patch = body.config && typeof body.config === 'object' ? body.config : body;
            const auth = getAuth(req);
            if (auth && auth.role === 'user') {
                const uc = userStore.getUserPushConfig(auth.userId) || userStore.normalizeUserPushConfig({});
                const cur = uc.notificationTypes || {};
                const ev = patch.events && typeof patch.events === 'object' ? patch.events : {};
                const nextTypes: Record<string, boolean> = {};
                for (const key of USER_EVENT_KEYS) nextTypes[key] = typeof ev[key] === 'boolean' ? ev[key] : cur[key] !== false;
                const saved = userStore.setUserPushConfig(auth.userId, { notifyEnabled: patch.enabled !== false, notificationTypes: nextTypes });
                if (!saved.ok) return res.status(400).json({ ok: false, error: saved.error || '保存失败' });
                const enabledLabels = USER_EVENT_KEYS.filter(key => nextTypes[key]).map(key => EVENT_LABELS[key] || key);
                securityStore.log({
                    type: 'notify_config', level: 'info', ip: getClientIp(req), userId: auth.userId, username: auth.username, role: 'user',
                    detail: `用户机器人通知配置：${patch.enabled !== false ? '开启' : '关闭'}，事件：${enabledLabels.join('、') || '无'}`,
                });
                res.json({ ok: true, data: userResponse(auth.userId) });
                return;
            }
            const config = notifyStore.updateConfig(patch);
            const enabledLabels = notifyStore.EVENT_KEYS.filter((k: string) => config.events[k]).map((k: string) => EVENT_LABELS[k] || k);
            securityStore.log({
                type: 'notify_config', level: 'info', ip: getClientIp(req), userId: auth?.userId || 'admin', username: auth?.username || 'admin', role: 'admin',
                detail: `QQ机器人通知配置：${config.enabled ? '开启' : '关闭'}，事件：${enabledLabels.join('、') || '无'}，播报时间 ${config.digestTime}，到期提前 ${config.expireHours} 小时`,
            });
            res.json({ ok: true, data: { config: { ...config, scope: 'admin' }, channel: botNotify.qqbotChannelStatus() } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // 卡片样式预览：返回同一条通知的 markdown 卡片与 HTML 卡片（面板里直接渲染预览）
    app.get('/api/admin/notify/preview', authRequired, (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            const requested = String((req.query && (req.query as any).kind) || 'digest');
            // 普通用户不能看管理员的每日播报样例（里面含账号/用户统计），只给事件/测试样例
            const kind = auth && auth.role === 'user' ? (requested === 'test' ? 'test' : 'event') : requested;
            let title = 'QQ农场每日播报';
            let content = '';
            if (kind === 'event') {
                title = '安全告警 · 封禁 IP 1.2.3.4';
                content = '管理员 admin 封禁了 IP 1.2.3.4（备注：恶意刷登录）。\n【当前状态】\n- 已封禁 IP：1 个\n- 今日登录失败：12 次\n- 处理建议：无需操作，该 IP 已被拦截';
            }
            else if (kind === 'test') {
                title = 'QQ机器人通知测试';
                content = '这是一条来自 QQ农场智能助手 的测试消息，收到说明事件推送通道正常。\n【说明】\n- 通知已支持精美卡片（Markdown / HTML）样式';
            }
            else {
                content = botNotify.buildDigest();
            }
            res.json({ ok: true, data: buildCard(title, content) });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/notify/test', authRequired, async (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            if (auth && auth.role === 'user') {
                const result = await botNotify.sendToUserChannels(
                    auth.userId,
                    'QQ机器人通知测试',
                    `这是一条来自 QQ农场智能助手 的测试消息（${new Date().toLocaleString()}），收到说明你的推送通道正常。\n【说明】\n- 账号上线、登录失效、流水变动、到期提醒都会通过你自己的渠道推送到这里`,
                    '测试消息',
                );
                securityStore.log({
                    type: 'notify_test', level: result.ok ? 'info' : 'warn', ip: getClientIp(req), userId: auth.userId, username: auth.username, role: 'user',
                    detail: result.ok ? '发送 QQ 机器人测试消息成功' : `发送 QQ 机器人测试消息失败：${result.msg || ''}`,
                });
                res.json({ ok: true, data: { sent: result.ok, message: result.ok ? '测试消息已发送，请查看 QQ' : (result.msg || '发送失败') } });
                return;
            }
            const result = await botNotify.sendBotText(
                'QQ机器人通知测试',
                `这是一条来自 QQ农场智能助手 的测试消息（${new Date().toLocaleString()}），收到说明事件推送通道正常。`,
                '测试消息',
            );
            securityStore.log({
                type: 'notify_test', level: result.ok ? 'info' : 'warn', ip: getClientIp(req), userId: auth?.userId || 'admin', username: auth?.username || 'admin', role: 'admin',
                detail: result.ok ? '发送 QQ 机器人测试消息成功' : `发送 QQ 机器人测试消息失败：${result.msg || ''}`,
            });
            res.json({ ok: true, data: { sent: result.ok, message: result.ok ? '测试消息已发送，请查看 QQ' : (result.msg || '发送失败') } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/notify/digest', adminRequired, async (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
            const today = todayStr();
            const result = await botNotify.sendBotText(`QQ农场每日播报 ${today}`, botNotify.buildDigest(), '每日播报');
            securityStore.log({
                type: 'notify_digest', level: result.ok ? 'info' : 'warn', ip: getClientIp(req), userId: auth?.userId || 'admin', username: auth?.username || 'admin', role: 'admin',
                detail: result.ok ? '手动发送每日播报成功' : `手动发送每日播报失败：${result.msg || ''}`,
            });
            res.json({ ok: true, data: { sent: result.ok, message: result.ok ? '每日播报已发送，请查看 QQ' : (result.msg || '发送失败') } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });
}

module.exports = { mountNotifyRoutes };
