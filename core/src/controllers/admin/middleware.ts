import type { NextFunction, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

const crypto = require('node:crypto');
const store = require('../../models/store');
const userStore = require('../../models/user-store');
const netIp = require('../../services/net-ip');
const securityPolicy = require('../../services/security-policy');
const loginAudit = require('../../services/login-audit');
const { normalizeAccountRef, resolveAccountId } = require('../../services/account-resolver');

interface AuthInfo {
    userId: string;
    username: string;
    role: 'admin' | 'user';
    expiresAt: number;
}

interface AuthenticatedRequest extends Request {
    adminToken?: string;
    auth?: AuthInfo;
}

function getClientIp(req: Request): string {
    // 取 TCP 层真实地址，作为是否采信转发头的依据。
    // 直连暴露在公网时 X-Forwarded-For / X-Real-IP / CF-Connecting-IP 全部可由客户端伪造，
    // 之前直接信任这些头会让审计日志里的 IP 变成任意值，也会让 IP 白名单形同虚设。
    const socketIp = netIp.normalizeIp(
        (req.socket && (req.socket as any).remoteAddress)
        || (req as any).connection?.remoteAddress
        || (req as any).socket?.address?.()?.address
        || '',
    );
    if (!socketIp) return 'unknown';
    if (!securityPolicy.isTrustedProxy(socketIp)) return socketIp;

    const cfIp = req.headers['cf-connecting-ip'];
    if (cfIp) return netIp.normalizeIp(String(cfIp).split(',')[0]);
    const realIp = req.headers['x-real-ip'];
    if (realIp) return netIp.normalizeIp(String(realIp).split(',')[0]);
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
        // 代理追加在最右侧，取最右侧一跳才是代理真实看到的来源
        const hops = String(forwarded).split(',').map(item => netIp.normalizeIp(item)).filter(Boolean);
        if (hops.length) return hops[hops.length - 1];
    }
    return socketIp;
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
        if (session) {
            // 管理员会话绑定登录 IP：token 被复制走也无法在另一条线路上继续用。
            // 移动网络换 IP 属于正常现象，命中后只要求重新登录，不锁定账号。
            if (session.role === 'admin' && securityPolicy.isAdminIpBindingEnabled()) {
                const currentIp = getClientIp(req);
                const boundIp = netIp.normalizeIp(session.ip || '');
                if (boundIp && currentIp !== 'unknown' && boundIp !== currentIp) {
                    loginAudit.recordLoginAudit({
                        username: session.username,
                        role: 'admin',
                        ip: currentIp,
                        action: 'session',
                        result: 'failure',
                        reason: `ip_changed bound=${boundIp}`,
                        userAgent: String(req.headers['user-agent'] || ''),
                    });
                    res.status(401).json({
                        ok: false,
                        error: '登录来源 IP 已变更，请重新登录',
                        errorType: 'ip_changed',
                    });
                    return;
                }
            }
            req.auth = {
                userId: session.userId,
                username: session.username,
                role: session.role,
                expiresAt: session.expiresAt,
            };
            req.adminToken = token;
            if (!ctx.tokens.has(token)) ctx.tokens.add(token);
            next();
            return;
        }
        // 兼容旧版内存 token（本进程内签发的管理员 token）
        if (ctx.tokens.has(token)) {
            req.auth = { userId: 'admin', username: 'admin', role: 'admin', expiresAt: 0 };
            req.adminToken = token;
            next();
            return;
        }
        res.status(401).json({ ok: false, error: 'Unauthorized' });
    };
}

/** 仅超级管理员可访问的路由守卫。 */
function createAdminRequired() {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
        if (!req.auth || req.auth.role !== 'admin') {
            res.status(403).json({ ok: false, error: '需要超级管理员权限', errorType: 'forbidden' });
            return;
        }
        next();
    };
}

function getAuth(req: Request): AuthInfo | null {
    return (req as AuthenticatedRequest).auth || null;
}

function isAdmin(req: Request): boolean {
    const auth = getAuth(req);
    return !!auth && auth.role === 'admin';
}

function ownsAccount(account: any, auth: AuthInfo | null): boolean {
    if (!account) return false;
    if (!auth) return false;
    if (auth.role === 'admin') return true;
    return String(account.ownerId || '') === auth.userId;
}

function scopedAccounts(ctx: AdminContext, req?: Request): any[] {
    const list = getAccountList(ctx);
    if (!req) return list;
    const auth = getAuth(req);
    if (!auth || auth.role === 'admin') return list;
    return list.filter(account => ownsAccount(account, auth));
}


function getAccountList(ctx: AdminContext): any[] {
    try {
        if (ctx.provider && typeof ctx.provider.getAccounts === 'function') {
            const data = ctx.provider.getAccounts();
            if (Array.isArray(data?.accounts)) return data.accounts;
        }
    } catch {
        // Fall back to persistent storage.
    }
    const data = store.getAccounts ? store.getAccounts() : { accounts: [] };
    return Array.isArray(data.accounts) ? data.accounts : [];
}

function getAccountIds(ctx: AdminContext, req?: Request): string[] {
    return scopedAccounts(ctx, req).map((account: any) => String(account.id || '')).filter(Boolean);
}

const isSoftRuntimeError = (err: any): boolean => {
    const message = String(typeof err === 'string' ? err : err?.message || '');
    return message === '账号未运行' || message === 'API Timeout';
};

function isGatewayProtocolError(err: any): boolean {
    const message = String(typeof err === 'string' ? err : err?.message || '').trim();
    return String(err?.name || '') === 'GatewayError'
        || typeof err?.errorMessage === 'string'
        || typeof err?.error_message === 'string'
        || /^(?:[\w-]+\.)+[\w-]+(?:\s+.*?)?\bcode=\d+(?:\s|$)/.test(message);
}

function getProtocolErrorMessage(err: any): string {
    const direct = String(err?.errorMessage || err?.error_message || '').trim();
    if (direct) return direct;

    const message = String(typeof err === 'string' ? err : err?.message || '').trim();
    if (!isGatewayProtocolError(err)) return '';
    return message.match(/\bcode=\d+\b\s*(.*)$/)?.[1]?.trim() || '';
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

function getAccId(ctx: AdminContext, req: Request): string {
    const id = resolveAccId(ctx, req.headers['x-account-id']);
    if (!id) return '';
    const auth = getAuth(req);
    if (!auth || auth.role === 'admin') return id;
    const account = getAccountList(ctx).find((item: any) => String(item.id) === id);
    return ownsAccount(account, auth) ? id : '';
}

/** 接口内显式传入账号引用时用它做归属校验（管理员放行）。 */
function canAccessAccount(ctx: AdminContext, req: Request, rawRef: any): boolean {
    const auth = getAuth(req);
    if (!auth) return false;
    if (auth.role === 'admin') return true;
    const ref = resolveAccId(ctx, rawRef);
    if (!ref) return false;
    const account = getAccountList(ctx).find((item: any) => String(item.id) === ref);
    return ownsAccount(account, auth);
}

function buildKnownFriendGidSettings(accountId: string): {
    knownFriendGids: any[];
    knownFriendGidSyncCooldownSec: number;
    friendsListCacheTtlSec: number;
} {
    return {
        knownFriendGids: store.getKnownFriendGids ? store.getKnownFriendGids(accountId) : [],
        knownFriendGidSyncCooldownSec: store.getKnownFriendGidSyncCooldownSec
            ? store.getKnownFriendGidSyncCooldownSec(accountId)
            : 600,
        friendsListCacheTtlSec: store.getFriendsListCacheTtlSec
            ? store.getFriendsListCacheTtlSec(accountId)
            : 60,
    };
}

module.exports = {
    getClientIp,
    issueToken,
    createAuthRequired,
    createAdminRequired,
    getAuth,
    isAdmin,
    ownsAccount,
    scopedAccounts,
    canAccessAccount,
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
