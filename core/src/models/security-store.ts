export {};
/**
 * 安全管理存储：用户 IP 管理 + 安全审计日志（全新设计）。
 *
 * 数据文件：<data>/security.json
 *   - ips : { [ip]: { ip, firstSeen, lastSeen, hits, logins, loginFails, claims, blocked, blockedAt, blockedBy, note, users[] } }
 *   - logs: 安全审计日志（环形保留最近 MAX_LOGS 条）
 *
 * 所有写入都走内存缓存 + 原子落盘；IP 活跃度更新用 1.5s 防抖合并写盘，日志/封禁等关键操作立即落盘。
 */

const fs = require('node:fs');
const path = require('node:path');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');

const SEC_FILE: string = getDataFile('security.json');
const MAX_LOGS = 5000;
const MAX_IPS = 3000;

interface IpRecord {
    ip: string;
    firstSeen: number;
    lastSeen: number;
    hits: number;
    logins: number;
    loginFails: number;
    claims: number;
    blocked: boolean;
    blockedAt: number;
    blockedBy: string;
    note: string;
    users: string[];
    blockedHits?: number;
}

function normalizeIp(input: any): string {
    let ip = String(input ?? '').trim();
    if (!ip) return '';
    ip = ip.replace(/^::ffff:/i, '');
    if (ip === '::1') ip = '127.0.0.1';
    return ip.slice(0, 64);
}

function emptyState(): { nextLogId: number, logs: any[], ips: Record<string, IpRecord> } {
    return { nextLogId: 1, logs: [], ips: {} };
}

function load(): { nextLogId: number, logs: any[], ips: Record<string, IpRecord> } {
    try {
        if (fs.existsSync(SEC_FILE)) {
            const raw = JSON.parse(fs.readFileSync(SEC_FILE, 'utf8') || '{}');
            const logs = Array.isArray(raw?.logs) ? raw.logs.filter((l: any) => l && l.id) : [];
            const ips: Record<string, IpRecord> = {};
            if (raw && raw.ips && typeof raw.ips === 'object') {
                for (const [k, v] of Object.entries<any>(raw.ips)) {
                    const ip = normalizeIp(k);
                    if (!ip || !v) continue;
                    ips[ip] = {
                        ip,
                        firstSeen: Number(v.firstSeen) || 0,
                        lastSeen: Number(v.lastSeen) || 0,
                        hits: Number(v.hits) || 0,
                        logins: Number(v.logins) || 0,
                        loginFails: Number(v.loginFails) || 0,
                        claims: Number(v.claims) || 0,
                        blocked: v.blocked === true,
                        blockedAt: Number(v.blockedAt) || 0,
                        blockedBy: String(v.blockedBy || ''),
                        note: String(v.note || ''),
                        users: Array.isArray(v.users) ? v.users.map(String).slice(0, 12) : [],
                        blockedHits: Number(v.blockedHits) || 0,
                    };
                }
            }
            const maxLogId = logs.reduce((m: number, l: any) => Math.max(m, Number(l.id) || 0), 0);
            return { nextLogId: Math.max(Number(raw?.nextLogId) || 1, maxLogId + 1), logs, ips };
        }
    } catch {}
    return emptyState();
}

let cache: { nextLogId: number, logs: any[], ips: Record<string, IpRecord> } | null = null;
function state(): { nextLogId: number, logs: any[], ips: Record<string, IpRecord> } {
    if (!cache) cache = load();
    return cache;
}

let saveTimer: any = null;
function saveNow(): void {
    try {
        ensureDataDir();
        const dir = path.dirname(SEC_FILE);
        try { fs.mkdirSync(dir, { recursive: true }); } catch {}
        const tmp = `${SEC_FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(state()), 'utf8');
        fs.renameSync(tmp, SEC_FILE);
    } catch {}
}
function scheduleSave(): void {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 1500);
    if (saveTimer && typeof saveTimer.unref === 'function') saveTimer.unref();
}
function flush(): void {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    saveNow();
}

// ---------------- IP 记录 ----------------
function ensureIp(ipRaw: any): IpRecord | null {
    const ip = normalizeIp(ipRaw);
    if (!ip || ip === 'unknown') return null;
    const data = state();
    let rec = data.ips[ip];
    if (!rec) {
        const now = Date.now();
        rec = {
            ip, firstSeen: now, lastSeen: now, hits: 0, logins: 0, loginFails: 0, claims: 0,
            blocked: false, blockedAt: 0, blockedBy: '', note: '', users: [], blockedHits: 0,
        };
        data.ips[ip] = rec;
        // 超出上限时淘汰最久未活跃的 IP（保留已封禁的）
        const keys = Object.keys(data.ips);
        if (keys.length > MAX_IPS) {
            keys.filter(k => !data.ips[k].blocked)
                .sort((a, b) => (data.ips[a].lastSeen || 0) - (data.ips[b].lastSeen || 0))
                .slice(0, keys.length - MAX_IPS)
                .forEach(k => { delete data.ips[k]; });
        }
    }
    return rec;
}

/** 记录一次 IP 活跃（每个 API 请求调用；只更新内存 + 防抖落盘） */
function touchIp(ipRaw: any, patch: { username?: string, login?: boolean, fail?: boolean, claim?: boolean } = {}): void {
    const rec = ensureIp(ipRaw);
    if (!rec) return;
    const now = Date.now();
    rec.lastSeen = now;
    rec.hits = (rec.hits || 0) + 1;
    if (patch.login) rec.logins = (rec.logins || 0) + 1;
    if (patch.fail) rec.loginFails = (rec.loginFails || 0) + 1;
    if (patch.claim) rec.claims = (rec.claims || 0) + 1;
    const name = String(patch.username || '').trim();
    if (name) {
        rec.users = Array.isArray(rec.users) ? rec.users : [];
        if (!rec.users.includes(name) && rec.users.length < 12) rec.users.push(name);
    }
    scheduleSave();
}

function isBlocked(ipRaw: any): boolean {
    const ip = normalizeIp(ipRaw);
    if (!ip) return false;
    const rec = state().ips[ip];
    return !!(rec && rec.blocked);
}

const blockedLogAt = new Map<string, number>();
/** 被封禁 IP 再次访问：计数并限频写日志（同一 IP 60 秒最多一条） */
function hitBlocked(ipRaw: any, pathInfo?: string): void {
    const rec = ensureIp(ipRaw);
    if (!rec) return;
    rec.blockedHits = (rec.blockedHits || 0) + 1;
    rec.lastSeen = Date.now();
    const now = Date.now();
    if (now - (blockedLogAt.get(rec.ip) || 0) > 60 * 1000) {
        blockedLogAt.set(rec.ip, now);
        log({ type: 'ip_blocked', level: 'danger', ip: rec.ip, detail: `已封禁 IP 尝试访问 ${String(pathInfo || '').slice(0, 80)}` });
    }
    scheduleSave();
}

function blockIp(ipRaw: any, opts: { note?: string, by?: string } = {}): { ok: boolean, error?: string, ip?: IpRecord } {
    const rec = ensureIp(ipRaw);
    if (!rec) return { ok: false, error: 'IP 格式无效' };
    rec.blocked = true;
    rec.blockedAt = Date.now();
    rec.blockedBy = String(opts.by || 'admin');
    if (opts.note !== undefined) rec.note = String(opts.note || '').trim().slice(0, 120);
    saveNow();
    return { ok: true, ip: rec };
}

function unblockIp(ipRaw: any): { ok: boolean, error?: string, ip?: IpRecord } {
    const ip = normalizeIp(ipRaw);
    const rec = state().ips[ip];
    if (!rec) return { ok: false, error: 'IP 记录不存在' };
    rec.blocked = false;
    rec.blockedAt = 0;
    rec.blockedBy = '';
    saveNow();
    return { ok: true, ip: rec };
}

function setIpNote(ipRaw: any, note: any): { ok: boolean, error?: string, ip?: IpRecord } {
    const ip = normalizeIp(ipRaw);
    const rec = state().ips[ip];
    if (!rec) return { ok: false, error: 'IP 记录不存在' };
    rec.note = String(note || '').trim().slice(0, 120);
    saveNow();
    return { ok: true, ip: rec };
}

function removeIp(ipRaw: any): { ok: boolean, error?: string } {
    const ip = normalizeIp(ipRaw);
    if (!state().ips[ip]) return { ok: false, error: 'IP 记录不存在' };
    delete state().ips[ip];
    saveNow();
    return { ok: true };
}

function publicIp(rec: IpRecord): any {
    return {
        ip: rec.ip,
        firstSeen: rec.firstSeen || 0,
        lastSeen: rec.lastSeen || 0,
        hits: rec.hits || 0,
        logins: rec.logins || 0,
        loginFails: rec.loginFails || 0,
        claims: rec.claims || 0,
        blocked: rec.blocked === true,
        blockedAt: rec.blockedAt || 0,
        blockedBy: rec.blockedBy || '',
        blockedHits: rec.blockedHits || 0,
        note: rec.note || '',
        users: Array.isArray(rec.users) ? rec.users : [],
    };
}

function listIps(query: { keyword?: string, status?: string } = {}): { ips: any[], stats: { total: number, blocked: number, todayNew: number } } {
    const now = Date.now();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const kw = String(query.keyword || '').trim().toLowerCase();
    const status = String(query.status || '');
    const all = Object.values(state().ips);
    let ips = all.map(publicIp);
    if (kw) ips = ips.filter(r => r.ip.toLowerCase().includes(kw) || r.note.toLowerCase().includes(kw) || r.users.some((u: string) => u.toLowerCase().includes(kw)));
    if (status === 'blocked') ips = ips.filter(r => r.blocked);
    if (status === 'normal') ips = ips.filter(r => !r.blocked);
    ips.sort((a, b) => b.lastSeen - a.lastSeen);
    return {
        ips,
        stats: {
            total: all.length,
            blocked: all.filter(r => r.blocked).length,
            todayNew: all.filter(r => (r.firstSeen || 0) >= dayStart.getTime()).length,
        },
    };
}

// ---------------- 安全审计日志 ----------------
const LEVELS = ['info', 'warn', 'danger'];

function log(input: { type: string, level?: string, ip?: string, userId?: string, username?: string, role?: string, detail?: string }): any {
    const data = state();
    const entry = {
        id: String(data.nextLogId++),
        at: Date.now(),
        type: String(input.type || 'unknown'),
        level: LEVELS.includes(String(input.level)) ? String(input.level) : 'info',
        ip: normalizeIp(input.ip),
        userId: String(input.userId || ''),
        username: String(input.username || '').slice(0, 64),
        role: String(input.role || ''),
        detail: String(input.detail || '').slice(0, 300),
    };
    data.logs.push(entry);
    if (data.logs.length > MAX_LOGS) data.logs.splice(0, data.logs.length - MAX_LOGS);
    saveNow();
    return entry;
}

function listLogs(query: { type?: string, level?: string, keyword?: string, ip?: string, limit?: number, offset?: number } = {}): { logs: any[], total: number } {
    let logs = state().logs;
    const type = String(query.type || '').trim();
    const level = String(query.level || '').trim();
    const ip = String(query.ip || '').trim();
    const kw = String(query.keyword || '').trim().toLowerCase();
    if (type) logs = logs.filter(l => l.type === type);
    if (level) logs = logs.filter(l => l.level === level);
    if (ip) logs = logs.filter(l => String(l.ip || '').includes(ip));
    if (kw) logs = logs.filter(l => `${l.detail || ''} ${l.username || ''} ${l.ip || ''}`.toLowerCase().includes(kw));
    const total = logs.length;
    const limit = Math.min(500, Math.max(1, Math.floor(Number(query.limit) || 100)));
    const offset = Math.max(0, Math.floor(Number(query.offset) || 0));
    const page = logs.slice().sort((a, b) => (b.at || 0) - (a.at || 0)).slice(offset, offset + limit);
    return { logs: page, total };
}

function clearLogs(): { ok: boolean, cleared: number } {
    const data = state();
    const cleared = data.logs.length;
    data.logs = [];
    saveNow();
    return { ok: true, cleared };
}

function overview(): any {
    const now = Date.now();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const since24h = now - 24 * 60 * 60 * 1000;
    const logs = state().logs;
    const ips = Object.values(state().ips);
    return {
        ipsTotal: ips.length,
        ipsBlocked: ips.filter(r => r.blocked).length,
        ipsTodayNew: ips.filter(r => (r.firstSeen || 0) >= dayStart.getTime()).length,
        logsTotal: logs.length,
        logsToday: logs.filter(l => (l.at || 0) >= dayStart.getTime()).length,
        loginSuccessToday: logs.filter(l => l.type === 'login_success' && (l.at || 0) >= dayStart.getTime()).length,
        loginFailed24h: logs.filter(l => l.type === 'login_failed' && (l.at || 0) >= since24h).length,
        danger24h: logs.filter(l => l.level === 'danger' && (l.at || 0) >= since24h).length,
    };
}

module.exports = {
    touchIp,
    isBlocked,
    hitBlocked,
    blockIp,
    unblockIp,
    setIpNote,
    removeIp,
    listIps,
    log,
    listLogs,
    clearLogs,
    overview,
    flush,
    normalizeIp,
};
