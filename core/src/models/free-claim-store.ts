export {};
/**
 * 免费领取卡密活动（全新设计）。
 *
 * 数据文件：<data>/free-claim.json
 *   config : 活动配置（开关 / 标题 / 说明 / 每张天数 / 总配额 / 每 IP 限领 / 每用户限领 / 是否需登录 / 起止时间）
 *   records: 领取记录（领取成功即生成一张真实可用的卡密，记录里保留卡密原文供管理员查看）
 *
 * 防刷：同一 IP 最多领取 perIpLimit 张；登录用户再叠加 perUserLimit 张；总量受 totalQuota 限制。
 */

const fs = require('node:fs');
const path = require('node:path');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');
const cardkeyStore = require('./cardkey-store');

const FILE: string = getDataFile('free-claim.json');
const MAX_RECORDS = 20000;

interface FreeClaimConfig {
    enabled: boolean;
    title: string;
    desc: string;
    days: number;
    totalQuota: number;
    perIpLimit: number;
    perUserLimit: number;
    requireLogin: boolean;
    startAt: number;
    endAt: number;
}

const DEFAULT_CONFIG: FreeClaimConfig = {
    enabled: false,
    title: '免费领取体验卡密',
    desc: '活动期间每个 IP 可免费领取一张体验卡密，先到先得。',
    days: 1,
    totalQuota: 100,
    perIpLimit: 1,
    perUserLimit: 1,
    requireLogin: false,
    startAt: 0,
    endAt: 0,
};

function clampInt(v: any, min: number, max: number, fallback: number): number {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function normalizeConfig(raw: any): FreeClaimConfig {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
        enabled: src.enabled === true,
        title: String(src.title ?? DEFAULT_CONFIG.title).trim().slice(0, 40) || DEFAULT_CONFIG.title,
        desc: String(src.desc ?? DEFAULT_CONFIG.desc).trim().slice(0, 200),
        days: clampInt(src.days, 1, 365, DEFAULT_CONFIG.days),
        totalQuota: clampInt(src.totalQuota, 1, 100000, DEFAULT_CONFIG.totalQuota),
        perIpLimit: clampInt(src.perIpLimit, 1, 100, DEFAULT_CONFIG.perIpLimit),
        perUserLimit: clampInt(src.perUserLimit, 1, 100, DEFAULT_CONFIG.perUserLimit),
        requireLogin: src.requireLogin === true,
        startAt: Math.max(0, Number(src.startAt) || 0),
        endAt: Math.max(0, Number(src.endAt) || 0),
    };
}

function load(): { nextId: number, config: FreeClaimConfig, records: any[] } {
    try {
        if (fs.existsSync(FILE)) {
            const raw = JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}');
            const records = Array.isArray(raw?.records) ? raw.records.filter((r: any) => r && r.code) : [];
            const maxId = records.reduce((m: number, r: any) => Math.max(m, Number(r.id) || 0), 0);
            return {
                nextId: Math.max(Number(raw?.nextId) || 1, maxId + 1),
                config: normalizeConfig(raw?.config),
                records,
            };
        }
    } catch {}
    return { nextId: 1, config: { ...DEFAULT_CONFIG }, records: [] };
}

let cache: { nextId: number, config: FreeClaimConfig, records: any[] } | null = null;
function data(): { nextId: number, config: FreeClaimConfig, records: any[] } {
    if (!cache) cache = load();
    return cache;
}

function save(): void {
    try {
        ensureDataDir();
        const dir = path.dirname(FILE);
        try { fs.mkdirSync(dir, { recursive: true }); } catch {}
        const tmp = `${FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data()), 'utf8');
        fs.renameSync(tmp, FILE);
    } catch {}
}

function periodStatus(cfg: FreeClaimConfig, now: number = Date.now()): string {
    if (!cfg.enabled) return 'disabled';
    if (cfg.startAt > 0 && now < cfg.startAt) return 'not_started';
    if (cfg.endAt > 0 && now > cfg.endAt) return 'ended';
    if (data().records.length >= cfg.totalQuota) return 'sold_out';
    return 'active';
}

function evaluate(ipRaw: string, auth: { userId: string, username: string, role: string } | null, now: number = Date.now()): { status: string, canClaim: boolean, reason: string, info: any } {
    const d = data();
    const cfg = d.config;
    const ip = String(ipRaw || '');
    const status = periodStatus(cfg, now);
    const claimed = d.records.length;
    const remaining = Math.max(0, cfg.totalQuota - claimed);
    let canClaim = true;
    let reason = '';
    let needLogin = false;
    if (status === 'disabled') { canClaim = false; reason = '活动未开启'; }
    else if (status === 'not_started') { canClaim = false; reason = `活动尚未开始（${cfg.startAt ? new Date(cfg.startAt).toLocaleString() : ''} 开始）`; }
    else if (status === 'ended') { canClaim = false; reason = '活动已结束'; }
    else if (status === 'sold_out') { canClaim = false; reason = '活动卡密已领完'; }
    if (canClaim && cfg.requireLogin && !auth) { canClaim = false; needLogin = true; reason = '请登录后再领取'; }
    if (canClaim && ip) {
        const ipCount = d.records.filter(r => String(r.ip || '') === ip).length;
        if (ipCount >= cfg.perIpLimit) { canClaim = false; reason = cfg.perIpLimit <= 1 ? '当前 IP 已领取过' : `当前 IP 已达到领取上限（${cfg.perIpLimit} 张）`; }
    }
    if (canClaim && auth && auth.role === 'user') {
        const userCount = d.records.filter(r => String(r.userId || '') === String(auth.userId)).length;
        if (userCount >= cfg.perUserLimit) { canClaim = false; reason = cfg.perUserLimit <= 1 ? '你已领取过该活动卡密' : `你已达到领取上限（${cfg.perUserLimit} 张）`; }
    }
    const info = {
        enabled: cfg.enabled,
        title: cfg.title,
        desc: cfg.desc,
        days: cfg.days,
        startAt: cfg.startAt,
        endAt: cfg.endAt,
        requireLogin: cfg.requireLogin,
        totalQuota: cfg.totalQuota,
        remaining,
        perIpLimit: cfg.perIpLimit,
        perUserLimit: cfg.perUserLimit,
        status,
        canClaim,
        needLogin,
        reason,
    };
    return { status, canClaim, reason: needLogin ? reason : reason, info };
}

function getPublicInfo(ip: string, auth: any): any {
    return evaluate(ip, auth || null).info;
}

function claim(input: { ip: string, auth?: { userId: string, username: string, role: string } | null }): { ok: boolean, error?: string, errorType?: string, code?: string, days?: number, remaining?: number, keyId?: string } {
    const auth = input.auth || null;
    const ip = String(input.ip || '');
    const ev = evaluate(ip, auth);
    if (!ev.canClaim) return { ok: false, error: ev.reason || '当前无法领取', errorType: ev.info.needLogin ? 'login_required' : ev.info.status };
    const d = data();
    const cfg = d.config;
    const created = cardkeyStore.createKeys({
        count: 1,
        days: cfg.days,
        maxUses: 1,
        note: `免费领取活动${auth ? ` (${auth.username})` : ''}`,
        createdBy: 'free-claim',
    });
    if (!created.ok || !created.keys || !created.keys[0]) return { ok: false, error: created.error || '生成卡密失败' };
    const key = created.keys[0];
    const rec = {
        id: String(d.nextId++),
        at: Date.now(),
        ip,
        userId: auth ? String(auth.userId) : '',
        username: auth ? String(auth.username) : '',
        role: auth ? String(auth.role) : '',
        keyId: String(key.id),
        code: String(key.code),
        days: Number(key.days) || cfg.days,
    };
    d.records.push(rec);
    if (d.records.length > MAX_RECORDS) d.records.splice(0, d.records.length - MAX_RECORDS);
    save();
    return { ok: true, code: rec.code, days: rec.days, keyId: rec.keyId, remaining: Math.max(0, cfg.totalQuota - d.records.length) };
}

function updateConfig(patch: any): { ok: boolean, config?: FreeClaimConfig, error?: string } {
    const cur = data().config;
    const merged = normalizeConfig({ ...cur, ...(patch && typeof patch === 'object' ? patch : {}) });
    if (merged.startAt > 0 && merged.endAt > 0 && merged.endAt <= merged.startAt) {
        return { ok: false, error: '结束时间必须晚于开始时间' };
    }
    data().config = merged;
    save();
    return { ok: true, config: merged };
}

function resetRecords(): { ok: boolean, cleared: number } {
    const d = data();
    const cleared = d.records.length;
    d.records = [];
    save();
    return { ok: true, cleared };
}

function adminOverview(): any {
    const d = data();
    const now = Date.now();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const cfg = d.config;
    return {
        config: cfg,
        stats: {
            claimed: d.records.length,
            remaining: Math.max(0, cfg.totalQuota - d.records.length),
            todayClaimed: d.records.filter(r => (Number(r.at) || 0) >= dayStart.getTime()).length,
            status: periodStatus(cfg, now),
        },
        records: d.records.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)).slice(0, 200),
    };
}

module.exports = {
    getPublicInfo,
    claim,
    updateConfig,
    resetRecords,
    adminOverview,
};
