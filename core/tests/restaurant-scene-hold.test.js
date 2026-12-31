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

test('restaurant pages poll lightweight orders every 15s with backoff and show迎客 status', () => {
    const personal = read('../web/src/views/RestaurantPersonal.vue');
    const overview = read('../web/src/views/RestaurantOverview.vue');
    for (const src of [personal, overview]) {
        assert.match(src, /const ORDER_POLL_MS = 15000/);
        assert.match(src, /restaurantStore\.loadOrders\(id\)/);
        assert.match(src, /Math\.min\(60000, ORDER_POLL_MS \* \(2 \*\* pollFailures\)\)/);
        assert.match(src, /document\.addEventListener\('visibilitychange', handleVisibilityChange\)/);
        assert.match(src, /clearTimeout\(pollTimer\)/);
    }
    assert.match(personal, /overview\?\.sceneHold\?\.active/);
    assert.match(personal, /迎客中/);
    assert.match(personal, /每 15 秒轻量刷新在桌订单/);
    assert.doesNotMatch(personal, /restaurantStore\.loadPage\(id, 'overview', \{ silent: true \}\)\s*\n\s*await/);
});

test('restaurant order polling has a dedicated single-GetRestaurant endpoint', () => {
    const service = read('src/services/restaurant/service.ts');
    const workerApi = read('src/core/worker-api.ts');
    const routes = read('src/controllers/admin/restaurant-routes.ts');
    const store = read('../web/src/stores/restaurant.ts');
    assert.match(service, /async function getOrdersData\(\)/);
    assert.match(service, /const restaurant = await getRestaurantRaw\(\);/);
    assert.match(workerApi, /case 'getRestaurantOrders'/);
    assert.match(routes, /app\.get\('\/api\/restaurant\/orders'/);
    assert.match(store, /async function loadOrders\(/);
    assert.match(store, /api\.get\('\/api\/restaurant\/orders'/);
    assert.match(store, /open_orders: payload\.open_orders \|\| \[\]/);
});

test('restaurant automation refreshes GetRestaurant after scene login instead of trusting stale snapshot', () => {
    const automation = read('src/services/restaurant/automation.ts');
    assert.match(automation, /场景登录快照可能滞后于实时在桌订单/);
    assert.match(automation, /const fresh = await execute\('getRestaurant'\)/);
});
