// 对应源码：core/src/services/automation-lock.ts
const assert = require('node:assert/strict');
const test = require('node:test');

const {
    MIN_TASK_GAP_MS,
    runExclusiveAutomationTask,
    isAutomationTaskBusy,
} = require('../dist/services/automation-lock');

test('automation lock serializes top-level tasks', async () => {
    let active = 0;
    let maxActive = 0;

    const task = async (delay) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise(resolve => setTimeout(resolve, delay));
        active -= 1;
    };

    await Promise.all([
        runExclusiveAutomationTask('task-a', () => task(15)),
        runExclusiveAutomationTask('task-b', () => task(5)),
        runExclusiveAutomationTask('task-c', () => task(10)),
    ]);

    assert.equal(maxActive, 1);
});

test('automation lock allows nested calls in the same task', async () => {
    let active = 0;
    let maxActive = 0;

    await runExclusiveAutomationTask('outer', async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await runExclusiveAutomationTask('inner', async () => {
            active += 1;
            maxActive = Math.max(maxActive, active);
            await new Promise(resolve => setTimeout(resolve, 5));
            active -= 1;
        });
        active -= 1;
    });

    assert.equal(maxActive, 2);
});

test('a delayed callback with an expired async lock context queues behind a live task', async () => {
    const events = [];
    let trigger;
    let completion;
    const ready = new Promise(resolve => { trigger = resolve; });
    await runExclusiveAutomationTask('original', () => {
        completion = ready.then(() => runExclusiveAutomationTask('late', () => events.push('late')));
    });
    let release;
    let markStarted;
    const started = new Promise(resolve => { markStarted = resolve; });
    const blocker = runExclusiveAutomationTask('live', async () => {
        events.push('live-start');
        markStarted();
        await new Promise(resolve => { release = resolve; });
        events.push('live-end');
    });
    await started;
    trigger();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(events, ['live-start']);
    release();
    await Promise.all([blocker, completion]);
    assert.deepEqual(events, ['live-start', 'live-end', 'late']);
});

test('detached work scheduled inside an active task waits for that task to release', async () => {
    const events = [];
    let detached;
    await runExclusiveAutomationTask('parent', async () => {
        events.push('parent-start');
        detached = runExclusiveAutomationTask('continuation', () => events.push('continuation'), { detached: true });
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(events, ['parent-start']);
        events.push('parent-end');
    });
    await detached;
    assert.deepEqual(events, ['parent-start', 'parent-end', 'continuation']);
});

test('automation lock 在两个任务之间保留最小间隔', async () => {
    assert.equal(MIN_TASK_GAP_MS, 1500);
    const started = [];
    await runExclusiveAutomationTask('gap-a', () => { started.push(Date.now()); });
    await runExclusiveAutomationTask('gap-b', () => { started.push(Date.now()); });
    assert.ok(started[1] - started[0] >= MIN_TASK_GAP_MS - 5, `gap too short: ${started[1] - started[0]}ms`);
});

test('priority 任务可越过排队的后台任务先执行（餐厅页面不被好友巡队阻塞）', async () => {
    const events = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let markStarted;
    const started = new Promise(resolve => { markStarted = resolve; });
    const blocker = runExclusiveAutomationTask('running-automation', async () => {
        events.push('live-start');
        markStarted();
        await gate;
        events.push('live-end');
    });
    await started;
    const normalA = runExclusiveAutomationTask('queued-friend-a', () => { events.push('normal-a'); }, { skipGap: true });
    const normalB = runExclusiveAutomationTask('queued-friend-b', () => { events.push('normal-b'); }, { skipGap: true });
    const priority = runExclusiveAutomationTask('restaurant-page', () => { events.push('priority'); return 'page-ok'; }, { priority: true });
    release();
    assert.equal(await priority, 'page-ok');
    await Promise.all([blocker, normalA, normalB]);
    assert.deepEqual(events, ['live-start', 'live-end', 'priority', 'normal-a', 'normal-b']);
});

test('交互式只读任务跳过节流空隙，且排队/执行状态可被非阻塞检测', async () => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const running = runExclusiveAutomationTask('long-automation', async () => {
        await gate;
    });
    assert.equal(isAutomationTaskBusy(), true);
    const queued = runExclusiveAutomationTask('interactive-read', () => 'ok', { skipGap: true });
    release();
    await running;
    const startedAt = Date.now();
    assert.equal(await queued, 'ok');
    assert.ok(Date.now() - startedAt < 500, '交互式任务不应再等待 1.5s 任务间隔');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(isAutomationTaskBusy(), false);
});
