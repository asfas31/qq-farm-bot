export {};
const fs = require('node:fs');
const path = require('node:path');
const { ensureDataDir } = require('../config/runtime-paths');

/**
 * IP 归属地解析（省 / 市 / 区 / 运营商）。
 *
 * 直连公网的面板没有 nginx，拿到的就是真实来源 IP；
 * 登录审计里只有一串数字看不出「从哪来」，这里补上归属地。
 *
 * 策略：
 *  - 多个免费接口并发查询，按数据完整度合并（vore 有区县，pconline 更快，ip-api 兜底）
 *  - 结果落盘 core/data/ip-geo-cache.json，TTL 90 天，避免每次登录都打外部接口
 *  - 查询失败不影响登录与审计：peek() 返回 null，warm() 后台补
 */

const CACHE_FILENAME = 'ip-geo-cache.json';
const CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 3000;
// vore 带区县但偶发要 3s+；先问它，失败再并行兜底
const PROVIDER_TIMEOUT_MS = 4000;
const SAVE_DEBOUNCE_MS = 800;

type Provider = 'vore' | 'pconline' | 'ipapi' | 'local';

interface IpGeo {
    ip: string;
    country: string;
    province: string;
    city: string;
    district: string;
    isp: string;
    addr: string;
    source: Provider;
    updatedAt: number;
}

interface CacheFile {
    version: number;
    entries: Record<string, IpGeo>;
}

let cache: CacheFile | null = null;
let saveTimer: any = null;
const inflight = new Map<string, Promise<IpGeo | null>>();

const CN_PROVINCES = [
    '北京', '天津', '上海', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江',
    '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南',
    '广东', '海南', '四川', '贵州', '云南', '陕西', '甘肃', '青海', '台湾',
    '内蒙古', '广西', '西藏', '宁夏', '新疆', '香港', '澳门',
];

const MUNICIPALITIES = ['北京', '上海', '天津', '重庆'];

function cachePath(): string {
    return path.join(ensureDataDir(), CACHE_FILENAME);
}

function loadCache(): CacheFile {
    if (cache) return cache;
    try {
        const raw = JSON.parse(fs.readFileSync(cachePath(), 'utf8'));
        cache = {
            version: 1,
            entries: raw && typeof raw.entries === 'object' && raw.entries ? raw.entries : {},
        };
    } catch {
        cache = { version: 1, entries: {} };
    }
    return cache;
}

function persistSoon(): void {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
        saveTimer = null;
        try {
            const data = loadCache();
            const entries = Object.entries(data.entries)
                .filter(([, geo]: [string, any]) => geo && Number(geo.updatedAt) > 0)
                .sort((a, b) => Number((b[1] as any).updatedAt) - Number((a[1] as any).updatedAt))
                .slice(0, CACHE_MAX_ENTRIES);
            const payload: CacheFile = { version: 1, entries: Object.fromEntries(entries) };
            const target = cachePath();
            const tmp = `${target}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
            fs.renameSync(tmp, target);
        } catch {
            // 缓存写失败不能影响主流程
        }
    }, SAVE_DEBOUNCE_MS);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

function clip(value: any, max = 40): string {
    return String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

/** 判断是否内网 / 回环 / 保留地址，这类地址不打外部接口。 */
function isPrivateIp(ip: string): boolean {
    const text = String(ip || '').trim();
    if (!text) return true;
    if (text === '::1' || text === 'localhost') return true;
    if (/^127\./.test(text)) return true;
    if (/^10\./.test(text)) return true;
    if (/^192\.168\./.test(text)) return true;
    if (/^169\.254\./.test(text)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(text)) return true;
    if (/^0\.0\.0\.0$/.test(text) || text === '::') return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(text)) return true;
    if (/^fe[89ab][0-9a-f]:/i.test(text)) return true;
    return false;
}

function normalizeProvince(value: string): string {
    const text = clip(value);
    if (!text) return '';
    // 只对已知的中国省级名称补后缀；国外州名（弗吉尼亚州）原样保留
    const bare = text.replace(/(省|市|自治区|特别行政区)$/, '');
    if (MUNICIPALITIES.includes(bare)) return `${bare}市`;
    if (CN_PROVINCES.includes(bare)) return `${bare}省`;
    return text;
}

function normalizeCity(value: string): string {
    let text = clip(value);
    if (!text) return '';
    // ip-api 的中文城市偶尔带「中国」前缀（中国上海）
    text = text.replace(/^中国/, '');
    if (!/[\u4e00-\u9fa5]/.test(text)) return text;
    if (!/(市|州|盟|地区|区|县)$/.test(text)) return `${text}市`;
    return text;
}

function normalizeDistrict(value: string): string {
    const text = clip(value);
    if (!text) return '';
    if (!/[\u4e00-\u9fa5]/.test(text)) return text;
    if (/^(市辖区|县|其他)$/.test(text)) return '';
    if (!/(区|县|市|旗|盟)$/.test(text)) return `${text}区`;
    return text;
}

function normalizeIsp(value: string): string {
    const text = clip(value);
    if (!text) return '';
    const map: Record<string, string> = {
        '移动': '中国移动',
        '移通': '中国移动',
        '联通': '中国联通',
        '网通': '中国联通',
        '电信': '中国电信',
        '铁通': '中国铁通',
        '广电': '中国广电',
        '教育网': '中国教育网',
        '鹏博士': '鹏博士',
    };
    if (map[text]) return map[text];
    // pconline 的 addr 形如「广东省深圳市 中国电信」，直接取运营商全称
    if (/^中国/.test(text)) return text;
    if (text.includes('移动')) return '中国移动';
    if (text.includes('联通')) return '中国联通';
    if (text.includes('电信')) return '中国电信';
    if (text.includes('铁通')) return '中国铁通';
    return text;
}

function normalizeCountry(value: string): string {
    const text = clip(value, 30);
    if (!text) return '';
    if (/^(中国|中华人民共和国|中華人民共和國|China|CHN|CN)$/i.test(text)) return '中国';
    if (/^(美国|United States|USA|US)$/i.test(text)) return '美国';
    return text;
}

function inferCountry(province: string, city: string): string {
    const text = `${province}${city}`;
    if (!text) return '';
    if (CN_PROVINCES.some(name => text.startsWith(name) || text.includes(name))) return '中国';
    return '';
}

function mergeGeo(ip: string, parts: Partial<IpGeo>[]): IpGeo | null {
    // 不同接口对同一个 IP 可能给出互相矛盾的省市（例如 pconline 把云机房标成北京），
    // 因此先选一个「基准来源」，其余来源只补基准里缺的字段，且省份必须不冲突。
    const order: Provider[] = ['vore', 'pconline', 'ipapi'];
    const sorted = [...parts]
        .filter(Boolean)
        .sort((a, b) => order.indexOf(a.source as Provider) - order.indexOf(b.source as Provider));

    const base = sorted.find(part => part.province || part.city || part.country) || null;
    if (!base) return null;

    const baseProvince = normalizeProvince(base.province || '');
    const take = (part: Partial<IpGeo>): boolean => {
        if (!part.province) return true;
        const province = normalizeProvince(part.province);
        return !baseProvince || province === baseProvince
            || province.replace(/(省|市)$/, '') === baseProvince.replace(/(省|市)$/, '');
    };

    const out: IpGeo = {
        ip,
        country: normalizeCountry(base.country || ''),
        province: normalizeProvince(base.province || ''),
        city: normalizeCity(base.city || ''),
        district: normalizeDistrict(base.district || ''),
        isp: normalizeIsp(base.isp || ''),
        addr: clip(base.addr || '', 80),
        source: (base.source as Provider) || 'vore',
        updatedAt: Date.now(),
    };

    for (const part of sorted) {
        if (part === base) continue;
        const sameRegion = take(part);
        if (sameRegion) {
            if (!out.province && part.province) out.province = normalizeProvince(part.province);
            if (!out.city && part.city) out.city = normalizeCity(part.city);
            if (!out.district && part.district) out.district = normalizeDistrict(part.district);
            if (!out.addr && part.addr) out.addr = clip(part.addr, 80);
        }
        if (!out.isp && part.isp) out.isp = normalizeIsp(part.isp);
        if (!out.country && part.country) out.country = normalizeCountry(part.country);
    }

    out.country = out.country || inferCountry(out.province, out.city);
    if (!out.province && !out.city && !out.country) return null;
    if (!out.addr) {
        out.addr = [out.country === '中国' ? '' : out.country, out.province, out.city, out.district]
            .filter(Boolean)
            .join('');
    }
    return out;
}

async function fetchJson(url: string, decode: 'utf8' | 'gbk' = 'utf8'): Promise<any> {
    const res = await fetch(url, {
        // 这些免费接口会拒绝非浏览器 UA（vore 直接 403），伪装成普通 Chrome
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'application/json,text/plain,*/*',
            'Accept-Language': 'zh-CN,zh;q=0.9',
        },
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    const text = decode === 'gbk'
        ? new TextDecoder('gbk').decode(buffer)
        : new TextDecoder('utf-8').decode(buffer);
    return JSON.parse(text);
}

async function queryVore(ip: string): Promise<Partial<IpGeo> | null> {
    const data = await fetchJson(`https://api.vore.top/api/IPdata?ip=${encodeURIComponent(ip)}`);
    if (!data || Number(data.code) !== 200 || !data.ipdata) return null;
    const d = data.ipdata;
    const cnip = !data.ipinfo || data.ipinfo.cnip !== false;
    // 国内：info1/2/3 = 省/市/区；国外：info1 是国家，info2/3 = 州/市
    if (!cnip) {
        return {
            country: d.info1 || '',
            province: d.info2 || '',
            city: d.info3 || '',
            district: '',
            isp: d.isp || '',
            addr: data.adcode && data.adcode.o ? data.adcode.o : '',
            source: 'vore',
        };
    }
    return {
        province: d.info1 || '',
        city: d.info2 || '',
        district: d.info3 || '',
        isp: d.isp || '',
        addr: data.adcode && data.adcode.o ? data.adcode.o : '',
        source: 'vore',
    };
}

async function queryPconline(ip: string): Promise<Partial<IpGeo> | null> {
    const data = await fetchJson(
        `https://whois.pconline.com.cn/ipJson.jsp?ip=${encodeURIComponent(ip)}&json=true`,
        'gbk',
    );
    if (!data || data.err || (!data.pro && !data.city)) return null;
    const addr = clip(data.addr || '', 80);
    const ispMatch = addr.match(/\s([^\s]+)$/);
    return {
        province: data.pro || '',
        city: data.city || '',
        district: data.region || '',
        isp: ispMatch ? ispMatch[1] : '',
        addr,
        source: 'pconline',
    };
}

async function queryIpApi(ip: string): Promise<Partial<IpGeo> | null> {
    const data = await fetchJson(
        `http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,regionName,city,district,isp`,
    );
    if (!data || data.status !== 'success') return null;
    return {
        country: data.country || '',
        province: data.regionName || '',
        city: data.city || '',
        district: data.district || '',
        isp: data.isp || '',
        source: 'ipapi',
    };
}

function saveGeo(geo: IpGeo): void {
    const data = loadCache();
    data.entries[geo.ip] = geo;
    persistSoon();
}

/** 同步读缓存；过期视为未命中。 */
function peek(ip: string): IpGeo | null {
    const key = clip(ip, 64);
    if (!key) return null;
    if (isPrivateIp(key)) {
        return {
            ip: key,
            country: '内网',
            province: '',
            city: '',
            district: '',
            isp: '本机 / 内网',
            addr: '内网地址',
            source: 'local',
            updatedAt: 0,
        };
    }
    const entry = loadCache().entries[key];
    if (!entry) return null;
    if (Date.now() - Number(entry.updatedAt || 0) > CACHE_TTL_MS) return null;
    return entry;
}

async function lookup(ip: string): Promise<IpGeo | null> {
    const key = clip(ip, 64);
    if (!key) return null;
    const cached = peek(key);
    if (cached) return cached;
    const running = inflight.get(key);
    if (running) return running;

    const task = (async (): Promise<IpGeo | null> => {
        const debug = process.env.FARM_GEO_DEBUG === '1';
        const results: Partial<IpGeo>[] = [];

        // vore 数据最全（含区县），先单独问它；成功就不等另外两家，避免被慢接口拖到 4s
        try {
            const vore = await queryVore(key);
            if (vore) {
                const geo = mergeGeo(key, [vore]);
                if (geo) saveGeo(geo);
                return geo;
            }
        } catch (e: any) {
            if (debug) console.warn('[ip-geo] vore', key, e && e.message);
        }

        // 兜底：pconline 与 ip-api 并发，最多等 2.5s
        let timer: any;
        const timeout = new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 2500);
        });
        await Promise.race([
            Promise.allSettled([
                queryPconline(key).then(r => { if (r) results.push(r); })
                    .catch(e => { if (debug) console.warn('[ip-geo] pconline', key, e && e.message); }),
                queryIpApi(key).then(r => { if (r) results.push(r); })
                    .catch(e => { if (debug) console.warn('[ip-geo] ip-api', key, e && e.message); }),
            ]),
            timeout,
        ]);
        clearTimeout(timer);

        const geo = mergeGeo(key, results);
        if (geo) saveGeo(geo);
        return geo;
    })().finally(() => {
        inflight.delete(key);
    });

    inflight.set(key, task);
    return task;
}

/** 后台补解析，不阻塞调用方。 */
function warm(ip: string): void {
    const key = clip(ip, 64);
    if (!key || isPrivateIp(key) || peek(key)) return;
    void lookup(key).catch(() => null);
}

/** 展示用：广东省 深圳市 宝安区 · 中国移动 */
function formatGeo(geo: any): string {
    if (!geo) return '';
    const province = String(geo.province || '');
    let city = String(geo.city || '');
    // 直辖市的 province 与 city 都是「北京市」，去重
    if (city && province && (city === province
        || province.replace(/(省|市)$/, '') === city.replace(/(市|区)$/, ''))) {
        city = '';
    }
    const region = [province, city, geo.district].filter(Boolean).join(' ');
    const head = geo.country && geo.country !== '中国' ? `${geo.country} ${region}`.trim() : region;
    const isp = geo.isp ? ` · ${geo.isp}` : '';
    const text = `${head || geo.addr || ''}${isp}`.trim();
    return text || String(geo.addr || '');
}

module.exports = {
    lookup,
    peek,
    warm,
    formatGeo,
    isPrivateIp,
};
