/** 爆单计划活动插件入口（餐厅场景，热重载）。 */
'use strict';
function register(ctx) {
    if (ctx.side === 'worker') {
        const { createAutomation } = require('./service');
        const automation = createAutomation(ctx);
        ctx.registerAutomation('baodan-jihua', automation.automation);
        return { automation, unregister() { if (automation.dispose) automation.dispose(); } };
    }
    const { createProvider } = require('./provider');
    const provider = createProvider(ctx.host);
    ctx.provider('baodan-jihua', provider);
    ctx.routes(require('./routes').registerRoutes);
    return { provider };
}
module.exports = { register };
