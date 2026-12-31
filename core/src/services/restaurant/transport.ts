export {};

const network = require('../../utils/network');
const { types } = require('../../utils/proto');
const { runExclusiveAutomationTask } = require('../automation-lock');
const { getAmbientSendContext, runWithSendContext } = require('../ranch/context');
const { logWarn } = require('../../utils/utils');

// [service, method, request message, response message]
const ROUTES: Record<string, [string, string, string, string]> = {
    getRestaurant: ['RestaurantService', 'GetRestaurant', 'GetRestaurantRequest', 'GetRestaurantReply'],
    getRestaurantVisitorView: ['RestaurantService', 'GetRestaurantVisitorView', 'GetRestaurantVisitorViewRequest', 'GetRestaurantVisitorViewReply'],
    createRestaurant: ['RestaurantService', 'CreateRestaurant', 'CreateRestaurantRequest', 'CreateRestaurantReply'],
    renameRestaurant: ['RestaurantService', 'RenameRestaurant', 'RenameRestaurantRequest', 'RenameRestaurantReply'],
    setRestaurantCharacter: ['RestaurantService', 'SetRestaurantCharacter', 'SetRestaurantCharacterRequest', 'SetRestaurantCharacterReply'],
    getLayoutSet: ['RestaurantBuildService', 'GetLayoutSet', 'GetLayoutSetRequest', 'GetLayoutSetReply'],
    getLayout: ['RestaurantBuildService', 'GetLayout', 'GetLayoutRequest', 'GetLayoutReply'],
    buyLayout: ['RestaurantBuildService', 'BuyLayout', 'BuyLayoutRequest', 'BuyLayoutReply'],
    switchLayout: ['RestaurantBuildService', 'SwitchLayout', 'SwitchLayoutRequest', 'SwitchLayoutReply'],
    previewSaveLayout: ['RestaurantBuildService', 'PreviewSaveLayout', 'PreviewSaveLayoutRequest', 'PreviewSaveLayoutReply'],
    saveLayout: ['RestaurantBuildService', 'SaveLayout', 'SaveLayoutRequest', 'SaveLayoutReply'],
    renameLayout: ['RestaurantBuildService', 'RenameLayout', 'RenameLayoutRequest', 'RenameLayoutReply'],
    expandLayout: ['RestaurantBuildService', 'ExpandLayout', 'ExpandLayoutRequest', 'ExpandLayoutReply'],
    upgradeFurniture: ['RestaurantBuildService', 'UpgradeFurniture', 'UpgradeFurnitureRequest', 'UpgradeFurnitureReply'],
    getBuildInventory: ['RestaurantBuildService', 'GetBuildInventory', 'GetBuildInventoryRequest', 'GetBuildInventoryReply'],
    getFurnitureLimits: ['RestaurantBuildService', 'GetFurnitureLimits', 'GetFurnitureLimitsRequest', 'GetFurnitureLimitsReply'],
    getDecorLevelRewards: ['RestaurantBuildService', 'GetDecorLevelRewards', 'GetDecorLevelRewardsRequest', 'GetDecorLevelRewardsReply'],
    markBuildViewed: ['RestaurantBuildService', 'MarkBuildViewed', 'MarkBuildViewedRequest', 'MarkBuildViewedReply'],
    processOrders: ['RestaurantOrderService', 'ProcessOrders', 'ProcessOrdersRequest', 'ProcessOrdersReply'],
    getAllRecipeProgress: ['RestaurantRecipeService', 'GetAllRecipeProgress', 'GetAllRecipeProgressRequest', 'RecipeProgressOverview'],
    selectCuisine: ['RestaurantRecipeService', 'SelectCuisine', 'SelectCuisineRequest', 'SelectCuisineReply'],
    trialRecipe: ['RestaurantRecipeService', 'TrialRecipe', 'TrialRecipeRequest', 'TrialRecipeReply'],
    revealRecipe: ['RestaurantRecipeService', 'RevealRecipe', 'RevealRecipeRequest', 'RevealRecipeReply'],
    researchRecipe: ['RestaurantRecipeService', 'ResearchRecipe', 'ResearchRecipeRequest', 'ResearchRecipeReply'],
    speedUpRecipeResearch: ['RestaurantRecipeService', 'SpeedUpRecipeResearch', 'SpeedUpRecipeResearchRequest', 'SpeedUpRecipeResearchReply'],
    restockDish: ['RestaurantRecipeService', 'RestockDish', 'RestockDishRequest', 'RestockDishReply'],
    replaceDish: ['RestaurantRecipeService', 'ReplaceDish', 'ReplaceDishRequest', 'ReplaceDishReply'],
    recycleDish: ['RestaurantRecipeService', 'RecycleDish', 'RecycleDishRequest', 'RecycleDishReply'],
    markRecipeViewed: ['RestaurantRecipeService', 'MarkRecipeViewed', 'MarkRecipeViewedRequest', 'MarkRecipeViewedReply'],
    markResearchPopupViewed: ['RestaurantRecipeService', 'MarkResearchPopupViewed', 'MarkResearchPopupViewedRequest', 'MarkResearchPopupViewedReply'],
    markResearchableRedDot: ['RestaurantRecipeService', 'MarkResearchableRedDot', 'MarkResearchableRedDotRequest', 'MarkResearchableRedDotReply'],
    moochDish: ['RestaurantSocialService', 'MoochDish', 'MoochDishRequest', 'MoochDishReply'],
    cleanTrash: ['RestaurantSocialService', 'CleanTrash', 'CleanTrashRequest', 'CleanTrashReply'],
    cleanSocialItems: ['RestaurantSocialService', 'CleanSocialItems', 'CleanSocialItemsRequest', 'CleanSocialItemsReply'],
    trustCheckStart: ['RestaurantSocialService', 'TrustCheckStart', 'TrustCheckStartRequest', 'TrustCheckStartReply'],
    trustCheckDecide: ['RestaurantSocialService', 'TrustCheckDecide', 'TrustCheckDecideRequest', 'TrustCheckDecideReply'],
    trustCheckMarkViewed: ['RestaurantSocialService', 'TrustCheckMarkViewed', 'TrustCheckMarkViewedRequest', 'TrustCheckMarkViewedReply'],
    getEmployOverview: ['RestaurantStaffService', 'GetEmployOverview', 'GetEmployOverviewRequest', 'GetEmployOverviewResponse'],
    getStaffCandidates: ['RestaurantStaffService', 'GetStaffCandidates', 'GetStaffCandidatesRequest', 'GetStaffCandidatesResponse'],
    hireStaff: ['RestaurantStaffService', 'HireStaff', 'HireStaffRequest', 'HireStaffResponse'],
    changeStaffJob: ['RestaurantStaffService', 'ChangeStaffJob', 'ChangeStaffJobRequest', 'ChangeStaffJobResponse'],
    previewDismissStaff: ['RestaurantStaffService', 'PreviewDismissStaff', 'PreviewDismissStaffRequest', 'PreviewDismissStaffResponse'],
    dismissStaff: ['RestaurantStaffService', 'DismissStaff', 'DismissStaffRequest', 'DismissStaffResponse'],
    getEmploymentRecords: ['RestaurantStaffService', 'GetEmploymentRecords', 'GetEmploymentRecordsRequest', 'GetEmploymentRecordsResponse'],
    claimEmploymentReward: ['RestaurantStaffService', 'ClaimEmploymentReward', 'ClaimEmploymentRewardRequest', 'ClaimEmploymentRewardResponse'],
    previewResignEmployment: ['RestaurantStaffService', 'PreviewResignEmployment', 'PreviewResignEmploymentRequest', 'PreviewResignEmploymentResponse'],
    resignEmployment: ['RestaurantStaffService', 'ResignEmployment', 'ResignEmploymentRequest', 'ResignEmploymentResponse'],
    claimWage: ['RestaurantStaffService', 'ClaimWage', 'ClaimWageRequest', 'ClaimWageResponse'],
    getStudyCandidates: ['RestaurantStudyService', 'GetStudyCandidates', 'GetStudyCandidatesRequest', 'GetStudyCandidatesReply'],
    dispatchStudy: ['RestaurantStudyService', 'DispatchStudy', 'DispatchStudyRequest', 'DispatchStudyReply'],
    recallStudy: ['RestaurantStudyService', 'RecallStudy', 'RecallStudyRequest', 'RecallStudyReply'],
    payStudyTuition: ['RestaurantStudyService', 'PayStudyTuition', 'PayStudyTuitionRequest', 'PayStudyTuitionReply'],
    getStudyDispatches: ['RestaurantStudyService', 'GetStudyDispatches', 'GetStudyDispatchesRequest', 'GetStudyDispatchesReply'],
    getHostLearners: ['RestaurantStudyService', 'GetHostLearners', 'GetHostLearnersRequest', 'GetHostLearnersReply'],
    previewEvictLearner: ['RestaurantStudyService', 'PreviewEvictLearner', 'PreviewEvictLearnerRequest', 'PreviewEvictLearnerReply'],
    evictLearner: ['RestaurantStudyService', 'EvictLearner', 'EvictLearnerRequest', 'EvictLearnerReply'],
    exposeLearner: ['RestaurantStudyService', 'ExposeLearner', 'ExposeLearnerRequest', 'ExposeLearnerReply'],
    enterFriend: ['visitpb.VisitService', 'EnterScene', 'EnterSceneRequest', 'EnterSceneReply'],
    leaveFriend: ['visitpb.VisitService', 'LeaveScene', 'LeaveSceneRequest', 'LeaveSceneReply'],
    bag: ['itempb.ItemService', 'GetBag', 'GetBagRequest', 'GetBagReply'],
};

async function rpc(route: string, input: any = {}, writing = false): Promise<any> {
    const entry = ROUTES[route];
    if (!entry) throw new Error(`未知餐厅接口: ${route}`);
    const [service, method, reqType, resType] = entry;
    const req = types[`Rst${reqType}`];
    const res = types[`Rst${resType}`];
    if (!req || !res) throw new Error(`餐厅协议未加载: ${route}`);
    const body = req.encode(req.fromObject(input)).finish();
    const context = getAmbientSendContext();
    const fullService = service.includes('.') ? `gamepb.${service}` : `gamepb.restaurantpb.${service}`;
    const reply = await network.sendMsgAsync(fullService, method, body, {
        beforeSend: () => context?.check(fullService, method) || null,
        onSent: () => { if (writing) context?.onSent(fullService, method); },
    });
    return res.decode(reply.body);
}

/**
 * 进入好友餐厅场景（VisitService.EnterScene, global_scene_id=3, reason=2）并在结束后离开。
 * 服务端要求蹭饭 moochDish 必须“在对方餐厅内”，之前只调 getRestaurantVisitorView（只读）不够。
 */
async function withFriendRestaurant<T>(hostGid: number, hostType: number, fn: () => Promise<T>): Promise<T> {
    if (!hostGid || hostGid <= 0) return fn();
    const enterInput: Record<string, number> = { host_gid: hostGid, global_scene_id: 3, reason: 2 };
    const leaveInput: Record<string, number> = { host_gid: hostGid, global_scene_id: 3 };
    if (hostType > 0) {
        enterInput.host_type = hostType;
        leaveInput.host_type = hostType;
    }
    await rpc('enterFriend', enterInput, true);
    try {
        return await fn();
    } finally {
        try {
            await rpc('leaveFriend', leaveInput, true);
        } catch {
            // 离开好友餐厅失败不覆盖内部错误；主流程 inScene 的 finally 会恢复原场景
        }
    }
}

async function rpcActivity(method: 'List' | 'Operate', reqType: string, resType: string, input: any = {}): Promise<any> {
    const req = types[reqType];
    const res = types[resType];
    if (!req || !res) throw new Error(`活动协议未加载: ${reqType}`);
    const body = req.encode(req.fromObject(input)).finish();
    const reply = await network.sendMsgAsync('gamepb.activitypb.ActivityService', method, body);
    return res.decode(reply.body);
}

function isUnlocked(): boolean {
    return Array.isArray(network.getUserState()?.unlockedSceneIds) && network.getUserState().unlockedSceneIds.includes(3);
}

// 面板打开餐厅页时让机器人留在餐厅场景“迎客”：顾客只在餐厅场景营业时才会到店下单。
const VIEW_HOLD_MS = 75_000;
let viewHold: { until: number; ws: any } | null = null;
let viewHoldTimer: any = null;

function getViewHoldStatus(): { active: boolean; until: number; holdMs: number } {
    const active = !!(viewHold && Date.now() < viewHold.until && network.getWs() === viewHold.ws
        && (network.getUserState()?.globalSceneId || 1) === 3);
    return { active, until: active ? viewHold!.until : 0, holdMs: VIEW_HOLD_MS };
}

function scheduleViewHoldTimer(): void {
    if (viewHoldTimer) {
        clearTimeout(viewHoldTimer);
        viewHoldTimer = null;
    }
    if (!viewHold) return;
    const delay = Math.max(0, viewHold.until - Date.now()) + 50;
    viewHoldTimer = setTimeout(() => {
        viewHoldTimer = null;
        void releaseViewHoldIfExpired().catch(() => null);
    }, delay);
    if (typeof viewHoldTimer.unref === 'function') viewHoldTimer.unref();
}

async function enterSceneWithContext(sceneId: number): Promise<any> {
    return runWithSendContext({ check: () => null, onSent: () => {} }, () => network.loginGameScene(sceneId));
}

async function releaseViewHoldIfExpired(force = false): Promise<boolean> {
    if (!viewHold) return false;
    if (!force && Date.now() < viewHold.until) return false;
    const hold = viewHold;
    viewHold = null;
    if (viewHoldTimer) {
        clearTimeout(viewHoldTimer);
        viewHoldTimer = null;
    }
    if (network.getWs() !== hold.ws) return false;
    return runExclusiveAutomationTask('restaurant.view_release', async () => {
        if ((network.getUserState()?.globalSceneId || 1) !== 3) return false;
        try {
            await enterSceneWithContext(1);
            return true;
        } catch (error: any) {
            logWarn('餐厅', `迎客结束恢复农场场景失败：${error?.message || error}`, { module: 'restaurant', event: 'restaurant_view_restore' });
            return false;
        }
    }, { priority: true });
}

async function holdSceneForViewing(holdMs = VIEW_HOLD_MS): Promise<void> {
    if (!isUnlocked()) return;
    const ws = network.getWs();
    if (!ws) return;
    if (getViewHoldStatus().active) {
        viewHold = { until: Date.now() + holdMs, ws };
        scheduleViewHoldTimer();
        return;
    }
    await runExclusiveAutomationTask('restaurant.view_hold', async () => {
        if (network.getWs() !== ws) return;
        if ((network.getUserState()?.globalSceneId || 1) !== 3) await enterSceneWithContext(3);
        if (network.getWs() === ws && (network.getUserState()?.globalSceneId || 1) === 3) {
            viewHold = { until: Date.now() + holdMs, ws };
            scheduleViewHoldTimer();
        }
    }, { priority: true });
}

function inScene(run: (sceneRestaurant: any) => Promise<any>): Promise<any> {
    // priority: 面板手动读取/操作优先于后台自动化队列；若已在自动化任务内调用则仍按重入直接执行。
    return runExclusiveAutomationTask('restaurant.scene', async () => {
        if (!isUnlocked()) throw Object.assign(new Error('餐厅尚未解锁'), { code: 'RESTAURANT_LOCKED' });
        if (viewHold && Date.now() >= viewHold.until) await releaseViewHoldIfExpired();
        const previous = network.getUserState().globalSceneId || 1;
        const socket = network.getWs();
        let result: any;
        try {
            const scene = previous === 3 ? null : await network.loginGameScene(3);
            const data = scene?.restaurant_scene_ext_data ? types.RestaurantSceneExtData.decode(scene.restaurant_scene_ext_data) : null;
            result = await run(data?.restaurant || null);
            return result;
        } finally {
            if (previous !== 3 && network.getWs() === socket) {
                try {
                    await runWithSendContext({ check: () => null, onSent: () => {} }, () => network.loginGameScene(previous));
                } catch (error: any) {
                    let restored = false;
                    let lastError: any = error;
                    for (let attempt = 0; attempt < 2 && !restored && network.getWs() === socket; attempt++) {
                        try {
                            await runWithSendContext({ check: () => null, onSent: () => {} }, () => network.loginGameScene(previous));
                            restored = true;
                        } catch (retryError: any) {
                            lastError = retryError;
                        }
                    }
                    if (!restored) {
                        logWarn('餐厅', `恢复场景 ${previous} 失败：${lastError?.message || error.message}`, { module: 'restaurant', event: 'restaurant_scene_restore' });
                        if (result && typeof result === 'object') {
                            Object.assign(result, { sceneRestored: false, refreshRequired: true, notice: '场景恢复未确认，请刷新页面核对操作结果' });
                        }
                    }
                }
            }
        }
    }, { priority: true });
}

module.exports = {
    rpc,
    rpcActivity,
    inScene,
    isUnlocked,
    withFriendRestaurant,
    holdSceneForViewing,
    releaseViewHoldIfExpired,
    getViewHoldStatus,
    VIEW_HOLD_MS,
};
