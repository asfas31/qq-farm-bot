'use strict';

/**
 * Worker 进程内的活动插件宿主（餐厅等场景）。
 * 插件放在 core/plugins/<slug>/，每个插件 index.js 导出 register(ctx)，
 * worker 侧通过 ctx.registerAutomation 注册自动化实例与面板 API。
 * 面板调用经 callWorkerApi 进来，由本宿主转发到插件的 automation.api。
 */

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

// 插件文件里用 require('../../src/utils/network') 取宿主发包函数；
// 生产环境只有编译产物，这里把该请求代理到真实的 network 模块实例。
function installNetworkBridge() {
    if (Module.__qqFarmPluginNetworkBridgeInstalled) return;
    Module.__qqFarmPluginNetworkBridgeInstalled = true;
    const realNetworkPath = require.resolve('../utils/network');
    const origLoad = Module._load;
    Module._load = function patchedLoad(request, parent, isMain) {
        if (request && typeof request === 'string'
            && /src[\\/]utils[\\/]network$/.test(request)
            && parent && typeof parent.filename === 'string'
            && /[\\/]plugins[\\/]/.test(parent.filename)) {
            return origLoad.call(this, realNetworkPath, parent, isMain);
        }
        return origLoad.apply(this, arguments);
    };
}

function createWorkerPluginHost(deps = {}) {
    const pluginsDir = path.resolve(String(deps.pluginsDir || ''));
    const scheduler = deps.scheduler || null;
    const log = typeof deps.log === 'function' ? deps.log : () => {};
    const records = new Map();
    const apiMethods = new Map();
    let loaded = false;

    function schedulerAdapter() {
        if (!scheduler) return null;
        return {
            has: (name) => scheduler.has(String(name)),
            setTimeoutTask: (name, delay, fn) => scheduler.setTimeoutTask(String(name), delay, fn),
            setIntervalTask: (name, interval, fn, opts) => scheduler.setIntervalTask(String(name), interval, fn, opts),
            clear: (name) => scheduler.clear(String(name)),
        };
    }

    function loadPlugin(slug, dir, manifest) {
        installNetworkBridge();
        for (const key of Object.keys(require.cache)) {
            if (key === dir || key.startsWith(dir + path.sep)) delete require.cache[key];
        }
        const record = {
            slug,
            id: String(manifest.id || slug),
            dir,
            manifest,
            automations: new Map(),
            status: 'loaded',
            error: '',
            dispose: null,
        };
        const ctx = {
            side: 'worker',
            pluginId: record.id,
            scheduler: schedulerAdapter(),
            isReady: () => (typeof deps.isReady === 'function' ? !!deps.isReady() : false),
            getAutomation: () => (typeof deps.getAutomation === 'function' ? (deps.getAutomation() || {}) : {}),
            log: (source, message) => log(`[${source || record.id}] ${message}`),
            registerAutomation: (name, automation) => {
                if (!automation) return;
                const key = String(name || record.id);
                record.automations.set(key, automation);
                const api = automation.api || {};
                for (const method of Object.keys(api)) {
                    if (typeof api[method] === 'function') apiMethods.set(method, { slug: record.slug, fn: api[method] });
                }
            },
        };
        try {
            const entry = require(path.join(dir, 'index.js'));
            if (!entry || typeof entry.register !== 'function') throw new Error('插件缺少 register(ctx) 入口');
            const ret = entry.register(ctx);
            if (ret && typeof ret.unregister === 'function') record.dispose = ret.unregister;
            records.set(slug, record);
            log(`已加载活动插件 ${record.id}（${manifest.name || slug} ${manifest.version || ''}）`);
        } catch (error) {
            record.status = 'error';
            record.error = String((error && error.message) || error);
            records.set(slug, record);
            log(`加载活动插件 ${record.id} 失败：${record.error}`);
        }
    }

    function ensureLoaded() {
        if (loaded) return;
        loaded = true;
        try {
            if (!pluginsDir || !fs.existsSync(pluginsDir)) return;
            for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
                if (!entry.isDirectory()) continue;
                const dir = path.join(pluginsDir, entry.name);
                let manifest = null;
                try { manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')); } catch {}
                if (!manifest || manifest.enabled === false) continue;
                if (!fs.existsSync(path.join(dir, 'index.js'))) continue;
                loadPlugin(entry.name, dir, manifest);
            }
        } catch (error) {
            log(`扫描活动插件失败：${(error && error.message) || error}`);
        }
    }

    function startAll() {
        ensureLoaded();
        for (const record of records.values()) {
            if (record.status !== 'loaded') continue;
            for (const [name, automation] of record.automations) {
                try {
                    if (automation && typeof automation.start === 'function') automation.start();
                } catch (error) {
                    log(`启动活动插件 ${name} 自动化失败：${(error && error.message) || error}`);
                }
            }
        }
    }

    function stopAll() {
        for (const record of records.values()) {
            for (const [name, automation] of record.automations) {
                try { if (automation && typeof automation.stop === 'function') automation.stop(); } catch {}
            }
        }
    }

    function hasMethod(method) {
        ensureLoaded();
        return apiMethods.has(String(method || ''));
    }

    async function invoke(method, args) {
        ensureLoaded();
        const target = apiMethods.get(String(method || ''));
        if (!target) return { handled: false };
        const value = await target.fn(...(Array.isArray(args) ? args : []));
        return { handled: true, value };
    }

    function list() {
        ensureLoaded();
        return [...records.values()].map(record => ({
            slug: record.slug,
            id: record.id,
            status: record.status,
            error: record.error,
            methods: [...record.automations.keys()],
        }));
    }

    return { ensureLoaded, startAll, stopAll, hasMethod, invoke, list };
}

module.exports = { createWorkerPluginHost };
