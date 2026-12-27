import type { NextFunction, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

const crypto = require('node:crypto');
const store = require('../../models/store');
const userStore = require('../../models/user-store');
const { normalizeAccountRef, resolveAccountId } = require('../../services/account-resolver');

interface AuthInfo {
    userId: string;
    username: string;
    role: 'admin' | 'user';
}

interface AuthenticatedRequest extends Request {
    adminToken?: string;
    auth?: AuthInfo;
}

function getClientIp(req: Request): string {
    // 以 TCP 连接的真实对端为准；只有对端是本机反代（loopback）时才信任代理头，
    // 否则直连的公网请求可以伪造 X-Forwarded-For / X-Real-IP / CF-Connecting-IP，
    // 从而绕过每 IP 限领、IP 封禁与登录失败按 IP 统计。
    let address = String(req.socket?.remoteAddress || (req as any).connection?.remoteAddress || req.ip || 'unknown').replace(/^::ffff:/, '');
    if (address === '::1') address = '127.0.0.1';
    const fromLocalProxy = address === '127.0.0.1';
    if (!fromLocalProxy) return address;
    const cfIp = req.headers['cf-connecting-ip'];
    if (cfIp) return String(cfIp).trim();
    const realIp = req.headers['x-real-ip'];
    if (realIp) return String(realIp).trim();
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
        const first = String(forwarded).split(',').map(item => item.trim()).find(Boolean);
        if (first) return first;
    }
    return address;
}

const issueToken = (): string => crypto.randomBytes(24).toString('hex');

function createAuthRequired(ctx: AdminContext) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
        const token = String(req.headers['x-admin-token'] || '');
        if (!token) {
            res.status(401).json({ ok: false, error: 'Unauthorized' });
            return;
        }
        const session = userStore.getSession(token);
        if (!session) {
            try { ctx.tokens.delete(token); } catch {}
            res.status(401).json({ ok: false, error: 'Unauthorized' });
            return;
        }
        // 管理员会话同时受 ctx.tokens（持久化 32 条上限）约束；普通用户会话以 sessions.json 为准，
        // 不进 ctx.tokens，避免大量用户登录把管理员和其他用户挤下线。
        if (session.role === 'admin' && !ctx.tokens.has(token)) {
            res.status(401).json({ ok: false, error: 'Unauthorized' });
            return;
        }
        req.adminToken = token;
        req.auth = {
            userId: String(session.userId),
            username: String(session.username),
            role: session.role === 'admin' ? 'admin' : 'user',
        };
        next();
    };
}

function getAuth(req: any): AuthInfo | null {
    return req && req.auth ? req.auth : null;
}

function createAdminRequired(ctx: AdminContext) {
    const authRequired = createAuthRequired(ctx);
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
        authRequired(req, res, () => {
            if (!req.auth || req.auth.role !== 'admin') {
                res.status(403).json({ ok: false, error: '需要管理员权限' });
                return;
            }
            next();
        });
    };
}

function getAccountList(ctx: AdminContext, req?: any): any[] {
    let list: any[] | null = null;
    try {
        if (ctx.provider && typeof ctx.provider.getAccounts === 'function') {
            const data = ctx.provider.getAccounts();
            if (Array.isArray(data?.accounts)) list = data.accounts;
        }
    } catch {
        list = null;
    }
    if (!list) {
        const data = store.getAccounts ? store.getAccounts() : { accounts: [] };
        list = Array.isArray(data.accounts) ? data.accounts : [];
    }
    const auth = req ? getAuth(req) : null;
    if (auth && auth.role !== 'admin') {
        return list.filter((a: any) => String((a && a.ownerId) || 'admin') === String(auth.userId));
    }
    return list;
}

function ownAccountOf(ctx: AdminContext, auth: AuthInfo | null, account: any): boolean {
    if (!auth) return false;
    if (auth.role === 'admin') return true;
    return String((account && account.ownerId) || 'admin') === String(auth.userId);
}

function canAccessAccount(ctx: AdminContext, auth: AuthInfo | null, accountId: any): boolean {
    if (!auth) return false;
    if (auth.role === 'admin') return true;
    const id = String(accountId || '');
    if (!id) return false;
    return getAccountList(ctx).some((a: any) => String(a && a.id) === id && ownAccountOf(ctx, auth, a));
}

function getAccountIds(ctx: AdminContext, req?: any): string[] {
    return getAccountList(ctx, req).map((account: any) => String(account.id || '')).filter(Boolean);
}

// 启动/停号过程中 Worker 尚未就绪、连接正在切换都属于预期状态，不能按内部错误返回 500；
// 否则前端会在扫码登录后的启动窗口里误报“服务器错误 500”，并把正常启动显示成失败。
const SOFT_RUNTIME_ERRORS = [
    '账号未运行',
    '账号未连接',
    '账号已离线',
    '账号连接已断开',
    '连接未打开',
    '账号尚未登录',
];

const isSoftRuntimeError = (err: any): boolean => {
    const message = String(typeof err === 'string' ? err : err?.message || '').trim();
    if (message === 'API Timeout' || message === 'Request Timeout') return true;
    return SOFT_RUNTIME_ERRORS.some(prefix => message === prefix
        || message.startsWith(`${prefix}:`)
        || message.startsWith(`${prefix} `));
};

function isGatewayProtocolError(err: any): boolean {
    const message = String(typeof err === 'string' ? err : err?.message || '').trim();
    // 服务名前缀与错误码拆成两次独立判断：原先 [\w-]+ 与 .*? 字符集重叠，会触发多项式回溯。
    const protocolCode = /^(?:[\w-]+\.)+[\w-]+/.test(message) && /\bcode=\d+(?:\s|$)/.test(message);
    return String(err?.name || '') === 'GatewayError'
        || typeof err?.errorMessage === 'string'
        || typeof err?.error_message === 'string'
        || protocolCode;
}

function getProtocolErrorMessage(err: any): string {
    const direct = String(err?.errorMessage || err?.error_message || '').trim();
    if (direct) return direct;

    const message = String(typeof err === 'string' ? err : err?.message || '').trim();
    if (!isGatewayProtocolError(err)) return '';
    // (.*) 本就覆盖空白，后面紧接 .trim()，去掉前置 \s* 以消除相邻量词的重叠回溯。
    return message.match(/\bcode=\d+\b(.*)$/)?.[1]?.trim() || '';
}

function handleApiError(res: Response, err: any): void {
    const protocolMessage = getProtocolErrorMessage(err);
    const payload: any = {
        ok: false,
        error: protocolMessage || (typeof err === 'string' ? err : err?.message) || 'Unknown error',
    };
    if (protocolMessage) payload.errorMessage = protocolMessage;
    const errorCode = Number(err?.code);
    if (Number.isFinite(errorCode) && errorCode !== 0) payload.errorCode = errorCode;
    if (isSoftRuntimeError(err) || isGatewayProtocolError(err)) {
        res.json(payload);
        return;
    }
    res.status(500).json(payload);
}

function resolveAccId(ctx: AdminContext, rawRef: any): string {
    const input = normalizeAccountRef(rawRef);
    if (!input) return '';
    if (ctx.provider && typeof ctx.provider.resolveAccountId === 'function') {
        const resolvedByProvider = normalizeAccountRef(ctx.provider.resolveAccountId(input));
        if (resolvedByProvider) return resolvedByProvider;
    }
    return resolveAccountId(getAccountList(ctx), input) || input;
}

function resolveAccIdForReq(ctx: AdminContext, req: any, rawRef: any): string {
    const resolved = resolveAccId(ctx, rawRef);
    if (!resolved) return '';
    const auth = getAuth(req);
    if (auth && auth.role !== 'admin' && !canAccessAccount(ctx, auth, resolved)) return '';
    return resolved;
}

function getAccId(ctx: AdminContext, req: Request): string {
    return resolveAccIdForReq(ctx, req, req.headers['x-account-id']);
}

function buildKnownFriendGidSettings(accountId: string): {
    knownFriendGids: any[];
    knownFriendGidSyncCooldownSec: number;
    friendsListCacheTtlSec: number;
} {
    return {
        knownFriendGids: store.getKnownFriendGids(accountId),
        knownFriendGidSyncCooldownSec: store.getKnownFriendGidSyncCooldownSec(accountId),
        friendsListCacheTtlSec: store.getFriendsListCacheTtlSec(accountId),
    };
}

module.exports = {
    getClientIp,
    issueToken,
    createAuthRequired,
    createAdminRequired,
    getAuth,
    canAccessAccount,
    resolveAccIdForReq,
    getAccountList,
    getAccountIds,
    isSoftRuntimeError,
    isGatewayProtocolError,
    getProtocolErrorMessage,
    handleApiError,
    resolveAccId,
    getAccId,
    buildKnownFriendGidSettings,
};
