/** 餐厅相聚活动插件入口（餐厅场景，热重载）。 */
'use strict';
function register(ctx) {
    if (ctx.side === 'worker') {
        const { createAutomation } = require('./service');
        const automation = createAutomation(ctx);
        ctx.registerAutomation('canting-xiangju', automation.automation);
        return { automation, unregister() { if (automation.dispose) automation.dispose(); } };
    }
    const { createProvider } = require('./provider');
    const provider = createProvider(ctx.host);
    ctx.provider('canting-xiangju', provider);
    ctx.routes(require('./routes').registerRoutes);
    return { provider };
}
module.exports = { register };
