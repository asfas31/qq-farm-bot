export {};
/**
 * 以薯换福「分享标识」按 gid 落盘。
 *
 * 2026-11-28 热更后，查价(cmd 92)和卖薯(cmd 93)都必须在 params.shop 里
 * 回传对方当天的 share_key；只带 gid 会拿到自己铺子的假行情或被限流。
 * 每个账号进程只写自己那份，别的进程只读，避免多进程覆盖同一 JSON。
 */

const fs = require('node:fs');
const path = require('node:path');
const { getDataDir } = require('../../config/runtime-paths');

interface ShareKeyRecord {
    gid: string;
    shareKey: string;
    dateKey: string;
    source: 'share' | 'manual';
    updatedAt: number;
}

const DIR = path.join(getDataDir(), 'yishu_share_keys');

function ensureDir(): void {
    if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
}

function fileFor(gid: string): string {
    return path.join(DIR, `${String(gid).replace(/[^0-9a-zA-Z_-]/g, '')}.json`);
}

function readRecord(gid: unknown): ShareKeyRecord | null {
    const id = String(gid || '').trim();
    if (!id) return null;
    try {
        const parsed = JSON.parse(fs.readFileSync(fileFor(id), 'utf8'));
        if (!parsed || typeof parsed !== 'object') return null;
        return {
            gid: String(parsed.gid || id),
            shareKey: String(parsed.shareKey || ''),
            dateKey: String(parsed.dateKey || ''),
            source: parsed.source === 'manual' ? 'manual' : 'share',
            updatedAt: Number(parsed.updatedAt) || 0,
        };
    } catch {
        return null;
    }
}

function writeRecord(record: ShareKeyRecord): ShareKeyRecord {
    ensureDir();
    const file = fileFor(record.gid);
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, file);
    return record;
}

/** 只返回当天落盘的标识；跨日一律当没有，避免拿昨天的 key 去撞网关。 */
function getShareKey(gid: unknown, dateKey: string): ShareKeyRecord | null {
    const record = readRecord(gid);
    if (!record || !record.shareKey || !dateKey || record.dateKey !== dateKey) return null;
    return record;
}

/** cmd 98 分享成功后写入；服务端下发的权威值不能被手填覆盖。 */
function saveShareKey(gid: unknown, shareKey: unknown, dateKey: string, source: 'share' | 'manual' = 'share'): ShareKeyRecord | null {
    const id = String(gid || '').trim();
    const key = extractShareKey(shareKey);
    if (!id || !key || !dateKey) return null;
    const old = readRecord(id);
    if (source === 'manual' && old && old.dateKey === dateKey && old.source === 'share') {
        throw Object.assign(new Error('服务端下发的分享标识不能用手填值覆盖'), { code: 'YSHF_SHARE_KEY_LOCKED' });
    }
    if (old && source === 'manual' && old.dateKey === dateKey && old.shareKey === key) {
        return old;
    }
    return writeRecord({ gid: id, shareKey: key, dateKey, source, updatedAt: Date.now() });
}

function removeShareKey(gid: unknown): boolean {
    const id = String(gid || '').trim();
    if (!id) return false;
    try {
        fs.unlinkSync(fileFor(id));
        return true;
    } catch (err: any) {
        return err?.code === 'ENOENT' ? false : false;
    }
}

/** 列出当天有标识的 gid，供比价候选池使用。 */
function listShareKeys(dateKey: string): ShareKeyRecord[] {
    ensureDir();
    const result: ShareKeyRecord[] = [];
    for (const name of fs.readdirSync(DIR)) {
        if (!name.endsWith('.json')) continue;
        const record = readRecord(name.slice(0, -5));
        if (record && record.shareKey && (!dateKey || record.dateKey === dateKey)) result.push(record);
    }
    return result;
}

/** 从粘贴的分享链接或原始 UUID 里提取 share_key。 */
function extractShareKey(input: unknown): string {
    const text = String(input ?? '').trim();
    if (!text) return '';
    let value = text;
    try {
        const url = new URL(text);
        const found = url.searchParams.get('share_key') || url.searchParams.get('key') || url.searchParams.get('shop_key');
        if (found) value = found;
    } catch {
        // 不是完整 URL 就按原文/内嵌 UUID 处理
    }
    const uuid = value.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
    return (uuid ? uuid[0] : value).trim().slice(0, 256);
}

module.exports = {
    getShareKey,
    saveShareKey,
    removeShareKey,
    listShareKeys,
    extractShareKey,
    readRecord,
};
