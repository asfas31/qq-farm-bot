const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

test('restaurant overview keeps the bot in restaurant scene while page is open', () => {
    const transport = read('src/services/restaurant/transport.ts');
    const service = read('src/services/restaurant/service.ts');
    assert.match(transport, /const VIEW_HOLD_MS = 75_000/);
    assert.match(transport, /async function holdSceneForViewing/);
    assert.match(transport, /restaurant\.view_release/);
    assert.match(transport, /module\.exports = \{[\s\S]*holdSceneForViewing/);
    assert.match(service, /if \(page === 'overview'\) await holdSceneForViewing/);
    assert.match(service, /data\.sceneHold = getViewHoldStatus\(\)/);
});

test('restaurant pages poll overview every 5s and show迎客 status', () => {
    const personal = read('../web/src/views/RestaurantPersonal.vue');
    const overview = read('../web/src/views/RestaurantOverview.vue');
    for (const src of [personal, overview]) {
        assert.match(src, /setInterval\(\(\) => \{ void pollOverview\(\) \}, 5000\)/);
        assert.match(src, /clearInterval\(overviewPollTimer\)/);
        assert.match(src, /document\.addEventListener\('visibilitychange', handleVisibilityChange\)/);
    }
    assert.match(personal, /overview\?\.sceneHold\?\.active/);
    assert.match(personal, /迎客中/);
    assert.match(personal, /离开约 75 秒后自动回农场/);
});

test('restaurant automation refreshes GetRestaurant after scene login instead of trusting stale snapshot', () => {
    const automation = read('src/services/restaurant/automation.ts');
    assert.match(automation, /场景登录快照可能滞后于实时在桌订单/);
    assert.match(automation, /const fresh = await execute\('getRestaurant'\)/);
});
