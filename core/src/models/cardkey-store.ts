export {};
/**
 * 卡密存储（全新设计）。
 *
 * 存储位置：<data>/cardkeys.json
 * 卡密用途：注册开通账号（用户名+密码+卡密）或已登录用户续期（再兑一张卡密）。
 * 字段：days（兑换后增加的天数）、maxUses（可被使用的次数）、expiresAt（兑换截止时间，0=不限）、
 *       status（active / used / disabled）、usedBy（使用记录）。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');

const KEYS_FILE: string = getDataFile('cardkeys.json');
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_GROUPS = 4;
const GROUP_SIZE = 4;

function ensureDirOf(file: string): void {
    try { ensureDataDir(); } catch {}
    const dir = path.dirname(file);
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
}

function atomicWrite(data: any): void {
    ensureDirOf(KEYS_FILE);
    const tmp = `${KEYS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, KEYS_FILE);
}

function normalizeCode(input: any): string {
    return String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatCode(raw: string): string {
    const groups: string[] = [];
    for (let i = 0; i < raw.length; i += GROUP_SIZE) groups.push(raw.slice(i, i + GROUP_SIZE));
    return groups.join('-');
}

function generateRawCode(): string {
    const bytes = crypto.randomBytes(CODE_GROUPS * GROUP_SIZE);
    let out = '';
    for (let i = 0; i < CODE_GROUPS * GROUP_SIZE; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
    return out;
}

function load(): { nextId: number, keys: any[] } {
    try {
        if (fs.existsSync(KEYS_FILE)) {
            const raw = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8') || '{}');
            const keys = Array.isArray(raw?.keys) ? raw.keys.filter((k: any) => k && k.id && k.code) : [];
            const maxId = keys.reduce((m: number, k: any) => Math.max(m, Number(k.id) || 0), 0);
            return { nextId: Math.max(Number(raw?.nextId) || 1, maxId + 1), keys };
        }
    } catch {}
    return { nextId: 1, keys: [] };
}

let cache: { nextId: number, keys: any[] } | null = null;
function data(): { nextId: number, keys: any[] } {
    if (!cache) cache = load();
    return cache;
}
function save(): void { atomicWrite(data()); }

function isExpired(key: any, now: number = Date.now()): boolean {
    const exp = Number(key.expiresAt) || 0;
    return exp > 0 && now > exp;
}

function effectiveStatus(key: any, now: number = Date.now()): string {
    if (key.status === 'disabled') return 'disabled';
    if ((Number(key.uses) || 0) >= (Number(key.maxUses) || 1)) return 'used';
    if (isExpired(key, now)) return 'expired';
    return 'active';
}

function publicKey(key: any) {
    const now = Date.now();
    return {
        id: String(key.id),
        code: key.code,
        days: Number(key.days) || 0,
        maxUses: Number(key.maxUses) || 1,
        uses: Number(key.uses) || 0,
        note: String(key.note || ''),
        status: effectiveStatus(key, now),
        storedStatus: key.status,
        createdAt: Number(key.createdAt) || 0,
        expiresAt: Number(key.expiresAt) || 0,
        createdBy: String(key.createdBy || 'admin'),
        usedBy: Array.isArray(key.usedBy) ? key.usedBy : [],
    };
}

function listKeys(): { keys: any[], stats: { total: number, unused: number, used: number, disabled: number, expired: number } } {
    const now = Date.now();
    const keys = data().keys.map(publicKey).sort((a, b) => b.createdAt - a.createdAt);
    return {
        keys,
        stats: {
            total: keys.length,
            unused: keys.filter(k => k.status === 'active').length,
            used: keys.filter(k => k.status === 'used').length,
            disabled: keys.filter(k => k.status === 'disabled').length,
            expired: keys.filter(k => k.status === 'expired').length,
        },
    };
}

function createKeys(input: { count?: number, days?: number, maxUses?: number, note?: string, expiresAt?: number, createdBy?: string }): { ok: boolean, error?: string, keys?: any[] } {
    const count = Math.min(100, Math.max(1, Math.floor(Number(input.count) || 1)));
    const days = Math.min(3650, Math.max(1, Math.floor(Number(input.days) || 0)));
    if (!days) return { ok: false, error: '天数无效（1~3650）' };
    const maxUses = Math.min(10000, Math.max(1, Math.floor(Number(input.maxUses) || 1)));
    const note = String(input.note || '').trim().slice(0, 120);
    const expiresAt = Math.max(0, Math.floor(Number(input.expiresAt) || 0));
    const createdBy = String(input.createdBy || 'admin');
    const store = data();
    const now = Date.now();
    const existing = new Set(store.keys.map((k: any) => normalizeCode(k.code)));
    const created: any[] = [];
    for (let i = 0; i < count; i++) {
        let raw = '';
        let code = '';
        for (let tries = 0; tries < 20; tries++) {
            raw = generateRawCode();
            if (!existing.has(raw)) break;
        }
        existing.add(raw);
        code = formatCode(raw);
        const rec = {
            id: String(store.nextId++),
            code,
            days,
            maxUses,
            uses: 0,
            note,
            status: 'active',
            createdAt: now,
            expiresAt,
            createdBy,
            usedBy: [],
        };
        store.keys.push(rec);
        created.push(publicKey(rec));
    }
    save();
    return { ok: true, keys: created };
}

function findByCode(codeInput: any): any | null {
    const norm = normalizeCode(codeInput);
    if (!norm) return null;
    return data().keys.find((k: any) => normalizeCode(k.code) === norm) || null;
}

function verify(codeInput: any): { ok: boolean, error?: string, key?: any } {
    const key = findByCode(codeInput);
    if (!key) return { ok: false, error: '卡密不存在' };
    const now = Date.now();
    const status = effectiveStatus(key, now);
    if (status === 'disabled') return { ok: false, error: '卡密已被停用' };
    if (status === 'used') return { ok: false, error: '卡密已用完' };
    if (status === 'expired') return { ok: false, error: '卡密已过兑换期限' };
    return { ok: true, key };
}

function consume(codeInput: any, user: { id: string, username: string }): { ok: boolean, error?: string, key?: any } {
    const v = verify(codeInput);
    if (!v.ok) return v;
    const key = v.key;
    key.uses = (Number(key.uses) || 0) + 1;
    key.usedBy = Array.isArray(key.usedBy) ? key.usedBy : [];
    key.usedBy.push({ userId: String(user.id), username: String(user.username), at: Date.now() });
    if (key.uses >= (Number(key.maxUses) || 1)) key.status = 'used';
    save();
    return { ok: true, key: publicKey(key) };
}

/** 撤销一次已记录的使用（注册中途失败时回滚用） */
function rollbackConsume(codeInput: any): void {
    const key = findByCode(codeInput);
    if (!key) return;
    if (key.uses > 0) key.uses -= 1;
    if (Array.isArray(key.usedBy) && key.usedBy.length) key.usedBy.pop();
    if (key.status === 'used' && key.uses < (Number(key.maxUses) || 1)) key.status = 'active';
    save();
}

function setStatus(id: string, status: 'active' | 'disabled'): { ok: boolean, error?: string, key?: any } {
    const key = data().keys.find((k: any) => String(k.id) === String(id));
    if (!key) return { ok: false, error: '卡密不存在' };
    if (status === 'disabled') {
        key.status = 'disabled';
    } else if (status === 'active') {
        key.status = (Number(key.uses) || 0) >= (Number(key.maxUses) || 1) ? 'used' : 'active';
    } else {
        return { ok: false, error: '不支持的状态' };
    }
    save();
    return { ok: true, key: publicKey(key) };
}

function setStatusMany(ids: string[], status: 'active' | 'disabled'): { ok: boolean, updated: number } {
    let updated = 0;
    for (const id of Array.isArray(ids) ? ids : []) {
        const r = setStatus(String(id), status);
        if (r.ok) updated++;
    }
    return { ok: true, updated };
}

function deleteKey(id: string): { ok: boolean, error?: string } {
    const store = data();
    const idx = store.keys.findIndex((k: any) => String(k.id) === String(id));
    if (idx < 0) return { ok: false, error: '卡密不存在' };
    store.keys.splice(idx, 1);
    save();
    return { ok: true };
}

function deleteKeys(ids: string[]): { ok: boolean, deleted: number } {
    const store = data();
    const set = new Set((Array.isArray(ids) ? ids : []).map(String));
    const before = store.keys.length;
    store.keys = store.keys.filter((k: any) => !set.has(String(k.id)));
    if (store.keys.length !== before) save();
    return { ok: true, deleted: before - store.keys.length };
}

module.exports = {
    listKeys,
    createKeys,
    findByCode,
    verify,
    consume,
    rollbackConsume,
    setStatus,
    setStatusMany,
    deleteKey,
    deleteKeys,
};
