/** 餐厅相聚插件 - 面板路由。 */
'use strict';
const { getAuthorizedAccountId, requireConnectedAccount } = require('../../src/controllers/admin-activity-route-helpers');
function registerRoutes({ app, provider, getAccountIdFromRequest, canAccessAccount, sendProviderError }) {
    const withAccount = (handler) => async (req, res) => {
        const accountId = getAuthorizedAccountId(req, res, { getAccountIdFromRequest, canAccessAccount });
        if (!accountId) return;
        try {
            if (!requireConnectedAccount(res, provider, accountId, '账号未运行')) return;
            res.json({ ok: true, data: await handler(accountId, req) });
        } catch (error) { sendProviderError(res, error); }
    };
    app.get('/api/activity/canting-xiangju', withAccount((accountId) => provider.getState(accountId)));
    app.post('/api/activity/canting-xiangju/tick', withAccount((accountId) => provider.runTick(accountId)));
}
module.exports = { registerRoutes };
