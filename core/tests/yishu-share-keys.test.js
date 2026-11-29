const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yshf-keys-'));
process.env.FARM_DATA_DIR = tmp;

const store = require('../dist/models/store/yishu-share-keys');

test('extractShareKey reads the UUID from a pasted share link', () => {
    const key = '0d0e525c-1f3e-4133-89d6-da336d845e29';
    assert.equal(store.extractShareKey(`https://example.com/p?share_key=${key}&x=1`), key);
});

test('share key is scoped by gid and dateKey', () => {
    const gid = '1001234567';
    const key = '0d0e525c-1f3e-4133-89d6-da336d845e29';
    store.saveShareKey(gid, key, '2026-11-28', 'share');

    assert.equal(store.getShareKey(gid, '2026-11-28').shareKey, key);
    assert.equal(store.getShareKey(gid, '2026-11-29'), null);
    assert.equal(store.listShareKeys('2026-11-28').length, 1);
    assert.equal(store.listShareKeys('2026-11-29').length, 0);
});

test('manual key cannot overwrite the authoritative share key on the same day', () => {
    const gid = '1007654321';
    store.saveShareKey(gid, '0d0e525c-1f3e-4133-89d6-da336d845e29', '2026-11-28', 'share');
    assert.throws(
        () => store.saveShareKey(gid, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', '2026-11-28', 'manual'),
        /覆盖/,
    );
});

test('removeShareKey clears the local entry', () => {
    const gid = '1009999999';
    store.saveShareKey(gid, '0d0e525c-1f3e-4133-89d6-da336d845e29', '2026-11-28', 'share');
    assert.equal(store.removeShareKey(gid), true);
    assert.equal(store.getShareKey(gid, '2026-11-28'), null);
});
