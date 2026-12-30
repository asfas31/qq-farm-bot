const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const utilUrl = pathToFileURL(path.resolve(__dirname, '../../web/src/utils/bulk-account-settings.mjs')).href;

test('bulk account settings copies all automation switches and keeps account-specific friend lists', async () => {
    const { saveBulkAccountSettings } = await import(utilUrl);
    const target = {
        plantingStrategy: 'max_exp',
        intervals: { farmMin: 20, farmMax: 25, friendMin: 99, friendMax: 100 },
        automation: {
            farm: false,
            friend: false,
            close_friend_auto_gids: ['222'],
            restaurant_auto_friend_interact: false,
            restaurant_auto_share: false,
            automation_master_enabled: true,
        },
    };
    const source = {
        plantingStrategy: 'max_profit',
        preferredSeedId: 123,
        intervals: { farmMin: 10, farmMax: 15, friendMin: 30, friendMax: 35 },
        automation: {
            farm: true,
            friend: true,
            task: true,
            ranch_enabled: true,
            mystery_shop_auto_buy: true,
            rare_shop_auto_refresh: true,
            restaurant_auto_orders: true,
            restaurant_auto_friend_interact: true,
            restaurant_auto_share: true,
            restaurant_quiet_enabled: true,
            restaurant_quiet_start: '02:00',
            automation_master_enabled: false,
            automation_master_backup: '{"farm":true}',
            close_friend_auto_gids: ['111'],
        },
    };
    let savedPayload = null;
    const api = {
        async get(_url, config) {
            assert.equal(config.headers['x-account-id'], '2');
            return { data: { ok: true, data: JSON.parse(JSON.stringify(target)) } };
        },
        async post(_url, payload, config) {
            assert.equal(config.headers['x-account-id'], '2');
            savedPayload = payload;
            const { automation, ...rest } = payload;
            Object.assign(target, rest);
            target.automation = { ...target.automation, ...automation };
            return { data: { saved: true, status: 'confirmed', data: JSON.parse(JSON.stringify(target)) } };
        },
    };
    const result = await saveBulkAccountSettings(api, '2', source);
    assert.equal(result.status, 'confirmed');
    assert.equal(savedPayload.automation.task, true);
    assert.equal(savedPayload.automation.restaurant_auto_orders, true);
    assert.equal(savedPayload.automation.restaurant_auto_friend_interact, true);
    assert.equal(savedPayload.automation.restaurant_auto_share, true);
    assert.equal(savedPayload.automation.restaurant_quiet_start, '02:00');
    assert.equal(savedPayload.automation.automation_master_enabled, false);
    assert.equal(savedPayload.automation.automation_master_backup, '{"farm":true}');
    assert.equal(savedPayload.automation.close_friend_auto_gids, undefined);
    assert.deepEqual(target.automation.close_friend_auto_gids, ['222']);
    assert.equal(target.automation.restaurant_auto_share, true);
    assert.equal(target.automation.friend, true);
    assert.equal(savedPayload.intervals.friendMin, 30);
    assert.equal(savedPayload.plantingStrategy, 'max_profit');
});

test('bulk account settings rejects when readback mismatch', async () => {
    const { saveBulkAccountSettings } = await import(utilUrl);
    const saved = { automation: { restaurant_auto_share: true } };
    const api = {
        async get() { return { data: { ok: true, data: JSON.parse(JSON.stringify(saved)) } }; },
        async post() { return { data: { saved: true, status: 'confirmed', data: JSON.parse(JSON.stringify(saved)) } }; },
    };
    await assert.rejects(
        () => saveBulkAccountSettings(api, '3', { automation: { restaurant_auto_share: false } }),
        /保存快照字段不一致/,
    );
});
