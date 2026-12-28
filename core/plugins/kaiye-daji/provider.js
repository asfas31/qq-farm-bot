/** 开业大吉插件 - 主进程数据函数：委托 worker api。 */
'use strict';
function createProvider(deps) {
    const { callWorkerApi } = deps || {};
    if (typeof callWorkerApi !== 'function') throw new Error('开业大吉插件需要宿主提供 callWorkerApi');
    const call = (accountId, method, ...args) => callWorkerApi(accountId, method, ...args);
    return {
        getState: (accountId) => call(accountId, 'kaiyeDajiGetState'),
        runTick: (accountId) => call(accountId, 'kaiyeDajiRunTick'),
    };
}
module.exports = { createProvider };
