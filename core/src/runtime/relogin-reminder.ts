import type { PushNotification } from '../config/notification-types';
import { normalizeNotificationTypes } from '../config/notification-types';
import { readPushChannels } from '../config/push-channels';
const { sendPushChannels } = require('../services/push');
const userStore = require('../models/user-store');

interface ReloginReminderOptions {
    store: any;
    sendPushooMessage: (payload: any) => Promise<any>;
    log: (tag: string, msg: string, extra?: any) => void;
}

interface OfflineReminderPayload {
    accountId?: string;
    accountName?: string;
    reason?: string;
    offlineMs?: number;
}

function createReloginReminderService(options: ReloginReminderOptions) {
    const { store, sendPushooMessage, log } = options;

    /**
     * 离线自动删除账号的阈值：
     * - 传入 accountId 时按该账号归属者自己的配置取（管理员账号用全局离线提醒设置，普通用户账号用其个人推送配置），
     *   不能拿管理员的设置去删除普通用户的账号；
     * - 0 表示永不自动删除；非 0 最少按 60 秒生效，避免误填 1 秒导致掉线/服务重启瞬间清空账号。
     */
    function getOfflineAutoDeleteMs(accountId?: string): number {
        const cfg = accountId ? resolveReminderConfig(accountId) : (store.getOfflineReminder ? store.getOfflineReminder() : null);
        const sec = Math.max(0, Number.parseInt(cfg?.offlineDeleteSec, 10) || 0);
        return sec === 0 ? Infinity : Math.max(60, sec) * 1000;
    }

    /**
     * 解析某个账号该用谁的提醒配置：
     *   - 管理员名下账号（ownerId 缺省/为 admin）→ 全局 store.offlineReminder
     *   - 普通用户名下账号 → 该用户自己的 user.pushConfig（各自绑定的 QQ 机器人/渠道），没配就是 null（不推、不回落管理员）
     */
    function resolveReminderConfig(accountId: string): any | null {
        const id = String(accountId || '').trim();
        let ownerId = 'admin';
        try {
            const data = store.getAccounts ? store.getAccounts() : null;
            const acc = (data?.accounts || []).find((item: any) => String(item?.id) === id);
            if (acc && acc.ownerId) ownerId = String(acc.ownerId);
        } catch {}
        if (ownerId && ownerId !== 'admin') return userStore.getUserPushConfig(ownerId);
        return store.getOfflineReminder ? store.getOfflineReminder() : null;
    }

    async function sendConfiguredPush(payload: { candidates?: PushNotification[]; title?: string; content?: string; accountId?: string; accountName?: string; logLabel?: string } = {}): Promise<void> {
        const accountId = String(payload.accountId || '').trim();
        const accountName = String(payload.accountName || '').trim();
        const cfg = resolveReminderConfig(accountId);
        if (!cfg) return; // 普通用户账号但该用户还没配置推送渠道：静默跳过
        const enabled = normalizeNotificationTypes(cfg?.notificationTypes);
        // 同一轮仅发送第一条允许的提醒，优先保留原有的合并购买消息。
        const notification = payload.candidates ? payload.candidates.find(item => item && enabled[item.type] === true) : payload;
        if (!notification) return;
        const baseTitle = String(notification.title || '').trim();
        const content = String(notification.content || '').trim();
        const title = accountName ? `${baseTitle} ${accountName}` : baseTitle;
        const logLabel = String(payload.logLabel || '事件提醒').trim() || '事件提醒';
        try {
            const targets = readPushChannels(cfg || {}).filter(entry => entry.enabled);
            if (!targets.length) {
                log('错误', '未启用已配置的推送渠道');
                return;
            }
            if (!title || !content) {
                log('错误', '推送标题或内容为空');
                return;
            }
            // 精美卡片：QQ 机器人发 markdown 卡片（失败自动回退纯文本），同时带上 HTML 卡片
            const { buildCard } = require('../services/push-format');
            const card = buildCard(title, content);
            const results = await sendPushChannels(targets, { title, content, markdown: card.markdown, html: card.html }, sendPushooMessage);
            for (const result of results) {
                const suffix = targets.length > 1 ? `（${result.channel}）` : '';
                if (result.ok) log('系统', `${logLabel}发送成功${suffix}: ${accountName || accountId || title}`);
                else log('错误', `${logLabel}发送失败${suffix}: ${result.msg}`);
            }
        } catch (e: any) {
            log('错误', `${logLabel}发送异常: ${e.message}`);
        }
    }

    async function triggerOfflineReminder(payload: OfflineReminderPayload = {}): Promise<void> {
        try {
            const accountId = String(payload.accountId || '').trim();
            const accountName = String(payload.accountName || '').trim();
            const reason = String(payload.reason || 'unknown');

            const cfg = resolveReminderConfig(accountId);
            if (!cfg) return; // 普通用户账号且该用户未配置推送渠道：不提醒

            if (cfg.notificationTypes?.offline === false) return;
            log('系统', `触发下线提醒: 账号=${accountName || accountId}, 原因=${reason}`, { accountId, accountName, reason });
            const baseTitle = String(cfg.title || '').trim();
            const content = String(cfg.msg || '').trim();
            if (!baseTitle || !content) {
                log('错误', '下线提醒配置不完整');
                return;
            }

            await sendConfiguredPush({ title: baseTitle, content, accountId, accountName, logLabel: '下线提醒' });
        } catch (e: any) {
            log('错误', `下线提醒发送异常: ${e.message}`);
        }
    }

    return { getOfflineAutoDeleteMs, triggerOfflineReminder, sendConfiguredPush };
}

module.exports = { createReloginReminderService };
