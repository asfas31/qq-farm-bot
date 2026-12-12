export {};
const fs = require('node:fs');
const path = require('node:path');
const { ensureDataDir } = require('../config/runtime-paths');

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

/**
 * 读取审计日志（新→旧）。支持按用户名/IP/结果/动作过滤，供后台展示。
 */
function listLoginAudits(options: any = {}): any[] {
    const limitRaw = Number(options.limit);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? Math.trunc(limitRaw) : DEFAULT_LIMIT, 1), MAX_LIMIT);
    const username = String(options.username || '').trim().toLowerCase();
    const ip = String(options.ip || '').trim();
    const result = String(options.result || '').trim();
    const action = String(options.action || '').trim();

    const all = [...readLines(getAuditFile()), ...readLines(`${getAuditFile()}.1`)];
    return all
        .filter((entry: any) => {
            if (username && !String(entry.username || '').toLowerCase().includes(username)) return false;
            if (ip && !String(entry.ip || '').includes(ip)) return false;
            if (result && String(entry.result || '') !== result) return false;
            if (action && String(entry.action || '') !== action) return false;
            return true;
        })
        .sort((a: any, b: any) => String(b.ts || '').localeCompare(String(a.ts || '')))
        .slice(0, limit);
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
};
