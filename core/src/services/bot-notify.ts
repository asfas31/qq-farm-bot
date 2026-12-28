export {};
/**
 * QQ 官方机器人事件通知服务（全新设计）。
 *
 * 与「下线提醒」互补：下线提醒走 offlineReminder 的全部渠道 + 自定义文案；
 * 这里把同一套 qqbot 渠道复用给更多事件：
 *   online      账号上线 / 重连成功
 *   codeInvalid 登录 Code 失效（WS 400），需要更新 Code 或重新扫码
 *   register    新用户卡密注册
 *   freeClaim   免费领取卡密成功
 *   security    安全告警（IP 封禁、被封禁 IP 访问、登录失败频繁）
 *   expire      用户即将到期（每日检查一次，同一用户 20 小时内不重复）
 *   digest      每日定时播报（digestTime，同一日期只发一次）
 */

const store = require('../models/store');
const notifyStore = require('../models/notify-settings');
const userStore = require('../models/user-store');
const securityStore = require('../models/security-store');
const cardkeyStore = require('../models/cardkey-store');
const freeClaimStore = require('../models/free-claim-store');
const fs = require('node:fs');
const path = require('node:path');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');
const { readPushChannels } = require('../config/push-channels');
const { sendPushChannels } = require('./push');
const { buildCard } = require('./push-format');
const { readLedger } = require('./currency-ledger');
const { createModuleLogger } = require('./logger');

const logger = createModuleLogger('bot-notify');

let statusProvider: ((accountId: string) => any) | null = null;
function setStatusProvider(fn: ((accountId: string) => any) | null): void {
    statusProvider = typeof fn === 'function' ? fn : null;
}

/** 取「下线提醒」里已启用的 qqbot 渠道（token=AppID, secret=AppSecret, endpoint=目标） */
function getQQBotChannel(): any | null {
    try {
        const cfg = store.getOfflineReminder ? store.getOfflineReminder() : null;
        if (!cfg) return null;
        return readPushChannels(cfg).find((entry: any) => entry.enabled && entry.channel === 'qqbot') || null;
    } catch {
        return null;
    }
}

function qqbotChannelStatus(): { configured: boolean, type?: string, sandbox?: boolean, appIdTail?: string } {
    const ch = getQQBotChannel();
    if (!ch) return { configured: false };
    const ep = String(ch.endpoint || '');
    const type = ep.replace(/^sandbox@/, '').split(':')[0] || '';
    const appIdTail = String(ch.token || '').slice(-4);
    return { configured: true, type, sandbox: ep.startsWith('sandbox@'), appIdTail };
}

/** 普通用户自己渠道里的 QQ 官方机器人状态（给用户的「QQ 机器人消息通知」卡片显示） */
function userQQBotChannelStatus(userId: string): { configured: boolean, type?: string, sandbox?: boolean, appIdTail?: string } {
    try {
        const cfg = userStore.getUserPushConfig(String(userId));
        const ch = enabledChannelsOf(cfg).find((entry: any) => entry && entry.channel === 'qqbot');
        if (!ch) return { configured: false };
        const ep = String(ch.endpoint || '');
        const type = ep.replace(/^sandbox@/, '').split(':')[0] || '';
        return { configured: true, type, sandbox: ep.startsWith('sandbox@'), appIdTail: String(ch.token || '').slice(-4) };
    } catch {
        return { configured: false };
    }
}

async function sendBotText(title: string, content: string, label = '机器人通知'): Promise<{ ok: boolean, msg?: string }> {
    const ch = getQQBotChannel();
    if (!ch) {
        const msg = '未启用或未配置 QQ 官方机器人推送渠道';
        logger.warn(`[${label}] ${msg}`);
        return { ok: false, msg };
    }
    try {
        // 精美卡片：QQ 机器人发 markdown 卡片（被拒自动回退纯文本），同时生成 HTML 卡片给支持 HTML 的场景
        const card = buildCard(title, content);
        const results = await sendPushChannels([ch], { title, content, markdown: card.markdown, html: card.html });
        const result: any = (results && results[0]) || {};
        if (result.ok) {
            const fmt = result?.raw?.__format;
            logger.info(`${label}：发送成功 ${title}${fmt ? `（${fmt}）` : ''}`);
            return { ok: true };
        }
        const msg = String(result.msg || '发送失败');
        logger.warn(`${label}：发送失败 ${msg}`);
        return { ok: false, msg };
    } catch (e: any) {
        const msg = String(e?.message || e || '发送异常');
        logger.warn(`${label}：发送异常 ${msg}`);
        return { ok: false, msg };
    }
}

const lastSent = new Map<string, number>();

interface NotifyEventOptions {
    title: string;
    content: string;
    /** 去重/限频用的键，默认等于事件名（例如同一账号的上线通知用 online:33） */
    key?: string;
    /** 同一 key 在该毫秒数内只发送一次（0 = 不限制） */
    throttleMs?: number;
    label?: string;
}

async function notifyEvent(event: string, opts: NotifyEventOptions): Promise<boolean> {
    try {
        const cfg = notifyStore.getConfig();
        if (!cfg.enabled || cfg.events[event] !== true) return false;
        const now = Date.now();
        const key = String(opts.key || event);
        const throttle = Math.max(0, Number(opts.throttleMs) || 0);
        const last = lastSent.get(key) || 0;
        if (throttle > 0 && now - last < throttle) return false;
        lastSent.set(key, now);
        const res = await sendBotText(opts.title, opts.content, opts.label || '事件通知');
        return res.ok;
    } catch (e: any) {
        logger.warn(`notifyEvent(${event}) 异常: ${e?.message || e}`);
        return false;
    }
}

// ---------------- 普通用户自己的推送（按账号归属路由） ----------------
function resolveAccountOwner(accountId: string): string {
    try {
        const data = store.getAccounts ? store.getAccounts() : null;
        const acc = (data?.accounts || []).find((item: any) => String(item?.id) === String(accountId));
        if (acc && acc.ownerId) return String(acc.ownerId);
    } catch {}
    return 'admin';
}

function enabledChannelsOf(cfg: any): any[] {
    return Array.isArray(cfg?.channels) ? cfg.channels.filter((entry: any) => entry && entry.enabled) : [];
}

/** 通过某个用户自己的推送渠道（他在「离线设置」里配置的）发送消息 */
async function sendToUserChannels(userId: string, title: string, content: string, label = '用户通知'): Promise<{ ok: boolean, msg?: string }> {
    const cfg = userStore.getUserPushConfig(String(userId));
    if (!cfg) return { ok: false, msg: '用户不存在' };
    const targets = enabledChannelsOf(cfg);
    if (!targets.length) return { ok: false, msg: '用户未配置推送渠道' };
    try {
        const card = buildCard(title, content);
        const results = await sendPushChannels(targets, { title, content, markdown: card.markdown, html: card.html });
        const ok = results.some((r: any) => r && r.ok);
        if (ok) {
            logger.info(`${label}（用户#${userId}）：发送成功 ${title}`);
            return { ok: true };
        }
        const msg = results.map((r: any) => `${r?.channel || ''}: ${r?.msg || ''}`).join('；');
        logger.warn(`${label}（用户#${userId}）：发送失败 ${msg}`);
        return { ok: false, msg };
    } catch (e: any) {
        const msg = String(e?.message || e || '发送异常');
        logger.warn(`${label}（用户#${userId}）：发送异常 ${msg}`);
        return { ok: false, msg };
    }
}

/** 给指定用户本人推一条消息（带去重限频），不经过管理员的事件开关 */
async function notifyUserEvent(userId: string, opts: { title: string, content: string, key?: string, throttleMs?: number, label?: string }): Promise<boolean> {
    try {
        const now = Date.now();
        const key = `user:${userId}:${String(opts.key || 'event')}`;
        const throttle = Math.max(0, Number(opts.throttleMs) || 0);
        if (throttle > 0 && now - (lastSent.get(key) || 0) < throttle) return false;
        lastSent.set(key, now);
        const res = await sendToUserChannels(userId, opts.title, opts.content, opts.label || '用户通知');
        return res.ok;
    } catch {
        return false;
    }
}

/**
 * 账号级事件（上线 / 登录失效）按账号归属路由：
 *   - 管理员名下账号 → 走管理员 qqbot 事件通知（受 notify-settings 开关控制）
 *   - 普通用户名下账号 → 发到该用户自己的推送渠道（受其 pushConfig.notificationTypes 控制，默认开）
 */
async function notifyAccountEvent(accountId: string, event: 'online' | 'codeInvalid', opts: { title: string, content: string, throttleMs?: number }): Promise<boolean> {
    const ownerId = resolveAccountOwner(accountId);
    if (ownerId === 'admin') {
        return notifyEvent(event, { ...opts, key: `${event}:${accountId}`, label: event === 'online' ? '上线通知' : '登录失效提醒' });
    }
    try {
        const cfg = userStore.getUserPushConfig(ownerId);
        if (!cfg) return false;
        if (cfg.notifyEnabled === false) return false;
        if (cfg.notificationTypes && cfg.notificationTypes[event] === false) return false;
        if (!enabledChannelsOf(cfg).length) return false;
        return await notifyUserEvent(ownerId, {
            ...opts,
            key: `${event}:${accountId}`,
            label: event === 'online' ? '上线通知' : '登录失效提醒',
        });
    } catch {
        return false;
    }
}

// 登录失败按 IP 聚合：10 分钟内 >= 5 次推一条安全告警（同一 IP 30 分钟最多一条）
const loginFailWindow = new Map<string, number[]>();
async function recordLoginFailure(ip: string, username: string): Promise<void> {
    try {
        const address = String(ip || '').trim();
        if (!address) return;
        const now = Date.now();
        const windowMs = 10 * 60 * 1000;
        const list = (loginFailWindow.get(address) || []).filter(t => now - t < windowMs);
        list.push(now);
        if (list.length < 5) {
            loginFailWindow.set(address, list);
            return;
        }
        loginFailWindow.set(address, []);
        await notifyEvent('security', {
            title: '安全告警 · 登录失败频繁',
            content: `IP ${address} 10 分钟内登录失败 ${list.length} 次（最近尝试账号：${username || '—'}），请留意是否存在暴力尝试。`,
            key: `loginfail:${address}`,
            throttleMs: 30 * 60 * 1000,
            label: '安全告警',
        });
    } catch {}
}

function pad(n: number): string { return String(n).padStart(2, '0'); }
function dateKey(d: Date): string { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function fmtTime(ts: number): string {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildDigest(): string {
    const now = new Date();
    const lines: string[] = [];
    lines.push(`时间：${fmtTime(now.getTime())}`);

    let accounts: any[] = [];
    try {
        const data = store.getAccounts ? store.getAccounts() : { accounts: [] };
        accounts = Array.isArray(data?.accounts) ? data.accounts : [];
    } catch {}
    if (!accounts.length) {
        lines.push('【账号运行】暂无绑定账号');
    } else {
        lines.push(`【账号运行】共 ${accounts.length} 个`);
        for (const acc of accounts) {
            const name = String(acc.name || acc.id || '');
            let online = false;
            let extra = '';
            try {
                const st = statusProvider ? statusProvider(String(acc.id)) : null;
                online = Boolean(st?.connection?.connected);
                if (online) {
                    const info = st?.status || {};
                    const lvl = info.level ? ` Lv.${info.level}` : '';
                    const gold = Number(st?.sessionGoldGained) || 0;
                    const exp = Number(st?.sessionExpGained) || 0;
                    extra = `（${String(info.name || name)}${lvl}，本次在线金币 +${gold} / 经验 +${exp}）`;
                }
            } catch {}
            lines.push(`- ${name}：${online ? '在线' : '离线'}${extra}`);
        }
    }

    try {
        const ov = securityStore.overview();
        lines.push(`【安全/登录】今日登录成功 ${ov.loginSuccessToday} 次，24h 登录失败 ${ov.loginFailed24h} 次，24h 危险事件 ${ov.danger24h} 次，已封禁 IP ${ov.ipsBlocked} 个`);
    } catch {}
    try {
        const us = userStore.stats();
        lines.push(`【用户】共 ${us.total} 人（有效 ${us.active} / 到期 ${us.expired} / 禁用 ${us.disabled}）`);
    } catch {}
    try {
        const ks = cardkeyStore.listKeys().stats;
        lines.push(`【卡密】共 ${ks.total} 张（未使用 ${ks.unused} / 已用完 ${ks.used} / 停用 ${ks.disabled} / 过期 ${ks.expired}）`);
    } catch {}
    try {
        const fc = freeClaimStore.adminOverview().stats;
        lines.push(`【免费领取】今日领取 ${fc.todayClaimed} 张，活动剩余配额 ${fc.remaining} 张（${fc.status === 'active' ? '进行中' : fc.status === 'disabled' ? '未开启' : fc.status}）`);
    } catch {}
    return lines.join('\n');
}

async function checkExpiringUsers(cfg: any, today: string): Promise<void> {
    let users: any[] = [];
    try {
        users = userStore.listUsers().users || [];
    } catch {
        return;
    }
    const now = Date.now();
    for (const user of users) {
        if (!user || user.enabled === false) continue;
        const left = Number(user.expiresAt) - now;
        if (left <= 0 || left > cfg.expireHours * 3600 * 1000) continue;
        const hours = Math.max(1, Math.ceil(left / 3600 * 1000));
        await notifyEvent('expire', {
            title: `用户即将到期：${user.username}`,
            content: `用户 ${user.username}（#${user.id}）将在约 ${hours} 小时后到期（${fmtTime(Number(user.expiresAt))}），到期后需用新卡密续期。`,
            key: `expire:${user.id}:${today}`,
            throttleMs: 20 * 3600 * 1000,
            label: '到期提醒',
        });
        // 同时提醒用户本人（发到他自己配置的推送渠道；没配置 / 关了用户通知或到期提醒就跳过）
        const userCfg = userStore.getUserPushConfig(String(user.id));
        if (userCfg && userCfg.notifyEnabled !== false && userCfg.notificationTypes?.expire !== false) {
            await notifyUserEvent(String(user.id), {
                title: '账号即将到期提醒',
                content: `你的账号 ${user.username} 将在约 ${hours} 小时后到期（${fmtTime(Number(user.expiresAt))}），到期后请使用新卡密续期。`,
                key: `expire:${today}`,
                throttleMs: 20 * 3600 * 1000,
                label: '到期提醒',
            });
        }
    }
}

// ---------------- 流水推送：监听金币/点券/钻石/金豆流水（currency-ledger）的新增收支并推送 ----------------
const CURRENCY_NAMES: Record<string, string> = { gold: '金币', coupon: '点券', diamond: '钻石', goldBean: '金豆' };
// 登录校准、余额刷新、服务端推送等只是对账噪音，不算真正的收支流水
const LEDGER_NOISE_REASONS = new Set(['login_sync', 'balance_refresh', 'server_push', 'read_only_fallback', 'unknown_method']);
const LEDGER_STATE_FILE: string = getDataFile('ledger-push-state.json');
let ledgerStateCache: Record<string, number> | null = null;

function ledgerState(): Record<string, number> {
    if (ledgerStateCache) return ledgerStateCache;
    try {
        const raw = JSON.parse(fs.readFileSync(LEDGER_STATE_FILE, 'utf8') || '{}');
        ledgerStateCache = (raw && typeof raw === 'object' && raw.accounts && typeof raw.accounts === 'object') ? raw.accounts : {};
    } catch {
        ledgerStateCache = {};
    }
    return ledgerStateCache!;
}

function saveLedgerState(): void {
    try {
        ensureDataDir();
        try { fs.mkdirSync(path.dirname(LEDGER_STATE_FILE), { recursive: true }); } catch {}
        const tmp = `${LEDGER_STATE_FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ accounts: ledgerState() }), 'utf8');
        fs.renameSync(tmp, LEDGER_STATE_FILE);
    } catch {}
}

function buildLedgerCard(accountName: string, entries: any[]): { title: string, content: string } {
    const byCurrency: Record<string, any[]> = {};
    for (const e of entries) {
        const cur = String(e.currency || 'gold');
        (byCurrency[cur] = byCurrency[cur] || []).push(e);
    }
    const lines: string[] = [];
    lines.push(`账号：${accountName}`);
    for (const [cur, list] of Object.entries(byCurrency)) {
        lines.push(`【${CURRENCY_NAMES[cur] || cur}】`);
        for (const e of list) {
            const t = new Date(Number(e.ts) || Date.now());
            const hms = `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
            const reason = String(e.summaryLabel || e.reason || '变动').slice(0, 40);
            const delta = Number(e.delta) || 0;
            const sign = delta > 0 ? '+' : '-';
            lines.push(`- ${hms} ${reason}：${sign}${Math.abs(delta)}（余额 ${Number(e.balanceAfter) || 0}）`);
        }
    }
    const totalNet = entries.reduce((sum, e) => sum + (Number(e.delta) || 0), 0);
    lines.push('【本次合计】');
    lines.push(`- 共 ${entries.length} 笔，净变动 ${totalNet > 0 ? '+' : ''}${totalNet}`);
    return { title: `💰 流水推送 · ${accountName}`, content: lines.join('\n') };
}

let ledgerPolling = false;
/** 检查所有账号的货币流水，把新出现的收支按账号汇总成一张卡片推送。返回本次推送条数（供测试/日志用）。 */
async function pollLedgerOnce(): Promise<number> {
    if (ledgerPolling) return 0;
    ledgerPolling = true;
    let pushed = 0;
    try {
        const cfg = notifyStore.getConfig();
        const adminOn = cfg.enabled && cfg.events.ledger === true;
        let accounts: any[] = [];
        try { accounts = (store.getAccounts ? store.getAccounts().accounts : []) || []; } catch {}
        if (!accounts.length) return 0;
        const state = ledgerState();
        const now = Date.now();
        let changed = false;
        for (const acc of accounts) {
            const id = String(acc.id || '');
            if (!id) continue;
            if (typeof state[id] !== 'number') {
                // 第一次见到这个账号：只记起点，不补推历史流水
                state[id] = now;
                changed = true;
                continue;
            }
            const since = state[id];
            let entries: any[] = [];
            try { entries = readLedger(id, { days: 1, limit: 200 }).entries || []; } catch { continue; }
            if (!entries.length) continue;
            let maxTs = since;
            for (const e of entries) {
                const ts = Number(e.ts) || 0;
                if (ts > maxTs) maxTs = ts;
            }
            const fresh = entries
                .filter(e => Number(e.ts) > since && Number(e.delta) !== 0 && !LEDGER_NOISE_REASONS.has(String(e.reasonKey || '')))
                .sort((a, b) => Number(a.ts) - Number(b.ts));
            if (maxTs !== since) { state[id] = maxTs; changed = true; }
            if (!fresh.length) continue;
            const ownerId = String(acc.ownerId || 'admin');
            const card = buildLedgerCard(String(acc.name || id), fresh.slice(-20));
            try {
                if (ownerId === 'admin') {
                    if (adminOn && await notifyEvent('ledger', { ...card, label: '流水推送' })) pushed++;
                }
                else {
                    const userCfg = userStore.getUserPushConfig(ownerId);
                    if (userCfg && userCfg.notifyEnabled !== false && userCfg.notificationTypes && userCfg.notificationTypes.ledger !== false && enabledChannelsOf(userCfg).length) {
                        if (await notifyUserEvent(ownerId, { ...card, key: `ledger:${id}:${maxTs}`, label: '流水推送' })) pushed++;
                    }
                }
            } catch (e: any) {
                logger.warn(`流水推送异常（账号 ${acc.name || id}）: ${e?.message || e}`);
            }
        }
        if (changed) saveLedgerState();
        return pushed;
    } catch (e: any) {
        logger.warn(`pollLedgerOnce 异常: ${e?.message || e}`);
        return pushed;
    } finally {
        ledgerPolling = false;
    }
}

let running = false;
async function tick(now: Date = new Date()): Promise<void> {
    if (running) return;
    running = true;
    try {
        const cfg = notifyStore.getConfig();
        if (!cfg.enabled) return;
        const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
        const today = dateKey(now);
        if (cfg.events.digest && cfg.digestTime === hm && cfg.digestLastDate !== today) {
            notifyStore.setDigestLastDate(today);
            await sendBotText(`QQ农场每日播报 ${today}`, buildDigest(), '每日播报');
        }
        if (cfg.events.expire) await checkExpiringUsers(cfg, today);
        // 流水推送：每个 tick 检查一次货币流水新增（admin 账号走事件开关 ledger；普通用户账号走自己的渠道）
        await pollLedgerOnce();
    } catch (e: any) {
        logger.warn(`tick 异常: ${e?.message || e}`);
    } finally {
        running = false;
    }
}

let timer: any = null;
function startScheduler(): void {
    if (timer) return;
    timer = setInterval(() => { void tick(); }, 30_000);
    if (timer && typeof timer.unref === 'function') timer.unref();
}

module.exports = {
    setStatusProvider,
    getQQBotChannel,
    qqbotChannelStatus,
    userQQBotChannelStatus,
    sendBotText,
    notifyEvent,
    notifyAccountEvent,
    notifyUserEvent,
    sendToUserChannels,
    recordLoginFailure,
    buildDigest,
    pollLedgerOnce,
    buildLedgerCard,
    tick,
    startScheduler,
};
