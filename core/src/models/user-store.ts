export {};
/**
 * 多用户账号与会话存储（全新设计）。
 *
 * 存储位置：<data>/users.json（用户）、<data>/sessions.json（会话）
 * 角色：
 *   - admin：内置超级管理员（密码仍由 admin-store 管理），可看/管全部账号与卡密、用户；
 *   - user ：卡密开通的普通用户，只能看/管自己名下（ownerId = userId）的账号。
 * 会话持久化到磁盘，有效期取「7 天」与「用户到期时间」中更早的那个。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');

const USERS_FILE: string = getDataFile('users.json');
const SESSIONS_FILE: string = getDataFile('sessions.json');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const USERNAME_RE = /^[A-Za-z0-9_]{3,32}$/;
const MIN_PASSWORD_LEN = 6;
const MAX_FAILED = 10;
const FAILED_LOCK_MS = 15 * 60 * 1000;

const failedState = new Map<string, { count: number, lockedUntil: number }>();

function ensureDirOf(file: string): void {
    try { ensureDataDir(); } catch {}
    const dir = path.dirname(file);
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
}

function atomicWrite(file: string, data: any): void {
    ensureDirOf(file);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
}

function readJson(file: string, fallback: any): any {
    try {
        if (!fs.existsSync(file)) return fallback;
        const raw = fs.readFileSync(file, 'utf8');
        return raw.trim() ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

// ---------------- password ----------------
function hashPassword(password: string, salt: string): string {
    return crypto.scryptSync(String(password), String(salt), 32).toString('hex');
}

function makePassword(password: string): { salt: string, password: string } {
    const salt = crypto.randomBytes(16).toString('hex');
    return { salt, password: hashPassword(password, salt) };
}

function verifyPassword(user: any, password: string): boolean {
    try {
        const expected = Buffer.from(String(user.password || ''), 'hex');
        const got = crypto.scryptSync(String(password), String(user.salt || ''), 32);
        return expected.length === got.length && expected.length > 0 && crypto.timingSafeEqual(expected, got);
    } catch {
        return false;
    }
}

// ---------------- users ----------------
function loadUsers(): { nextId: number, users: any[] } {
    const raw = readJson(USERS_FILE, { nextId: 1, users: [] });
    const users = Array.isArray(raw?.users) ? raw.users.filter((u: any) => u && u.id && u.username) : [];
    const maxId = users.reduce((m: number, u: any) => Math.max(m, Number(u.id) || 0), 0);
    return { nextId: Math.max(Number(raw?.nextId) || 1, maxId + 1), users };
}

let usersCache: { nextId: number, users: any[] } | null = null;
function usersData(): { nextId: number, users: any[] } {
    if (!usersCache) usersCache = loadUsers();
    return usersCache;
}
function saveUsers(): void { atomicWrite(USERS_FILE, usersData()); }

function normalizeUsername(input: any): string { return String(input ?? '').trim(); }
function sameName(a: string, b: string): boolean { return a.toLowerCase() === b.toLowerCase(); }

function findById(id: string): any | null {
    return usersData().users.find(u => String(u.id) === String(id)) || null;
}
function findByUsername(username: string): any | null {
    const name = normalizeUsername(username);
    if (!name) return null;
    return usersData().users.find(u => sameName(String(u.username), name)) || null;
}

function publicUser(user: any): any {
    if (!user) return null;
    return {
        id: String(user.id),
        username: user.username,
        role: 'user',
        createdAt: Number(user.createdAt) || 0,
        expiresAt: Number(user.expiresAt) || 0,
        enabled: user.enabled !== false,
        lastLoginAt: Number(user.lastLoginAt) || 0,
    };
}

function getPublicUser(id: string): any | null { return publicUser(findById(id)); }

function listUsers(): { users: any[], stats: { total: number, active: number, expired: number, disabled: number } } {
    const now = Date.now();
    const users = usersData().users
        .map(publicUser)
        .sort((a, b) => b.createdAt - a.createdAt);
    const stats = {
        total: users.length,
        active: users.filter(u => u.enabled && u.expiresAt > now).length,
        expired: users.filter(u => u.expiresAt <= now).length,
        disabled: users.filter(u => !u.enabled).length,
    };
    return { users, stats };
}

function validateUsernamePassword(usernameInput: any, passwordInput: any): { ok: boolean, error?: string } {
    const username = normalizeUsername(usernameInput);
    const password = String(passwordInput ?? '');
    if (!USERNAME_RE.test(username)) return { ok: false, error: '用户名需为 3~32 位字母、数字或下划线' };
    // 登录接口把 admin 固定路由到超级管理员校验，普通用户若占用该名字将永远无法登录，直接保留。
    if (username.toLowerCase() === 'admin') return { ok: false, error: '该用户名不可用（系统保留）' };
    if (password.length < MIN_PASSWORD_LEN) return { ok: false, error: `密码至少 ${MIN_PASSWORD_LEN} 位` };
    if (password.length > 128) return { ok: false, error: '密码过长' };
    return { ok: true };
}

function createUser(input: { username: string, password: string, days: number, cardKeyId?: string, note?: string }): { ok: boolean, error?: string, user?: any } {
    const username = normalizeUsername(input.username);
    const check = validateUsernamePassword(username, input.password);
    if (!check.ok) return { ok: false, error: check.error };
    if (findByUsername(username)) return { ok: false, error: '用户名已存在' };
    const days = Math.max(1, Math.floor(Number(input.days) || 0));
    if (!days) return { ok: false, error: '卡密天数无效' };
    const data = usersData();
    const id = String(data.nextId++);
    const now = Date.now();
    const pwd = makePassword(String(input.password));
    const user: any = {
        id,
        username,
        salt: pwd.salt,
        password: pwd.password,
        role: 'user',
        createdAt: now,
        expiresAt: now + days * 24 * 60 * 60 * 1000,
        enabled: true,
        lastLoginAt: 0,
        cardKeyId: input.cardKeyId ? String(input.cardKeyId) : '',
        note: String(input.note || ''),
    };
    data.users.push(user);
    saveUsers();
    return { ok: true, user: publicUser(user) };
}

function validateUser(usernameInput: any, passwordInput: any, ip: string = 'unknown'): { ok: boolean, error?: string, errorType?: string, message?: string, remainingMs?: number, user?: any } {
    const username = normalizeUsername(usernameInput);
    const password = String(passwordInput ?? '');
    const state = failedState.get(username.toLowerCase());
    const now = Date.now();
    if (state && state.lockedUntil > now) {
        return { ok: false, errorType: 'locked', message: '连续登录失败次数过多，账号已临时锁定', remainingMs: state.lockedUntil - now };
    }
    const user = findByUsername(username);
    if (!user || !verifyPassword(user, password)) {
        const next = state && state.lockedUntil > now ? state : { count: (state?.count || 0) + 1, lockedUntil: 0 };
        if (next.count >= MAX_FAILED) next.lockedUntil = now + FAILED_LOCK_MS;
        failedState.set(username.toLowerCase(), next);
        return { ok: false, errorType: 'invalid_credentials', message: '用户名或密码错误' };
    }
    failedState.delete(username.toLowerCase());
    if (user.enabled === false) {
        return { ok: false, errorType: 'disabled', message: '账号已被禁用，请联系管理员' };
    }
    if (Number(user.expiresAt) <= now) {
        return { ok: false, errorType: 'expired', message: '账号已到期，请使用新卡密续期' };
    }
    user.lastLoginAt = now;
    saveUsers();
    return { ok: true, user: publicUser(user) };
}

function extendUser(id: string, daysInput: number): { ok: boolean, error?: string, user?: any } {
    const user = findById(id);
    if (!user) return { ok: false, error: '用户不存在' };
    const days = Math.max(1, Math.floor(Number(daysInput) || 0));
    if (!days) return { ok: false, error: '续期天数无效' };
    const now = Date.now();
    const base = Math.max(Number(user.expiresAt) || 0, now);
    user.expiresAt = base + days * 24 * 60 * 60 * 1000;
    saveUsers();
    return { ok: true, user: publicUser(user) };
}

function setUserEnabled(id: string, enabled: boolean): { ok: boolean, error?: string, user?: any } {
    const user = findById(id);
    if (!user) return { ok: false, error: '用户不存在' };
    user.enabled = enabled === true;
    saveUsers();
    if (!user.enabled) revokeUserSessions(user.id);
    return { ok: true, user: publicUser(user) };
}

function resetUserPassword(id: string, newPassword: string): { ok: boolean, error?: string } {
    const user = findById(id);
    if (!user) return { ok: false, error: '用户不存在' };
    if (String(newPassword ?? '').length < MIN_PASSWORD_LEN) return { ok: false, error: `密码至少 ${MIN_PASSWORD_LEN} 位` };
    const pwd = makePassword(String(newPassword));
    user.salt = pwd.salt;
    user.password = pwd.password;
    saveUsers();
    revokeUserSessions(user.id);
    return { ok: true };
}

function changeUserPassword(id: string, oldPassword: string, newPassword: string): { ok: boolean, error?: string } {
    const user = findById(id);
    if (!user) return { ok: false, error: '用户不存在' };
    if (!verifyPassword(user, String(oldPassword ?? ''))) return { ok: false, error: '原密码不正确' };
    if (String(newPassword ?? '').length < MIN_PASSWORD_LEN) return { ok: false, error: `新密码至少 ${MIN_PASSWORD_LEN} 位` };
    const pwd = makePassword(String(newPassword));
    user.salt = pwd.salt;
    user.password = pwd.password;
    saveUsers();
    return { ok: true };
}

function deleteUser(id: string): { ok: boolean, error?: string } {
    const data = usersData();
    const idx = data.users.findIndex(u => String(u.id) === String(id));
    if (idx < 0) return { ok: false, error: '用户不存在' };
    data.users.splice(idx, 1);
    saveUsers();
    revokeUserSessions(id);
    return { ok: true };
}

function stats() {
    const now = Date.now();
    const users = usersData().users;
    return {
        total: users.length,
        active: users.filter(u => u.enabled !== false && Number(u.expiresAt) > now).length,
        expired: users.filter(u => Number(u.expiresAt) <= now).length,
        disabled: users.filter(u => u.enabled === false).length,
    };
}

// ---------------- sessions ----------------
interface SessionRecord {
    token: string;
    userId: string;
    username: string;
    role: 'admin' | 'user';
    ip?: string;
    createdAt: number;
    expiresAt: number;
}

function loadSessions(): { tokens: Record<string, SessionRecord> } {
    const raw = readJson(SESSIONS_FILE, { tokens: {} });
    const tokens = (raw && typeof raw.tokens === 'object' && raw.tokens) ? raw.tokens : {};
    return { tokens };
}
let sessionsCache: { tokens: Record<string, SessionRecord> } | null = null;
function sessionsData(): { tokens: Record<string, SessionRecord> } {
    if (!sessionsCache) sessionsCache = loadSessions();
    return sessionsCache;
}
function saveSessions(): void { atomicWrite(SESSIONS_FILE, sessionsData()); }

function pruneSessions(now: number = Date.now()): void {
    const tokens = sessionsData().tokens;
    let changed = false;
    for (const [token, s] of Object.entries(tokens)) {
        if (!s || Number(s.expiresAt || 0) <= now) { delete tokens[token]; changed = true; }
    }
    if (changed) saveSessions();
}

function createSession(input: { userId: string, username: string, role: 'admin' | 'user', ip?: string }): SessionRecord {
    const now = Date.now();
    pruneSessions(now);
    let expiresAt = now + SESSION_TTL_MS;
    if (input.role === 'user') {
        const user = findById(input.userId);
        if (user) expiresAt = Math.min(expiresAt, Number(user.expiresAt) || now);
    }
    const token = (input.role === 'user' ? 'u_' : 'a_') + crypto.randomBytes(24).toString('hex');
    const record: SessionRecord = {
        token,
        userId: String(input.userId),
        username: String(input.username),
        role: input.role,
        ip: input.ip ? String(input.ip) : '',
        createdAt: now,
        expiresAt,
    };
    sessionsData().tokens[token] = record;
    saveSessions();
    return record;
}

function getSession(token: string): SessionRecord | null {
    if (!token) return null;
    const s = sessionsData().tokens[token];
    if (!s) return null;
    const now = Date.now();
    if (Number(s.expiresAt || 0) <= now) {
        delete sessionsData().tokens[token];
        saveSessions();
        return null;
    }
    if (s.role === 'user') {
        const user = findById(s.userId);
        if (!user || user.enabled === false || Number(user.expiresAt) <= now) {
            delete sessionsData().tokens[token];
            saveSessions();
            return null;
        }
    }
    return s;
}

function revokeSession(token: string): void {
    const tokens = sessionsData().tokens;
    if (token && tokens[token]) {
        delete tokens[token];
        saveSessions();
    }
}

function revokeUserSessions(userId: string): void {
    const tokens = sessionsData().tokens;
    let changed = false;
    for (const [token, s] of Object.entries(tokens)) {
        if (s && s.role === 'user' && String(s.userId) === String(userId)) { delete tokens[token]; changed = true; }
    }
    if (changed) saveSessions();
}

function revokeRoleSessions(role: 'admin' | 'user'): void {
    const tokens = sessionsData().tokens;
    let changed = false;
    for (const [token, s] of Object.entries(tokens)) {
        if (s && s.role === role) { delete tokens[token]; changed = true; }
    }
    if (changed) saveSessions();
}

// ---------------- 用户自己的推送配置（下线/上线/登录失效/神秘商人等） ----------------
// 每个普通用户自己的推送渠道与开关存在 users.json 对应用户的 pushConfig 字段里；
// 管理员仍使用全局 store.json 的 offlineReminder。两者结构兼容，前端「离线提醒」卡片通用。
const { readPushChannels, singlePushChannel, isPushChannelConfigured } = require('../config/push-channels');
const DEFAULT_USER_PUSH_TYPES: Record<string, boolean> = {
    offline: true,
    mysteryArrival: true,
    mysteryPurchase: true,
    online: true,
    codeInvalid: true,
    ledger: true,
    expire: true,
};

function normalizeUserPushConfig(raw: any): any {
    const src = raw && typeof raw === 'object' ? raw : {};
    const channels = readPushChannels(src);
    const primary = channels.find((entry: any) => entry.enabled);
    const types: Record<string, boolean> = { ...DEFAULT_USER_PUSH_TYPES };
    if (src.notificationTypes && typeof src.notificationTypes === 'object') {
        for (const key of Object.keys(types)) {
            if (typeof src.notificationTypes[key] === 'boolean') types[key] = src.notificationTypes[key];
        }
    }
    let offlineDeleteSec = Number.parseInt(src.offlineDeleteSec, 10);
    if (!Number.isFinite(offlineDeleteSec) || offlineDeleteSec < 0) offlineDeleteSec = 0;
    const title = src.title !== undefined && src.title !== null ? (String(src.title).trim() || '账号下线提醒') : '账号下线提醒';
    const msg = src.msg !== undefined && src.msg !== null ? (String(src.msg).trim() || '账号下线') : '账号下线';
    return {
        // 用户自己的「QQ 机器人消息通知」总开关（上线/登录失效/流水/到期等事件的补充通知）
        notifyEnabled: src.notifyEnabled !== false,
        notificationTypes: types,
        channels,
        channel: primary?.channel || 'webhook',
        endpoint: primary?.endpoint || '',
        token: primary?.token || '',
        secret: primary?.secret || '',
        title,
        msg,
        offlineDeleteSec,
    };
}

function getUserPushConfig(userId: string): any | null {
    const user = findById(userId);
    if (!user) return null;
    return normalizeUserPushConfig(user.pushConfig);
}

function setUserPushConfig(userId: string, cfg: any): { ok: boolean, error?: string, config?: any } {
    const user = findById(userId);
    if (!user) return { ok: false, error: '用户不存在' };
    const current = normalizeUserPushConfig(user.pushConfig);
    const patch = cfg && typeof cfg === 'object' ? cfg : {};
    let channels: any[] = Array.isArray(patch.channels) ? patch.channels : current.channels;
    // 与全局 setOfflineReminder 相同的单渠道更新语义：表单只改 channel/endpoint/token/secret 时替换对应渠道
    if (!Array.isArray(patch.channels) && ['channel', 'endpoint', 'token', 'secret'].some(key => Object.hasOwn(patch, key))) {
        const selected = singlePushChannel(current, patch);
        const configured = isPushChannelConfigured(selected);
        const changed = selected.channel !== current.channel || selected.endpoint !== current.endpoint
            || selected.token !== current.token || selected.secret !== current.secret;
        channels = current.channels;
        if (changed) {
            channels = current.channels.filter((entry: any) => entry.channel !== selected.channel);
            if (selected.channel !== current.channel && configured) {
                channels = channels.map((entry: any) => entry.channel === current.channel ? { ...entry, enabled: false } : entry);
            }
            if (configured) channels.unshift(selected);
        }
    }
    const next = normalizeUserPushConfig({
        ...current,
        ...patch,
        channels,
        notificationTypes: { ...current.notificationTypes, ...(patch.notificationTypes && typeof patch.notificationTypes === 'object' ? patch.notificationTypes : {}) },
    });
    user.pushConfig = next;
    saveUsers();
    return { ok: true, config: next };
}

module.exports = {
    USERNAME_RE,
    MIN_PASSWORD_LEN,
    normalizeUserPushConfig,
    getUserPushConfig,
    setUserPushConfig,
    publicUser,
    getPublicUser,
    findById,
    findByUsername,
    listUsers,
    stats,
    createUser,
    validateUser,
    extendUser,
    setUserEnabled,
    resetUserPassword,
    changeUserPassword,
    deleteUser,
    createSession,
    getSession,
    revokeSession,
    revokeUserSessions,
    revokeRoleSessions,
};
