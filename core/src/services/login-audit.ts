export {};
const fs = require('node:fs');
const path = require('node:path');
const { ensureDataDir } = require('../config/runtime-paths');
const ipGeo = require('./ip-geo');

/**
 * 登录/操作审计日志。
 * 与 winston 的 combined.log 分开存放，避免被高频业务日志淹没；
 * 固定 JSONL，一行一条，滚动保留最近 2MB + 1 份归档。
 */
const AUDIT_FILENAME = 'login-audit.log';
const MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

type AuditRole = 'admin' | 'user' | 'unknown';
type AuditAction = 'login' | 'logout' | 'restart' | 'session' | 'policy';

interface LoginAuditInput {
    username?: string;
    role?: AuditRole;
    ip?: string;
    action?: AuditAction;
    result: 'success' | 'failure';
    reason?: string;
    userAgent?: string;
}

function getLogDir(): string {
    const dir = path.join(ensureDataDir(), 'logs');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function getAuditFile(): string {
    return path.join(getLogDir(), AUDIT_FILENAME);
}

function clip(value: any, max = 300): string {
    const text = String(value == null ? '' : value).replace(/[\r\n]+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max)}…` : text;
}

function rotateIfNeeded(file: string): void {
    try {
        if (!fs.existsSync(file)) return;
        if (fs.statSync(file).size < MAX_BYTES) return;
        fs.renameSync(file, `${file}.1`);
    } catch {
        // 审计日志失败不能影响主流程
    }
}

/**
 * 把 User-Agent 压成「浏览器 · 系统 · 设备」，原始 UA 仍保留在日志里。
 * 只做常见客户端识别，识别不出就回落到原文，不做精确指纹。
 */
function parseUserAgent(uaRaw: string): { browser: string; os: string; device: string; summary: string } {
    const ua = String(uaRaw || '');
    if (!ua) return { browser: '', os: '', device: '', summary: '' };

    let browser = '';
    if (/MicroMessenger\/([\d.]+)/.test(ua)) browser = '微信内置浏览器';
    else if (/QQBrowser\/([\d.]+)/.test(ua)) browser = `QQ 浏览器 ${RegExp.$1}`;
    else if (/Edg\/([\d.]+)/.test(ua)) browser = `Edge ${RegExp.$1.split('.')[0]}`;
    else if (/OPR\/([\d.]+)/.test(ua)) browser = `Opera ${RegExp.$1.split('.')[0]}`;
    else if (/Firefox\/([\d.]+)/.test(ua)) browser = `Firefox ${RegExp.$1.split('.')[0]}`;
    else if (/Chrome\/([\d.]+)/.test(ua)) browser = `Chrome ${RegExp.$1.split('.')[0]}`;
    else if (/Safari\/([\d.]+)/.test(ua) && /Version\/([\d.]+)/.test(ua)) browser = `Safari ${RegExp.$1.split('.')[0]}`;
    else if (/curl\/([\d.]+)/i.test(ua)) browser = `curl ${RegExp.$1}`;
    else if (/python-requests\/([\d.]+)/i.test(ua)) browser = `python-requests ${RegExp.$1}`;
    else if (/okhttp\/([\d.]+)/i.test(ua)) browser = `OkHttp ${RegExp.$1}`;

    let os = '';
    if (/Windows NT 10\.0/.test(ua)) os = 'Windows 10/11';
    else if (/Windows NT 6\.3/.test(ua)) os = 'Windows 8.1';
    else if (/Windows NT 6\.1/.test(ua)) os = 'Windows 7';
    else if (/Android ([\d.]+)/.test(ua)) os = `Android ${RegExp.$1}`;
    else if (/(?:iPhone|iPad|iPod).*OS ([\d_]+)/.test(ua)) os = `iOS ${RegExp.$1.replace(/_/g, '.')}`;
    else if (/Mac OS X ([\d_]+)/.test(ua)) os = `macOS ${RegExp.$1.replace(/_/g, '.')}`;
    else if (/Windows/.test(ua)) os = 'Windows';
    else if (/Linux/.test(ua)) os = 'Linux';

    let device = '';
    if (/iPhone/.test(ua)) device = 'iPhone';
    else if (/iPad/.test(ua)) device = 'iPad';
    else if (/Android/.test(ua)) device = /Mobile/.test(ua) ? '安卓手机' : '安卓平板';
    else if (/Windows|Macintosh|Linux/.test(ua)) device = '电脑';

    const summary = [browser, os, device].filter(Boolean).join(' · ');
    return { browser, os, device, summary };
}

/**
 * 记录一条登录/退出/重启审计。任何异常都吞掉，不影响认证与业务。
 */
function recordLoginAudit(input: LoginAuditInput): void {
    try {
        const file = getAuditFile();
        rotateIfNeeded(file);
        const entry = {
            ts: new Date().toISOString(),
            username: clip(input.username || 'unknown', 64),
            role: input.role || 'unknown',
            ip: clip(input.ip || 'unknown', 64),
            action: input.action || 'login',
            result: input.result,
            reason: clip(input.reason || '', 200),
            userAgent: clip(input.userAgent || '', 300),
        };
        fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8');
        // 归属地异步补全：写日志不等待外部接口，读日志时按 IP 合并
        if (entry.ip && entry.ip !== 'unknown') ipGeo.warm(entry.ip);
    } catch {
        // ignore
    }
}

function readLines(file: string): any[] {
    try {
        if (!fs.existsSync(file)) return [];
        return fs.readFileSync(file, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line: string) => {
                try { return JSON.parse(line); } catch { return null; }
            })
            .filter(Boolean);
    } catch {
        return [];
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 读取审计日志（新→旧）。支持按用户名/IP/结果/动作/归属地过滤，供后台展示。
 * 归属地按 IP 从缓存合并；缓存未命中的 IP 最多等 1.5s 现场解析，保证首屏就有省市。
 */
async function listLoginAudits(options: any = {}): Promise<any[]> {
    const limitRaw = Number(options.limit);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? Math.trunc(limitRaw) : DEFAULT_LIMIT, 1), MAX_LIMIT);
    const username = String(options.username || '').trim().toLowerCase();
    const ip = String(options.ip || '').trim();
    const result = String(options.result || '').trim();
    const action = String(options.action || '').trim();
    const region = String(options.region || '').trim().toLowerCase();

    const all = [...readLines(getAuditFile()), ...readLines(`${getAuditFile()}.1`)];
    const filtered = all
        .filter((entry: any) => {
            if (username && !String(entry.username || '').toLowerCase().includes(username)) return false;
            if (ip && !String(entry.ip || '').includes(ip)) return false;
            if (result && String(entry.result || '') !== result) return false;
            if (action && String(entry.action || '') !== action) return false;
            return true;
        })
        .sort((a: any, b: any) => String(b.ts || '').localeCompare(String(a.ts || '')));

    // 只解析当前要展示的这一段（最多 limit 条）里未命中的 IP，避免一次打几十个外部接口
    // 带归属地筛选时要在全量里找，只解析同样限制在 20 个 IP
    const scope = region ? filtered : filtered.slice(0, limit);
    const pending = Array.from(new Set(scope
        .map((entry: any) => String(entry.ip || '').trim())
        .filter((value: string) => value && value !== 'unknown' && !ipGeo.peek(value))))
        .slice(0, 20);
    if (pending.length) {
        await Promise.race([
            Promise.allSettled(pending.map((value: string) => ipGeo.lookup(value))),
            sleep(2500),
        ]);
    }

    const decorate = (entry: any) => {
        const geo = ipGeo.peek(String(entry.ip || '').trim());
        const device = parseUserAgent(entry.userAgent);
        return {
            ...entry,
            geo,
            geoText: ipGeo.formatGeo(geo),
            device: device.summary,
        };
    };

    const rows = filtered.map(decorate);
    return (region
        ? rows.filter((row: any) => String(row.geoText || '').toLowerCase().includes(region))
        : rows).slice(0, limit);
}

/**
 * 该 IP 是否已经成功登录过管理员面板（用于「新 IP 登录」告警）。
 * 只看最近两个审计文件；首次部署（日志为空）时返回 false。
 */
function hasSeenAdminLoginIp(ip: string): boolean {
    const target = String(ip || '').trim();
    if (!target) return false;
    const all = [...readLines(getAuditFile()), ...readLines(`${getAuditFile()}.1`)];
    return all.some((entry: any) => entry
        && entry.role === 'admin'
        && entry.action === 'login'
        && entry.result === 'success'
        && String(entry.ip || '').trim() === target);
}

module.exports = {
    recordLoginAudit,
    listLoginAudits,
    hasSeenAdminLoginIp,
    parseUserAgent,
};
