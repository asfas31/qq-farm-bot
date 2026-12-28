export {};
/**
 * QQ 机器人事件通知配置（全新设计）。
 * 存储位置：<data>/notify-settings.json
 *
 * 只负责「哪些事件要推送到 QQ 官方机器人」；实际发送复用「下线提醒」里配置的 qqbot 渠道凭据
 * （store.json offlineReminder.channels 中 channel === 'qqbot' 且已启用的那一条）。
 */

const fs = require('node:fs');
const path = require('node:path');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');

const FILE: string = getDataFile('notify-settings.json');

const EVENT_KEYS = ['online', 'codeInvalid', 'register', 'freeClaim', 'security', 'expire', 'ledger', 'digest'];
const DEFAULT_EVENTS: Record<string, boolean> = {
    online: true,
    codeInvalid: true,
    register: true,
    freeClaim: true,
    security: true,
    expire: true,
    ledger: true,
    digest: false,
};

interface NotifyConfig {
    enabled: boolean;
    events: Record<string, boolean>;
    digestTime: string;
    expireHours: number;
    /** 最近一次已发送每日播报的日期（YYYY-MM-DD），防止同一天重复发 */
    digestLastDate: string;
}

function defaults(): NotifyConfig {
    return { enabled: true, events: { ...DEFAULT_EVENTS }, digestTime: '21:00', expireHours: 24, digestLastDate: '' };
}

function normalize(raw: any): NotifyConfig {
    const src = raw && typeof raw === 'object' ? raw : {};
    const events: Record<string, boolean> = {};
    for (const key of EVENT_KEYS) {
        events[key] = typeof src?.events?.[key] === 'boolean' ? src.events[key] : DEFAULT_EVENTS[key];
    }
    const timeStr = String(src.digestTime || '').trim();
    const digestTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr) ? timeStr : '21:00';
    const expireHours = Math.min(168, Math.max(1, Math.round(Number(src.expireHours) || 24)));
    return {
        enabled: src.enabled !== false,
        events,
        digestTime,
        expireHours,
        digestLastDate: /^\d{4}-\d{2}-\d{2}$/.test(String(src.digestLastDate || '')) ? String(src.digestLastDate) : '',
    };
}

let cache: NotifyConfig | null = null;
function getConfig(): NotifyConfig {
    if (cache) return cache;
    try {
        if (fs.existsSync(FILE)) {
            cache = normalize(JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}'));
            return cache;
        }
    } catch {}
    cache = defaults();
    return cache;
}

function save(): void {
    try {
        ensureDataDir();
        const dir = path.dirname(FILE);
        try { fs.mkdirSync(dir, { recursive: true }); } catch {}
        const tmp = `${FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(getConfig(), null, 2), 'utf8');
        fs.renameSync(tmp, FILE);
    } catch {}
}

function updateConfig(patch: any): NotifyConfig {
    const cur = getConfig();
    const src = patch && typeof patch === 'object' ? patch : {};
    const merged = normalize({
        ...cur,
        ...src,
        events: { ...cur.events, ...(src.events && typeof src.events === 'object' ? src.events : {}) },
    });
    // 修改配置不应重置当日播报标记，除非显式传入
    merged.digestLastDate = cur.digestLastDate;
    cache = merged;
    save();
    return merged;
}

function setDigestLastDate(dateStr: string): void {
    const cur = getConfig();
    cur.digestLastDate = String(dateStr || '');
    save();
}

module.exports = { EVENT_KEYS, getConfig, updateConfig, setDigestLastDate };
