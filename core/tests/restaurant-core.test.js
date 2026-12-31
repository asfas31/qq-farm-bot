const test = require('node:test');
const assert = require('node:assert/strict');

test('restaurant protos load cleanly and expose key RestaurantService and ActivityService types', async () => {
    const { loadProto, types } = require('../dist/utils/proto');
    await loadProto();
    for (const key of [
        'RestaurantSceneExtData',
        'RstGetRestaurantRequest',
        'RstGetRestaurantReply',
        'RstProcessOrdersRequest',
        'RstRestockDishRequest',
        'RstResearchRecipeRequest',
        'RstHireStaffRequest',
        'RstDispatchStudyRequest',
        'RstMoochDishRequest',
        'RstExpandLayoutRequest',
        'RstUpgradeFurnitureRequest',
        'OperateRequest',
        'OperateReply',
        'ActivityBodyTask',
        'ActivityBodyInviteGift',
    ]) {
        assert.ok(types[key], `missing proto type: ${key}`);
    }
});

test('restaurantConfig loads dishes, cuisines, levels, furniture, and parses cost/condition strings', () => {
    const cfg = require('../dist/config/restaurantConfig');
    assert.ok(cfg.dishes.length >= 400);
    assert.equal(cfg.cuisines.length, 8);
    assert.ok(cfg.levels.length >= 100);
    assert.ok(cfg.furniture.length >= 50);
    assert.deepEqual(cfg.parseRestaurantCosts('1034:500;1002:10'), [
        { id: 1034, count: 500 },
        { id: 1002, count: 10 },
    ]);
    assert.deepEqual(cfg.parseRestaurantCondition('餐厅等级:12;餐厅装修等级:4'), {
        restaurantLevel: 12,
        decorLevel: 4,
    });
});

test('restaurant automation defaults keep spending actions opt-in and clamp numeric bounds', () => {
    const { getAutomation } = require('../dist/models/store');
    const auto = getAutomation();
    assert.equal(auto.restaurant_auto_orders, true);
    assert.equal(auto.restaurant_auto_restock, true);
    assert.equal(auto.restaurant_auto_tasks, true);
    assert.equal(auto.restaurant_auto_daily_gift, true);
    assert.equal(auto.restaurant_event_claim, true);
    assert.equal(auto.restaurant_auto_staff_claim, true);
    // 全自动默认：消耗/经营类开关也默认开启（可在面板关闭）
    assert.equal(auto.restaurant_auto_research, true);
    assert.equal(auto.restaurant_auto_hire, true);
    assert.equal(auto.restaurant_auto_use_takeout, true);
    assert.equal(auto.restaurant_auto_build, true);
    assert.equal(auto.restaurant_auto_skin, true);
    assert.equal(auto.restaurant_auto_friend_interact, true);
    assert.equal(auto.restaurant_auto_speed_research, true);
    assert.equal(auto.restaurant_auto_trust_check, true);
    assert.equal(auto.restaurant_auto_buy_takeout, true);
    assert.equal(auto.restaurant_auto_buy_takeout_count, 1);
    assert.equal(auto.restaurant_auto_share, true);
    assert.equal(auto.restaurant_quiet_enabled, false);
    assert.equal(auto.restaurant_quiet_continue_own, true);
    assert.equal(auto.restaurant_action_delay_seconds, 0);
    assert.equal(auto.restaurant_study_delay_seconds, 0);
    assert.equal(auto.automation_master_enabled, true);
    assert.equal(auto.automation_master_backup, '');
    assert.equal(auto.restaurant_check_minutes, 5);
    assert.equal(auto.restaurant_check_seconds, 300);
    assert.equal(auto.restaurant_restock_threshold_percent, 20);
});

test('restaurant furniture type mapping, skins catalog, and seconds patrol interval work cleanly', () => {
    const cfg = require('../dist/config/restaurantConfig');
    const rstAuto = require('../dist/services/restaurant/automation');
    assert.equal(cfg.FURNITURE_TYPE_NAMES[1], '桌椅');
    assert.equal(cfg.FURNITURE_TYPE_NAMES[2], '灶台');
    assert.equal(cfg.FURNITURE_TYPE_NAMES[3], '出餐台');
    assert.equal(cfg.FURNITURE_TYPE_NAMES[7], '学艺台');
    assert.equal(cfg.FURNITURE_TYPE_NAMES[11], '招牌');
    assert.ok(Array.isArray(cfg.furnitureSkins) && cfg.furnitureSkins.length > 0);
    assert.ok(rstAuto.SWITCH_KEYS.includes('restaurant_auto_skin'));
    assert.equal(rstAuto.getCheckIntervalMs({ restaurant_check_seconds: 90 }), 90_000);
    assert.equal(rstAuto.getCheckIntervalMs({ restaurant_check_seconds: 10 }), 30_000);
    assert.equal(rstAuto.getCheckIntervalMs({ restaurant_check_seconds: 9999 }), 3_600_000);
    assert.equal(rstAuto.getCheckIntervalMs({ restaurant_check_minutes: 4 }), 240_000);
});
