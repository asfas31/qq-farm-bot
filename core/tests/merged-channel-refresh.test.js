const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAutoCodeRefreshService } = require('../dist/runtime/auto-code-refresh');
const { createWxKickoutRecoveryService } = require('../dist/runtime/wx-kickout-recovery');
const { createWxCredentialStore } = require('../dist/services/wx-login/credential-store');

function fixture(t, provider = 'appstore2') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merged-channel-refresh-'));
    let now = Date.now();
    let account = { id: '1', name: 'fixture', platform: 'wx', code: 'scan-code', autoStart: true };
    let running = false;
    let nextCode = 0;
    const events = [];
    let codeDelegate;
    const tasks = new Map();
    const upstreamTasks = new Map();
    const scheduler = map => ({
        clear: key => map.delete(key), clearAll: () => map.clear(),
        setIntervalTask: (key, ms, fn) => map.set(key, { ms, fn }),
        setTimeoutTask: (key, ms, fn) => map.set(key, { ms, fn }),
    });
    const credentialStore = createWxCredentialStore({ filePath: path.join(dir, 'credentials.json'), now: () => now });
    const snapshot = {
        provider, openid: 'fixture-openid', loginBuffer: 'fixture-buffer',
        refreshToken: 'fixture-refresh', accessToken: 'fixture-access', loginType: 'WX',
        observedAt: now, expiresAt: now + 7200_000, expiresIn: 7200,
    };
    credentialStore.set('1', snapshot);
    const store = {
        getAccounts: () => ({ accounts: account ? [{ ...account }] : [] }),
        getConfigSnapshot: () => ({ autoCodeRefresh: { enabled: true, intervalMinutes: 60 } }),
        addOrUpdateAccount: patch => { if (account) account = { ...account, ...patch }; },
    };
    const upstreamDeps = {
        store, credentialStore, now: () => now, random: () => 0,
        scheduler: scheduler(upstreamTasks),
        allowRunningStartupRefresh: true, pauseKeepaliveOnStop: true,
        isAccountRunning: () => running,
        startWorker: () => { throw new Error('upstream must not launch a second worker'); },
        issueCode: async (_buffer, _appId, options) => {
            if (codeDelegate) return codeDelegate(_buffer, _appId, options);
            events.push(['code', options?.provider || 'appstore']);
            return `fresh-${++nextCode}`;
        },
        refreshLoginBuffer: async (record, options) => {
            events.push(['buffer', record.provider]);
            const result = { ...record, refreshToken: 'rolled-refresh', accessToken: 'rolled-access', observedAt: ++now, expiresAt: now + 7200_000 };
            await options.onCredentialsRefreshed(result);
            return result;
        },
        refreshOAuthToken: async (record, options) => {
            events.push(['token-only', record.provider]);
            const result = { ...record, refreshToken: 'rolled-refresh', accessToken: 'rolled-access', observedAt: ++now, expiresAt: now + 7200_000 };
            await options.onCredentialsRefreshed(result);
            return result;
        },
    };
    const recovery = createWxKickoutRecoveryService(upstreamDeps);
    const service = createAutoCodeRefreshService({
        store, credentialStore, wxRecovery: recovery, scheduler: scheduler(tasks),
        wxLogin: {
            refreshLoginBuffer: () => { throw new Error('canonical credentials entered legacy channel'); },
            issueCode: () => { throw new Error('canonical credentials entered legacy code path'); },
        },
        log() {}, addAccountLog() {},
        resolveWorkerControls: () => ({
            isRunning: () => running,
            startWorker: () => { running = true; events.push(['start']); return true; },
            restartWorker: (_account, valid) => { if (valid()) { running = true; events.push(['restart']); } },
            stopWorker: () => { running = false; },
        }),
    });
    t.after(() => { service.stopAll(); fs.rmSync(dir, { recursive: true, force: true }); });
    async function run(map, key) {
        const task = map.get(key);
        assert.ok(task, `missing task ${key}`);
        map.delete(key);
        await task.fn();
    }
    return {
        service, recovery, credentialStore, tasks, upstreamTasks, events, upstreamDeps,
        get account() { return account; },
        disconnect: () => { running = false; },
        makeDue: () => credentialStore.update('1', { expiresAt: now + 60_000 }),
        setIssueCode: fn => { codeDelegate = fn; },
        rescan: () => {
            account = { ...account, code: 'rescanned-code' };
            credentialStore.set('1', { ...snapshot, loginBuffer: 'new-scan-buffer', observedAt: ++now });
            service.onCredentialBound('1');
        },
        run: key => run(tasks, key), runUpstream: key => run(upstreamTasks, key),
    };
}

test('应用宝2在线只续期 token，五分钟掉线排程复用正确渠道并且只重启一次', async t => {
    const f = fixture(t);
    assert.equal(await f.service.startAccount(f.account, true), true);
    assert.equal(f.tasks.has('refresh_1'), false);
    assert.equal(f.tasks.has('keepalive_1'), false);
    f.makeDue();
    await f.runUpstream('wx_keepalive_1');
    assert.deepEqual(f.events, [['start'], ['token-only', 'appstore2']]);
    assert.equal(f.credentialStore.get('1').refreshToken, 'rolled-refresh');
    f.disconnect();
    assert.equal(f.service.scheduleRelogin('1', 'kickout'), true);
    const task = f.tasks.get('relogin_1');
    assert.equal(task.ms, 300_000);
    f.service.scheduleRelogin('1', 'duplicate');
    assert.equal(f.tasks.get('relogin_1'), task);
    await f.run('relogin_1');
    assert.deepEqual(f.events.slice(-2), [['code', 'appstore2'], ['restart']]);
});

test('旧应用宝规范凭据仍支持在线定时换码，手动停止取消两套调度器', async t => {
    const f = fixture(t, 'appstore');
    await f.service.startAccount(f.account, true);
    assert.equal(f.tasks.get('refresh_1').ms, 3600_000);
    await f.run('refresh_1');
    assert.deepEqual(f.events.slice(-2), [['code', 'appstore'], ['restart']]);
    assert.equal(f.upstreamTasks.has('wx_keepalive_1'), true);
    f.service.stopAccount('1');
    assert.equal(f.tasks.size, 0);
    assert.equal(f.upstreamTasks.size, 0);
});

test('新扫码绑定会取消旧换码结果，保持扫码得到的新 Code', async t => {
    const f = fixture(t);
    await f.service.startAccount(f.account, true);
    let finish;
    f.setIssueCode(() => new Promise(resolve => { finish = resolve; }));
    const pending = f.service.refreshAccountCode('1');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof finish, 'function');
    f.rescan();
    finish('stale-code');
    assert.equal(await pending, false);
    assert.equal(f.account.code, 'rescanned-code');
    assert.equal(f.tasks.has('relogin_1'), false);
    assert.equal(f.credentialStore.get('1').loginBuffer, 'new-scan-buffer');
    assert.equal(f.credentialStore.isBlocked('1'), false);
    assert.equal(f.events.some(e => e[0] === 'code'), false);
    assert.equal(f.events.some(e => e[0] === 'restart'), false);
});
