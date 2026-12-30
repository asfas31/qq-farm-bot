export {};

const { AsyncLocalStorage } = require('node:async_hooks');

interface AutomationLockStore {
    exclusive: true;
    active: boolean;
}

interface AutomationQueueItem<T = any> {
    taskName: string;
    taskFn: () => T | PromiseLike<T>;
    options: { detached?: boolean; skipGap?: boolean; priority?: boolean };
    resolve: (value: T) => void;
    reject: (reason?: any) => void;
}

const storage: any = new AsyncLocalStorage();
const queue: AutomationQueueItem[] = [];
let processing = false;
let running = false;
let pendingCount = 0;
let lastTaskEndedAt = 0;

/**
 * 两个自动化任务之间至少留出的空隙。
 * 全局队列只保证串行，但同一秒到期的任务首尾相接时仍会在几毫秒内连续发两波请求；
 * 留出 1.5s 让网关把上一波请求和回包消化掉，再开始下一项任务。
 */
const MIN_TASK_GAP_MS = 1500;

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function scheduleNext(): void {
    if (processing || queue.length === 0) return;
    // 用户手动操作（餐厅页面读取 / 面板操作）走优先通道：等当前正在执行的任务结束后立刻执行，
    // 不排在大量后台自动化任务（好友访问等）后面，也不额外等 1.5s 节流空隙。
    let index = queue.findIndex(item => item.options.priority === true);
    if (index < 0) index = 0;
    const [item] = queue.splice(index, 1);
    processing = true;
    running = true;
    (async () => {
        let taskStore: AutomationLockStore | null = null;
        try {
            const skipGap = item.options.skipGap === true || item.options.priority === true;
            if (!skipGap) {
                const gapMs = lastTaskEndedAt + MIN_TASK_GAP_MS - Date.now();
                if (gapMs > 0) await sleep(gapMs);
            }
            taskStore = { exclusive: true, active: true };
            const result = await storage.run(taskStore, item.taskFn);
            item.resolve(result);
        } catch (error) {
            item.reject(error);
        } finally {
            if (taskStore) taskStore.active = false;
            running = false;
            processing = false;
            lastTaskEndedAt = Date.now();
            scheduleNext();
        }
    })();
}

function runExclusiveAutomationTask<T>(
    taskName: string,
    taskFn: () => T | PromiseLike<T>,
    options: { detached?: boolean; skipGap?: boolean; priority?: boolean } = {},
): Promise<T> {
    const store: AutomationLockStore | undefined = storage.getStore();
    if (!options.detached && store && store.exclusive && store.active) {
        try {
            return Promise.resolve(taskFn());
        } catch (error) {
            return Promise.reject(error);
        }
    }

    pendingCount += 1;
    return new Promise<T>((resolve, reject) => {
        queue.push({ taskName, taskFn, options, resolve, reject });
        scheduleNext();
    }).finally(() => {
        pendingCount = Math.max(0, pendingCount - 1);
    });
}

function isAutomationTaskRunning(): boolean {
    return running;
}

function isAutomationTaskBusy(): boolean {
    return running || pendingCount > 0;
}

module.exports = {
    MIN_TASK_GAP_MS,
    runExclusiveAutomationTask,
    isAutomationTaskRunning,
    isAutomationTaskBusy,
};
