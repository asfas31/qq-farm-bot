'use strict';

/**
 * 活动插件路由依赖的公共 helper（插件位于 core/plugins/<slug>/ 时按
 * ../../src/controllers/admin-activity-route-helpers 引入）。纯 CommonJS，
 * 不依赖编译产物，源码/编译两种运行方式都能直接 require。
 */

function sendError(res, status, error) {
    try { res.status(status).json({ ok: false, error }); } catch {}
}

/** 从请求里取已鉴权且当前登录者有权限访问的账号 ID；拿不到时直接回写错误响应并返回 ''。 */
function getAuthorizedAccountId(req, res, options = {}) {
    let accountId = '';
    try {
        accountId = typeof options.getAccountIdFromRequest === 'function'
            ? String(options.getAccountIdFromRequest(req) || '')
            : '';
    } catch (error) {
        sendError(res, 500, String((error && error.message) || error));
        return '';
    }
    if (!accountId) {
        sendError(res, 400, '缺少账号标识或无权访问该账号');
        return '';
    }
    try {
        if (typeof options.canAccessAccount === 'function' && !options.canAccessAccount(accountId, req)) {
            sendError(res, 403, '无权访问该账号');
            return '';
        }
    } catch {}
    return accountId;
}

function isStatusConnected(status) {
    if (!status) return false;
    if (typeof status === 'boolean') return status;
    if (typeof status !== 'object') return false;
    const conn = status.connection;
    if (conn && typeof conn === 'object') {
        if (typeof conn.connected === 'boolean') return conn.connected;
        if (typeof conn.isConnected === 'boolean') return conn.isConnected;
        if (typeof conn.status === 'string') return ['connected', 'online', 'ready'].includes(conn.status);
    }
    if (typeof status.connected === 'boolean') return status.connected;
    if (typeof status.isConnected === 'boolean') return status.isConnected;
    if (typeof status.running === 'boolean') return status.running;
    if (typeof status.isRunning === 'boolean') return status.isRunning;
    if (typeof status.online === 'boolean') return status.online;
    if (status.status && typeof status.status === 'object') return isStatusConnected(status.status);
    return false;
}

/** 账号未连接时回写 503，返回 false；调用方据此直接 return。 */
function requireConnectedAccount(res, provider, accountId, message) {
    let status = null;
    try {
        status = provider && typeof provider.getStatus === 'function' ? provider.getStatus(accountId) : null;
    } catch {}
    if (!isStatusConnected(status)) {
        sendError(res, 503, message || '账号未运行');
        return false;
    }
    return true;
}

/** 把插件 provider/worker 抛出的错误翻译成统一 JSON（软运行时错误返回 200 ok:false）。 */
function sendProviderError(res, error) {
    const message = String((error && (error.message || error.errorMessage || error.error_message)) || error || 'Unknown error');
    const soft = ['账号未运行', '账号未连接', '账号已离线', '账号连接已断开', '连接未打开', '账号尚未登录', 'API Timeout', 'Request Timeout']
        .some(prefix => message === prefix || message.startsWith(prefix));
    const payload = { ok: false, error: message };
    const code = Number(error && error.code);
    if (Number.isFinite(code) && code !== 0) payload.errorCode = code;
    res.status(soft ? 200 : 500).json(payload);
}

module.exports = { getAuthorizedAccountId, requireConnectedAccount, sendProviderError };
