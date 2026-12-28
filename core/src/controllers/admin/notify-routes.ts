import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

/**
 * QQ 机器人事件通知设置路由（全新设计）。
 *
 *   GET  /api/admin/notify/settings   读取事件开关 + qqbot 渠道是否已配置
 *   POST /api/admin/notify/settings   保存事件开关（总开关 / 各事件 / 播报时间 / 到期提前小时数）
 *   POST /api/admin/notify/test       立即发一条测试消息到管理员 QQ
 *   POST /api/admin/notify/digest     立即发送一次当前内容的「每日播报」（预览/手动触发）
 */

const notifyStore = require('../../models/notify-settings');
const botNotify = require('../../services/bot-notify');
const securityStore = require('../../models/security-store');

const { getClientIp, createAdminRequired, getAuth, handleApiError } = require('./middleware');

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

function pad(n: number): string { return String(n).padStart(2, '0'); }
function todayStr(d: Date = new Date()): string { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function mountNotifyRoutes(app: Application, ctx: AdminContext): void {
    const adminRequired = createAdminRequired(ctx);

    app.get('/api/admin/notify/settings', adminRequired, (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: { config: notifyStore.getConfig(), channel: botNotify.qqbotChannelStatus() } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    app.post('/api/admin/notify/settings', adminRequired, (req: Request, res: Response) => {
        try {
            const body = (req.body && typeof req.body === 'object') ? req.body : {};
            const patch = body.config && typeof body.config === 'object' ? body.config : body;
            const config = notifyStore.updateConfig(patch);
            const enabledLabels = notifyStore.EVENT_KEYS.filter((k: string) => config.events[k]).map((k: string) => EVENT_LABELS[k] || k);
            const auth = getAuth(req);
            securityStore.log({
                type: 'notify_config', level: 'info', ip: getClientIp(req), userId: auth?.userId || 'admin', username: auth?.username || 'admin', role: 'admin',
                detail: `QQ机器人通知配置：${config.enabled ? '开启' : '关闭'}，事件：${enabledLabels.join('、') || '无'}，播报时间 ${config.digestTime}，到期提前 ${config.expireHours} 小时`,
            });
            res.json({ ok: true, data: { config, channel: botNotify.qqbotChannelStatus() } });
        } catch (e: any) {
            handleApiError(res, e);
        }
    });

    // 卡片样式预览：返回同一条通知的 markdown 卡片与 HTML 卡片（面板里直接渲染预览）
    const { buildCard } = require('../../services/push-format');
    app.get('/api/admin/notify/preview', adminRequired, (req: Request, res: Response) => {
        try {
            const kind = String((req.query && (req.query as any).kind) || 'digest');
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

    app.post('/api/admin/notify/test', adminRequired, async (req: Request, res: Response) => {
        try {
            const auth = getAuth(req);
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
