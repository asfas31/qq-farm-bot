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

interface FreeClaimState {
    nextId: number;
    config: FreeClaimConfig;
    records: any[];
    /** 领取池：管理员预先放进来、等下一个领取者领取的卡密（按先后顺序发放） */
    pool: Array<{ keyId: string, addedAt: number, addedBy: string }>;
}

function load(): FreeClaimState {
    try {
        if (fs.existsSync(FILE)) {
            const raw = JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}');
            const records = Array.isArray(raw?.records) ? raw.records.filter((r: any) => r && r.code) : [];
            const pool = Array.isArray(raw?.pool)
                ? raw.pool.filter((p: any) => p && p.keyId).map((p: any) => ({ keyId: String(p.keyId), addedAt: Number(p.addedAt) || Date.now(), addedBy: String(p.addedBy || '') }))
                : [];
            const maxId = records.reduce((m: number, r: any) => Math.max(m, Number(r.id) || 0), 0);
            return {
                nextId: Math.max(Number(raw?.nextId) || 1, maxId + 1),
                config: normalizeConfig(raw?.config),
                records,
                pool,
            };
        }
    } catch {}
    return { nextId: 1, config: { ...DEFAULT_CONFIG }, records: [], pool: [] };
}

let cache: FreeClaimState | null = null;
function data(): FreeClaimState {
    if (!cache) cache = load();
    return cache;
}

// ---------------- 领取池辅助 ----------------
function findKeyById(keyId: string): any {
    try {
        const list = cardkeyStore.listKeys();
        return (list?.keys || []).find((k: any) => String(k.id) === String(keyId)) || null;
    } catch {
        return null;
    }
}

/** 卡密能否放进领取池 / 交给领取者：返回空串表示可用，否则返回原因 */
function keyUnusableReason(key: any): string {
    if (!key) return '对应卡密已被删除';
    if (key.status === 'used') return '该卡密已被使用完（注册或续期已消耗）';
    if (key.status === 'disabled') return '该卡密已停用';
    if (key.status === 'expired') return '该卡密已过期';
    if (key.status !== 'active') return '该卡密当前不可用';
    return '';
}

function publicPool(): any[] {
    return data().pool.map((item) => {
        const key = findKeyById(item.keyId);
        if (!key) return null;
        return {
            keyId: item.keyId,
            code: key.code,
            days: Number(key.days) || 0,
            status: key.status,
            usable: !keyUnusableReason(key),
            note: key.note || '',
            addedAt: item.addedAt,
            addedBy: item.addedBy || '',
        };
    }).filter(Boolean);
}

/**
 * 把一张卡密放进领取池（下一个领取者会直接领到它，而不是自动生成新卡密）。
 * 同时回收这张卡密已有的免费领取记录（相当于「这张还没被用掉的卡又放回池里了」），避免重复占配额。
 */
function poolAdd(keyIdInput: any, addedBy: string = ''): { ok: boolean, error?: string, code?: string, recycledRecords?: number } {
    const d = data();
    const key = findKeyById(String(keyIdInput || ''));
    if (!key) return { ok: false, error: '卡密不存在' };
    const reason = keyUnusableReason(key);
    if (reason) return { ok: false, error: reason + '，无法加入领取池' };
    if (d.pool.some(p => p.keyId === String(key.id))) return { ok: false, error: '该卡密已在领取池中' };
    const before = d.records.length;
    d.records = d.records.filter(r => String(r.keyId) !== String(key.id));
    d.pool.push({ keyId: String(key.id), addedAt: Date.now(), addedBy: String(addedBy || '') });
    save();
    return { ok: true, code: key.code, recycledRecords: before - d.records.length };
}

/** 把卡密从领取池移出 */
function poolRemove(keyIdInput: any): { ok: boolean, error?: string, code?: string } {
    const d = data();
    const idx = d.pool.findIndex(p => p.keyId === String(keyIdInput || ''));
    if (idx < 0) return { ok: false, error: '该卡密不在领取池中' };
    const [removed] = d.pool.splice(idx, 1);
    save();
    const key = findKeyById(removed.keyId);
    return { ok: true, code: key?.code || '' };
}

/**
 * 领取记录 → 重新加入领取池：撤销这条领取记录（释放配额与 IP/用户限领计数），
 * 并把对应的卡密放回领取池（仅当卡密还没被注册/续期使用掉）。
 */
function recycleRecord(recordIdInput: any, addedBy: string = ''): { ok: boolean, error?: string, code?: string } {
    const d = data();
    const idx = d.records.findIndex(r => String(r.id) === String(recordIdInput));
    if (idx < 0) return { ok: false, error: '领取记录不存在' };
    const record = d.records[idx];
    const key = findKeyById(record.keyId);
    const reason = keyUnusableReason(key);
    if (reason) return { ok: false, error: reason + '，无法放回领取池' };
    d.records.splice(idx, 1);
    if (!d.pool.some(p => p.keyId === String(record.keyId))) {
        d.pool.push({ keyId: String(record.keyId), addedAt: Date.now(), addedBy: String(addedBy || '') });
    }
    save();
    return { ok: true, code: record.code };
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

/**
 * 当前可发放的卡密库存：「卡密管理」与「免费领取活动」共用同一份卡密。
 *   - pool：领取池里可用且还没被领走的（优先发放）
 *   - loose：卡密管理里其余「未使用、启用、未过期」且还没被领走的卡密（按生成先后发放）
 */
function availableStock(): { pool: any[], loose: any[], total: number } {
    const d = data();
    const claimedKeyIds = new Set(d.records.map(r => String(r.keyId || '')));
    const poolKeys: any[] = [];
    const seen = new Set<string>();
    for (const item of d.pool) {
        const key = findKeyById(item.keyId);
        const id = String(item.keyId);
        if (!key || seen.has(id) || claimedKeyIds.has(id) || keyUnusableReason(key)) continue;
        poolKeys.push(key);
        seen.add(id);
    }
    let all: any[] = [];
    try { all = cardkeyStore.listKeys().keys || []; } catch {}
    const loose = all
        .filter((key: any) => key && !seen.has(String(key.id)) && !claimedKeyIds.has(String(key.id)) && !keyUnusableReason(key))
        .sort((a: any, b: any) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
    return { pool: poolKeys, loose, total: poolKeys.length + loose.length };
}

function periodStatus(cfg: FreeClaimConfig, now: number = Date.now()): string {
    if (!cfg.enabled) return 'disabled';
    if (cfg.startAt > 0 && now < cfg.startAt) return 'not_started';
    if (cfg.endAt > 0 && now > cfg.endAt) return 'ended';
    if (data().records.length >= cfg.totalQuota) return 'sold_out';
    if (availableStock().total <= 0) return 'sold_out';
    return 'active';
}

function evaluate(ipRaw: string, auth: { userId: string, username: string, role: string } | null, now: number = Date.now()): { status: string, canClaim: boolean, reason: string, info: any } {
    const d = data();
    const cfg = d.config;
    const ip = String(ipRaw || '');
    const status = periodStatus(cfg, now);
    const claimed = d.records.length;
    const quotaLeft = Math.max(0, cfg.totalQuota - claimed);
    const stockTotal = availableStock().total;
    const remaining = Math.min(quotaLeft, stockTotal);
    let canClaim = true;
    let reason = '';
    let needLogin = false;
    if (status === 'disabled') { canClaim = false; reason = '活动未开启'; }
    else if (status === 'not_started') { canClaim = false; reason = `活动尚未开始（${cfg.startAt ? new Date(cfg.startAt).toLocaleString() : ''} 开始）`; }
    else if (status === 'ended') { canClaim = false; reason = '活动已结束'; }
    else if (status === 'sold_out') {
        canClaim = false;
        reason = quotaLeft <= 0 ? '活动卡密已领完' : '活动卡密已领完（卡密管理里没有可用的未使用卡密）';
    }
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
    // 与「卡密管理」共用同一份卡密：先取领取池里可用卡密（顺带清掉池里已删除/已用完/停用/过期的）；
    // 池里没有时，直接从卡密管理里未使用且可用的卡密按生成先后发放（不再另外自动生成新卡密）
    let key: any = null;
    let fromPool = false;
    while (d.pool.length) {
        const item = d.pool[0];
        const pooled = findKeyById(item.keyId);
        if (!pooled || keyUnusableReason(pooled)) { d.pool.shift(); continue; }
        key = pooled;
        fromPool = true;
        d.pool.shift();
        break;
    }
    if (!key) {
        try {
            const all = cardkeyStore.listKeys().keys || [];
            const loose = all
                .filter((k: any) => k && !keyUnusableReason(k))
                .sort((a: any, b: any) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
            if (loose.length) key = loose[0];
        } catch {}
    }
    if (!key) {
        save();
        return { ok: false, error: '活动卡密已领完：卡密管理里没有可用的未使用卡密，请先生成卡密', errorType: 'sold_out' };
    }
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
        fromPool,
        source: fromPool ? 'pool' : 'stock',
    };
    d.records.push(rec);
    if (d.records.length > MAX_RECORDS) d.records.splice(0, d.records.length - MAX_RECORDS);
    save();
    const left = Math.max(0, cfg.totalQuota - d.records.length);
    return { ok: true, code: rec.code, days: rec.days, keyId: rec.keyId, remaining: Math.min(left, availableStock().total) };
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
    const pool = publicPool();
    const stock = availableStock();
    return {
        config: cfg,
        stats: {
            claimed: d.records.length,
            remaining: Math.min(Math.max(0, cfg.totalQuota - d.records.length), stock.total),
            todayClaimed: d.records.filter(r => (Number(r.at) || 0) >= dayStart.getTime()).length,
            status: periodStatus(cfg, now),
            poolCount: pool.length,
            stockCount: stock.total,
        },
        pool,
        records: d.records.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)).slice(0, 200),
    };
}

module.exports = {
    getPublicInfo,
    claim,
    updateConfig,
    resetRecords,
    adminOverview,
    poolAdd,
    poolRemove,
    recycleRecord,
};
