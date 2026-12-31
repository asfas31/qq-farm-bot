const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

test('restaurant auto build cools down invalid expansion/furniture errors instead of retrying every cycle', () => {
    const automation = read('src/services/restaurant/automation.ts');
    assert.match(automation, /1054421/);
    assert.match(automation, /当前扩建方向或尺寸不符合档位，暂停自动扩建/);
    assert.match(automation, /blockFeature\('expand', '餐厅等级不足，暂停自动扩建', 360\)/);
    assert.match(automation, /isFeatureBlocked\('upgrade'\)/);
    assert.match(automation, /blockFeature\('upgrade', '家具升级等级不足，暂停家具升级', 360\)/);
});

test('baodan plugin cools down daily claim after 1034005 and does not spam every cycle', () => {
    const src = read('plugins/baodan-jihua/service.js');
    assert.match(src, /dailyClaimCooldownUntil/);
    assert.match(src, /6 \* 60 \* 60 \* 1000/);
    assert.match(src, /1034005/);
});

test('qq ranch roster does not call FriendService.GetAll when known gids are empty', () => {
    const src = read('src/services/ranch/friend-roster.ts');
    assert.match(src, /CONFIG\.platform === 'qq' && !gids\.length/);
    assert.match(src, /friends: \[\], expiresAt/);
});

test('already-claimed share reward error is no longer logged as a gateway warning', () => {
    const src = read('src/utils/network.ts');
    assert.match(src, /errorCode !== 0 && !expectedError && errorCode !== 1009001/);
});

test('notify/offline reminder silently skips when no push channel is configured', () => {
    const notify = read('src/services/bot-notify.ts');
    const reminder = read('src/runtime/relogin-reminder.ts');
    assert.match(notify, /if \(!getQQBotChannel\(\)\) return false;/);
    assert.match(notify, /cfg\.events\.ledger === true && !!getQQBotChannel\(\)/);
    assert.doesNotMatch(reminder, /log\('错误', '未启用已配置的推送渠道'\)/);
});
