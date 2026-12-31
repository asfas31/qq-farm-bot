export {};

/**
 * 货币流水推送的汇总与批量窗口工具。
 *
 * 目的：同一个接收人的多个账号、多笔流水不再每 30 秒各自刷屏，而是先在内存/状态文件里
 * 按「账号 → 币种 → 原因」累计，满足时间窗口后合并成一张汇总卡片，每 5 分钟最多一条。
 */

const LEDGER_BATCH_WINDOW_MS = 5 * 60 * 1000;
/** 发送失败后的退避时间，避免通道异常时每 30 秒重复尝试并刷日志 */
const LEDGER_RETRY_MS = 5 * 60 * 1000;
const LEDGER_DIGEST_ACCOUNT_LIMIT = 8;
const LEDGER_DIGEST_REASON_LIMIT = 4;

const CURRENCY_NAMES: Record<string, string> = { gold: '金币', coupon: '点券', diamond: '钻石', goldBean: '金豆' };

interface LedgerSummaryReason {
    label: string;
    count: number;
    net: number;
}

interface LedgerSummaryCurrency {
    count: number;
    net: number;
    reasons: Record<string, LedgerSummaryReason>;
}

interface LedgerPendingAccount {
    name: string;
    count: number;
    net: number;
    currencies: Record<string, LedgerSummaryCurrency>;
}

interface LedgerPendingBatch {
    firstAt: number;
    accounts: Record<string, LedgerPendingAccount>;
}

function emptyLedgerBatch(firstAt: number = Date.now()): LedgerPendingBatch {
    return { firstAt: Number(firstAt) || Date.now(), accounts: {} };
}

function addLedgerEntry(batch: LedgerPendingBatch, account: { id: string, name: string }, entry: any): void {
    const delta = Number(entry?.delta) || 0;
    if (!batch || !account || !account.id || !delta) return;
    if (!Number.isFinite(Number(batch.firstAt)) || Number(batch.firstAt) <= 0) batch.firstAt = Date.now();
    if (!batch.accounts || typeof batch.accounts !== 'object') batch.accounts = {};
    if (!batch.accounts[account.id]) {
        batch.accounts[account.id] = { name: account.name || account.id, count: 0, net: 0, currencies: {} };
    }
    const acc = batch.accounts[account.id];
    acc.name = account.name || acc.name || account.id;
    acc.count += 1;
    acc.net += delta;

    const currency = String(entry?.currency || 'gold');
    const label = String(entry?.summaryLabel || entry?.reason || '变动').trim().slice(0, 40) || '变动';
    if (!acc.currencies[currency]) {
        // 用 label 作为 key 合并同原因条目；Object.create(null) 避免 __proto__ 之类的键误伤原型
        acc.currencies[currency] = { count: 0, net: 0, reasons: Object.create(null) };
    }
    const cur = acc.currencies[currency];
    cur.count += 1;
    cur.net += delta;
    if (!cur.reasons[label]) cur.reasons[label] = { label, count: 0, net: 0 };
    cur.reasons[label].count += 1;
    cur.reasons[label].net += delta;
}

function formatUnsignedInt(value: number): string {
    const s = String(Math.abs(Math.round(Number(value) || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatSigned(value: number): string {
    const n = Math.round(Number(value) || 0);
    if (n === 0) return '0';
    return `${n > 0 ? '+' : '-'}${formatUnsignedInt(n)}`;
}

function sortedReasons(cur: LedgerSummaryCurrency): LedgerSummaryReason[] {
    return Object.keys(cur.reasons || {})
        .map(key => cur.reasons[key])
        .sort((a, b) => (b.count - a.count) || (Math.abs(b.net) - Math.abs(a.net)) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

/** 生成单条汇总卡片：一个接收人的所有账号合并在一张卡片里。 */
function buildLedgerDigestCard(accounts: Record<string, LedgerPendingAccount>): { title: string, content: string } {
    const list = Object.keys(accounts || {})
        .map(key => accounts[key])
        .filter(acc => acc && acc.count > 0 && acc.currencies && Object.keys(acc.currencies).length > 0);
    if (!list.length) return { title: '💰 流水汇总 · 暂无变动', content: '本时段没有新的收支流水。' };

    const totalCount = list.reduce((sum, acc) => sum + acc.count, 0);
    const totalNet = list.reduce((sum, acc) => sum + acc.net, 0);
    const title = list.length === 1
        ? `💰 流水汇总 · ${list[0].name || '账号'} · ${totalCount} 笔`
        : `💰 流水汇总 · ${list.length} 个账号 · ${totalCount} 笔`;

    const lines: string[] = [];
    lines.push(`共 ${list.length} 个账号 · ${totalCount} 笔 · 净变动 ${formatSigned(totalNet)}`);

    const shownAccounts = list.slice(0, LEDGER_DIGEST_ACCOUNT_LIMIT);
    const restAccounts = list.slice(LEDGER_DIGEST_ACCOUNT_LIMIT);
    for (const acc of shownAccounts) {
        lines.push(`【${acc.name || '账号'}】`);
        for (const currency of Object.keys(acc.currencies)) {
            const cur = acc.currencies[currency];
            const reasons = sortedReasons(cur);
            const shownReasons = reasons.slice(0, LEDGER_DIGEST_REASON_LIMIT)
                .map(r => `${r.label} ×${r.count} ${formatSigned(r.net)}`);
            if (reasons.length > LEDGER_DIGEST_REASON_LIMIT) shownReasons.push(`等共 ${reasons.length} 类`);
            lines.push(`${CURRENCY_NAMES[currency] || currency} ${cur.count} 笔，净 ${formatSigned(cur.net)}：${shownReasons.join('；')}`);
        }
    }
    if (restAccounts.length) {
        const restCount = restAccounts.reduce((sum, acc) => sum + acc.count, 0);
        const restNet = restAccounts.reduce((sum, acc) => sum + acc.net, 0);
        lines.push(`另有 ${restAccounts.length} 个账号共 ${restCount} 笔，净 ${formatSigned(restNet)}（见面板流水页）`);
    }
    lines.push('每 5 分钟最多汇总一条，逐笔明细见面板「流水」页');
    return { title, content: lines.join('\n') };
}

function isLedgerBatchDue(batch: any, now: number, retryAt: number = 0): boolean {
    if (!batch || !batch.accounts || typeof batch.accounts !== 'object') return false;
    if (!Object.keys(batch.accounts).length) return false;
    const firstAt = Number(batch.firstAt) || 0;
    if (firstAt <= 0) return false;
    return now - firstAt >= LEDGER_BATCH_WINDOW_MS && now >= (Number(retryAt) || 0);
}

module.exports = {
    LEDGER_BATCH_WINDOW_MS,
    LEDGER_RETRY_MS,
    CURRENCY_NAMES,
    emptyLedgerBatch,
    addLedgerEntry,
    buildLedgerDigestCard,
    isLedgerBatchDue,
    formatSigned,
};
