export {};
/**
 * IP 解析与匹配工具。
 * 只依赖 node:net，避免为了一次网段判断引入第三方包。
 */

const net = require('node:net');

/** 去掉 IPv4-mapped 前缀（::ffff:1.2.3.4）与首尾空白。 */
function normalizeIp(input: any): string {
    let ip = String(input == null ? '' : input).trim();
    if (!ip) return '';
    if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
    if (ip.toLowerCase().startsWith('::ffff:')) ip = ip.slice(7);
    const zone = ip.indexOf('%');
    if (zone >= 0) ip = ip.slice(0, zone);
    return ip;
}

function isIpv4(ip: string): boolean {
    return net.isIPv4(ip);
}

/** 点分十进制转 32 位无符号整数；非法返回 null。 */
function ipv4ToInt(ip: string): number | null {
    if (!net.isIPv4(ip)) return null;
    const parts = ip.split('.').map(Number);
    return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/**
 * 单条规则匹配。支持三种写法：
 *   1.2.3.4          精确匹配
 *   1.2.3.0/24       IPv4 CIDR
 *   223.73.*.*       通配符（* 代表一段 0-255）
 * 规则非法时返回 false，配置阶段会先校验再落盘。
 */
function matchIpRule(ip: string, rule: string): boolean {
    const target = normalizeIp(ip);
    const raw = normalizeIp(String(rule || '').trim());
    if (!target || !raw) return false;

    if (raw.includes('/')) {
        const [base, bitsText] = raw.split('/');
        const bits = Number(bitsText);
        if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
        const baseInt = ipv4ToInt(normalizeIp(base));
        const ipInt = ipv4ToInt(target);
        if (baseInt === null || ipInt === null) return false;
        if (bits === 0) return true;
        const mask = (0xffffffff << (32 - bits)) >>> 0;
        return (baseInt & mask) === (ipInt & mask);
    }

    if (raw.includes('*')) {
        const ruleParts = raw.split('.');
        const ipParts = target.split('.');
        if (ruleParts.length !== 4 || ipParts.length !== 4) return false;
        return ruleParts.every((part: string, i: number) => part === '*' || part === ipParts[i]);
    }

    // IPv6 与 IPv4 都支持精确匹配，统一大小写后比较
    return raw.toLowerCase() === target.toLowerCase();
}

function matchAnyRule(ip: string, rules: string[]): boolean {
    if (!Array.isArray(rules) || rules.length === 0) return false;
    return rules.some((rule: string) => matchIpRule(ip, rule));
}

/** 校验一条规则是否可以安全保存。 */
function isValidRule(rule: string): boolean {
    const raw = String(rule || '').trim();
    if (!raw || raw.length > 64) return false;
    if (raw.includes('/')) {
        const [base, bitsText] = raw.split('/');
        const bits = Number(bitsText);
        return net.isIPv4(normalizeIp(base)) && Number.isInteger(bits) && bits >= 0 && bits <= 32;
    }
    if (raw.includes('*')) {
        const parts = raw.split('.');
        return parts.length === 4 && parts.every(p => p === '*' || (/^\d{1,3}$/.test(p) && Number(p) <= 255));
    }
    return net.isIP(normalizeIp(raw)) !== 0;
}

function isLoopback(ip: string): boolean {
    const target = normalizeIp(ip);
    return target === '::1' || target === '127.0.0.1' || target.startsWith('127.');
}

module.exports = {
    normalizeIp,
    isIpv4,
    ipv4ToInt,
    matchIpRule,
    matchAnyRule,
    isValidRule,
    isLoopback,
};
