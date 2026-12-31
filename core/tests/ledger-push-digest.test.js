const test = require('node:test');
const assert = require('node:assert/strict');

const {
    LEDGER_BATCH_WINDOW_MS,
    emptyLedgerBatch,
    addLedgerEntry,
    buildLedgerDigestCard,
    isLedgerBatchDue,
    formatSigned,
} = require('../dist/services/ledger-push-summary');

test('ledger digest merges all accounts and same-reason entries into one compact card', () => {
    const batch = emptyLedgerBatch(1000);
    const a = { id: '1', name: '椒香小馆' };
    const b = { id: '2', name: '小号' };
    addLedgerEntry(batch, a, { currency: 'gold', delta: 100, summaryLabel: '收获' });
    addLedgerEntry(batch, a, { currency: 'gold', delta: 200, summaryLabel: '收获' });
    addLedgerEntry(batch, a, { currency: 'gold', delta: -200, summaryLabel: '自动购买种子' });
    addLedgerEntry(batch, a, { currency: 'coupon', delta: 30, summaryLabel: '领取奖励' });
    addLedgerEntry(batch, b, { currency: 'gold', delta: 50, summaryLabel: '收获' });
    addLedgerEntry(batch, b, { currency: 'gold', delta: 0, summaryLabel: '零变动应忽略' });

    const card = buildLedgerDigestCard(batch.accounts);
    assert.equal(card.title, '💰 流水汇总 · 2 个账号 · 5 笔');
    assert.match(card.content, /共 2 个账号 · 5 笔 · 净变动 \+180/);
    assert.match(card.content, /【椒香小馆】/);
    assert.match(card.content, /金币 3 笔，净 \+100：收获 ×2 \+300；自动购买种子 ×1 -200/);
    assert.match(card.content, /点券 1 笔，净 \+30：领取奖励 ×1 \+30/);
    assert.match(card.content, /【小号】/);
    assert.match(card.content, /金币 1 笔，净 \+50：收获 ×1 \+50/);
    assert.match(card.content, /每 5 分钟最多汇总一条/);
    assert.doesNotMatch(card.content, /零变动/);
});

test('ledger digest uses single-account title and caps displayed accounts', () => {
    const single = emptyLedgerBatch(1000);
    addLedgerEntry(single, { id: '1', name: '椒香小馆' }, { currency: 'diamond', delta: -5, summaryLabel: '购买外卖' });
    const singleCard = buildLedgerDigestCard(single.accounts);
    assert.equal(singleCard.title, '💰 流水汇总 · 椒香小馆 · 1 笔');
    assert.match(singleCard.content, /钻石 1 笔，净 -5：购买外卖 ×1 -5/);

    const many = emptyLedgerBatch(1000);
    for (let i = 1; i <= 10; i += 1) {
        addLedgerEntry(many, { id: String(i), name: `账号${i}` }, { currency: 'gold', delta: 10, summaryLabel: '收获' });
    }
    const manyCard = buildLedgerDigestCard(many.accounts);
    assert.equal(manyCard.title, '💰 流水汇总 · 10 个账号 · 10 笔');
    assert.match(manyCard.content, /另有 2 个账号共 2 笔，净 \+20/);
    assert.doesNotMatch(manyCard.content, /【账号10】/);
});

test('ledger batch waits a full 5-minute window and respects retry backoff', () => {
    const batch = emptyLedgerBatch(10_000);
    addLedgerEntry(batch, { id: '1', name: 'A' }, { currency: 'gold', delta: 1, summaryLabel: '收获' });
    assert.equal(LEDGER_BATCH_WINDOW_MS, 5 * 60 * 1000);
    assert.equal(isLedgerBatchDue(batch, 10_000 + LEDGER_BATCH_WINDOW_MS - 1), false);
    assert.equal(isLedgerBatchDue(batch, 10_000 + LEDGER_BATCH_WINDOW_MS), true);
    assert.equal(isLedgerBatchDue(batch, 10_000 + LEDGER_BATCH_WINDOW_MS, 10_000 + LEDGER_BATCH_WINDOW_MS + 1), false);
    assert.equal(isLedgerBatchDue(emptyLedgerBatch(10_000), 10_000 + LEDGER_BATCH_WINDOW_MS), false);
    assert.equal(formatSigned(0), '0');
    assert.equal(formatSigned(1234567), '+1,234,567');
});
