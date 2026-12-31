export {};

const { CONFIG } = require('../../config/config');
const { types } = require('../../utils/proto');
const { rpc, rpcActivity, inScene, holdSceneForViewing, getViewHoldStatus } = require('./transport');
const { getServerTimeSec, toNum, toLong } = require('../../utils/utils');
const { sendMsgAsync } = require('../../utils/network');
const { getEffectiveKnownQqFriendGids } = require('../friend/gid-manager');
const warehouse = require('../warehouse');
const cfg = require('../../config/restaurantConfig');
const { getItemById, getItemImageById } = require('../../config/gameConfig');
const tasksService = require('./tasks');
const mallService = require('./mall');

const R = (name: string) => types[`Rst${name}`];
const plain = (name: string, value: any) => {
    const type = R(name);
    if (!type || value == null) return value ?? null;
    return type.toObject(value, { longs: Number, enums: Number, defaults: true, arrays: true, objects: true });
};
const list = (value: any) => Array.isArray(value) ? value : [];
const ms = (value: any) => {
    const n = toNum(value);
    return n > 0 && n < 100_000_000_000 ? n * 1000 : n;
};

function errText(error: any): string {
    const raw = String(error?.message || error || '操作失败').trim();
    const cleaned = raw.replace(/^gamepb\.[a-zA-Z0-9_.]+\s*(?:错误[:：]\s*)?(?:code=\d+\s*)?/i, '').trim();
    return cleaned || '操作失败';
}

async function safe<T>(work: () => Promise<T>, fallback: T): Promise<T> {
    try { return await work(); } catch { return fallback; }
}

async function getRestaurantRaw(): Promise<any> {
    const reply = await rpc('getRestaurant');
    return reply?.restaurant || null;
}

async function getRecipeRaw(): Promise<any> {
    return rpc('getAllRecipeProgress');
}

async function getEmployRaw(): Promise<any> {
    return rpc('getEmployOverview');
}

async function getStudyRaw(): Promise<any> {
    return rpc('getStudyDispatches');
}

async function getStaffCandidatesRaw(): Promise<any> {
    return rpc('getStaffCandidates', {});
}

async function getBuilderRaw(existingRestaurant?: any): Promise<any> {
    const restaurant = existingRestaurant || await getRestaurantRaw();
    let set: any = null;
    let layoutSetError = '';
    try {
        set = await rpc('getLayoutSet');
    } catch (error: any) {
        if (String(error?.code || error?.message || '').includes('1020002')) {
            await new Promise(resolve => setTimeout(resolve, 300));
            try { set = await rpc('getLayoutSet'); } catch (retryErr: any) { layoutSetError = errText(retryErr); }
        } else {
            layoutSetError = errText(error);
        }
    }
    const active = toNum(set?.layout_set?.active_layout_id) || toNum(restaurant?.layout?.layout_id) || 1;
    const layout = active > 0 ? await safe(() => rpc('getLayout', { layout_id: active }), null) : null;
    const inventory = await safe(() => rpc('getBuildInventory'), null);
    const decorRewards = await safe(() => rpc('getDecorLevelRewards'), null);
    const limits = await safe(() => rpc('getFurnitureLimits', {}), null);
    return { restaurant, layoutSet: set, layoutSetError, layout, inventory, decorRewards, limits };
}

function flattenActivityGroups(items: any[]): any[] {
    const out: any[] = [];
    for (const item of list(items)) {
        out.push(item);
        if (Array.isArray(item?.children)) out.push(...flattenActivityGroups(item.children));
    }
    return out;
}

function taskEventsFromReply(reply: any): any[] {
    return flattenActivityGroups(reply?.activities || []).map((group: any) => {
        const content = group?.activity || {};
        const task = group?.task;
        if (!task) return null;
        return {
            id: toNum(content.activity_id),
            name: String(content.name || ''),
            type: toNum(content.type),
            beginTime: toNum(content.begin_time),
            endTime: toNum(content.end_time),
            sortOrder: toNum(content.sort_order),
            tierPoints: toNum(task.tier_points),
            tasks: list(task.tasks).map((row: any) => ({
                taskId: toNum(row.task_id),
                progress: toNum(row.progress),
                target: toNum(row.target),
                status: toNum(row.status),
                desc: String(row.desc || ''),
                unlockDay: toNum(row.unlock_day),
                rewards: list(row.reward).map((x: any) => ({ id: toNum(x.id), count: toNum(x.count) })),
            })),
            tiers: list(task.tiers).map((row: any) => ({
                tierId: toNum(row.tier_id),
                threshold: toNum(row.threshold),
                status: toNum(row.status),
                rewards: list(row.reward).map((x: any) => ({ id: toNum(x.id), count: toNum(x.count) })),
            })),
        };
    }).filter(Boolean);
}

async function getActivityListReply(): Promise<any> {
    return rpcActivity('List', 'ActivityListRequest', 'ActivityListReply', { game_scene_id: 3 });
}

async function getActivityTaskEvents(): Promise<any[]> {
    const reply = await getActivityListReply();
    return taskEventsFromReply(reply);
}

function filterValidFriends(friends: any[]): any[] {
    return list(friends).filter((friend: any) => {
        const gid = toNum(friend?.gid);
        if (!gid) return false;
        if (friend?.blocked || friend?.is_blocked) return false;
        return true;
    });
}

/**
 * 场景 3（餐厅）好友列表。
 * - 微信：FriendService.GetAll { global_scene_id: 3 }
 * - QQ：QQ 端 GetAll 固定报 1000020 请求参数错误（实测 scene1/3 都一样），必须走
 *   GetGameFriends（按已知好友 GID 分批，global_scene_id: 3 会带回餐厅信息）
 */
async function getFriendsRaw(): Promise<any[]> {
    if (CONFIG.platform === 'qq') {
        const gids = (typeof getEffectiveKnownQqFriendGids === 'function' ? getEffectiveKnownQqFriendGids() : [])
            .map((gid: any) => toNum(gid))
            .filter((gid: number) => gid > 0);
        if (!gids.length) return [];
        const all: any[] = [];
        for (let offset = 0; offset < gids.length; offset += 35) {
            const batch = gids.slice(offset, offset + 35);
            const body = types.GetGameFriendsRequest.encode(types.GetGameFriendsRequest.create({
                gids: batch.map((gid: number) => toLong(gid)),
                global_scene_id: 3,
            })).finish();
            const { body: replyBody } = await sendMsgAsync('gamepb.friendpb.FriendService', 'GetGameFriends', body);
            const reply = types.GetAllFriendsReply.decode(replyBody);
            all.push(...(reply?.game_friends || []));
        }
        return filterValidFriends(all);
    }
    const body = types.GetAllFriendsRequest.encode(types.GetAllFriendsRequest.create({ global_scene_id: 3 })).finish();
    const { body: replyBody } = await sendMsgAsync('gamepb.friendpb.FriendService', 'GetAll', body);
    const reply = types.GetAllFriendsReply.decode(replyBody);
    return filterValidFriends(reply?.game_friends || []);
}

async function getFriendsPlain(): Promise<any[]> {
    const friends = await getFriendsRaw();
    const plainFriends = friends.map((friend: any) => (friend?.$type && typeof friend.$type.toObject === 'function'
        ? friend.$type.toObject(friend, { longs: Number, enums: Number, defaults: true, arrays: true, objects: true })
        : friend));
    return filterValidFriends(plainFriends);
}

function levelInfo(level: number) {
    return cfg.getRestaurantLevelInfo(level) || {};
}

function recipeList(overview: any): any[] {
    const recipes = overview?.recipes || {};
    const entries = Array.isArray(recipes) ? recipes : Object.values(recipes);
    return entries.map((row: any) => row).filter(Boolean);
}

function decorateDish(row: any, progress?: any) {
    const idle = cfg.getRestaurantDish(toNum(row?.dish_id));
    const state = progress ? toNum(progress.recipe_state) : 0;
    return {
        dishId: toNum(row?.dish_id),
        name: idle?.name || `菜品 #${toNum(row?.dish_id)}`,
        type: idle?.dish_type || '',
        cuisineId: toNum(idle?.cuisine_id),
        description: idle?.description || '',
        exp: toNum(idle?.exp),
        diningTime: toNum(idle?.dining_time),
        cookTime: toNum(idle?.cook_time),
        cond: idle?.cond || '',
        buyPrice: idle?.buy_price || '',
        sellPrice: idle?.sell_price || '',
        researchCost: idle?.research_cost || '',
        ingredientCount: toNum(idle?.ingredient_count),
        candidateIngredients: String(idle?.candidate_ingredients || ''),
        hintCost: idle?.hint_cost || '',
        proficiencyCap: toNum(idle?.proficiency_cap),
        recipeState: state,
        proficiency: toNum(progress?.proficiency),
        hasRedDot: !!progress?.has_red_dot,
        learnSource: toNum(progress?.learn_source),
        researchProgress: progress?.research_progress ? {
            startAtMs: toNum(progress.research_progress.start_at_ms),
            durationMs: toNum(progress.research_progress.duration_ms),
            endAtMs: toNum(progress.research_progress.end_at_ms),
            popupUnshown: !!progress.research_progress.popup_unshown,
        } : null,
        trialProgress: progress?.trial_progress || null,
    };
}

function dishCatalog(overview: any) {
    const progressMap = new Map<number, any>();
    for (const p of recipeList(overview)) progressMap.set(toNum(p.dish_id), p);
    return cfg.dishes.map((row: any) => decorateDish(row, progressMap.get(toNum(row.dish_id))));
}

function isRestaurantCreated(restaurant: any): boolean {
    if (!restaurant) return false;
    const profile = restaurant.profile || {};
    return toNum(profile.level) > 0 || String(profile.name || '').trim().length > 0;
}

async function getRecipesData(): Promise<any> {
    const restaurant = await getRestaurantRaw();
    if (!isRestaurantCreated(restaurant)) {
        return {
            exists: false,
            overview: null,
            slots: { main_slot: [], side_slot: [] },
            cuisineId: 0,
            cuisine: null,
            cuisineChangesUsed: 0,
            settings: null,
            dishes: dishCatalog({ recipes: {} }),
            cuisines: cfg.cuisines,
            roles: cfg.roles,
        };
    }
    const overview = await getRecipeRaw();
    return {
        exists: true,
        overview: plain('RecipeProgressOverview', overview),
        slots: restaurant?.dish_slots ? plain('DishSlots', restaurant.dish_slots) : { main_slot: [], side_slot: [] },
        cuisineId: toNum(overview?.cuisine_id),
        cuisine: cfg.getRestaurantCuisine(toNum(overview?.cuisine_id)) || null,
        cuisineChangesUsed: toNum(overview?.cuisine_changes_used),
        settings: overview?.settings || null,
        dishes: dishCatalog(overview),
        cuisines: cfg.cuisines,
        roles: cfg.roles,
    };
}

async function getStaffData(): Promise<any> {
    const restaurant = await getRestaurantRaw();
    if (!isRestaurantCreated(restaurant)) {
        return {
            exists: false,
            overview: null,
            candidates: [],
            candidatesError: '',
            records: null,
            tiers: cfg.staffTiers,
            roles: cfg.roles,
            buffs: cfg.buffs,
            cuisines: cfg.cuisines,
        };
    }
    const overview = await safe(getEmployRaw, null);
    let candidates: any = null;
    let candidatesError = '';
    try {
        candidates = await getStaffCandidatesRaw();
    } catch (error: any) {
        candidatesError = errText(error);
    }
    const records = await safe(() => rpc('getEmploymentRecords'), null);
    return {
        exists: true,
        overview: plain('GetEmployOverviewResponse', overview),
        candidates: plain('GetStaffCandidatesResponse', candidates)?.candidates || [],
        candidatesError,
        records: records ? plain('GetEmploymentRecordsResponse', records) : null,
        tiers: cfg.staffTiers,
        roles: cfg.roles,
        buffs: cfg.buffs,
    };
}

async function getBuildData(): Promise<any> {
    const restaurant = await getRestaurantRaw();
    if (!isRestaurantCreated(restaurant)) {
        return {
            exists: false,
            layoutSet: null,
            layoutSetError: '',
            layout: null,
            inventory: null,
            decorRewards: null,
            limits: null,
            score: null,
            expansion: null,
            furniture: cfg.furniture,
            furnitureSkins: cfg.furnitureSkins,
            furnitureTypeNames: cfg.FURNITURE_TYPE_NAMES,
            furnitureLevels: cfg.furnitureLevels,
            furnitureLevelNeeds: cfg.furnitureLevelNeeds,
            expansions: cfg.expansions,
            schemes: cfg.layoutSchemes,
            layoutSlots: cfg.layoutSlots,
            slots: cfg.layoutSchemes.map((row: any) => row.slot),
            cuisines: cfg.cuisines,
            roles: cfg.roles,
        };
    }
    const raw = await getBuilderRaw(restaurant);
    const inventory = raw.inventory ? plain('GetBuildInventoryReply', raw.inventory) : null;
    const layoutPlain = raw.layout ? plain('GetLayoutReply', raw.layout) : null;
    const layoutSetPlain = raw.layoutSet
        ? plain('GetLayoutSetReply', raw.layoutSet)
        : { layout_set: { active_layout_id: 0, briefs: [] }, products: [], expansion: null };
    const activeLayoutObj = layoutPlain?.layout || (raw.restaurant?.layout ? plain('Layout', raw.restaurant.layout) : null);
    if (activeLayoutObj && (!Array.isArray(layoutSetPlain?.layout_set?.briefs) || layoutSetPlain.layout_set.briefs.length === 0)) {
        const lid = toNum(activeLayoutObj.layout_id) || 1;
        layoutSetPlain.layout_set = {
            active_layout_id: lid,
            briefs: [{
                layout_id: lid,
                name: String(activeLayoutObj.name || `布局方案 ${lid}`),
                active: true,
                has_saved_layout: Boolean(activeLayoutObj.has_saved_layout ?? true),
                last_save_at: toNum(activeLayoutObj.last_save_at),
                version: toNum(activeLayoutObj.version) || 1,
            }],
        };
    }
    return {
        exists: true,
        layoutSet: layoutSetPlain,
        layoutSetError: raw.layoutSetError || '',
        layout: layoutPlain,
        inventory,
        decorRewards: raw.decorRewards ? plain('GetDecorLevelRewardsReply', raw.decorRewards) : null,
        limits: raw.limits ? plain('GetFurnitureLimitsReply', raw.limits) : null,
        score: raw.restaurant?.score ? plain('DecorScore', raw.restaurant.score) : null,
        expansion: raw.restaurant?.expansion ? plain('Expansion', raw.restaurant.expansion) : null,
        furniture: cfg.furniture,
        furnitureSkins: cfg.furnitureSkins,
        furnitureTypeNames: cfg.FURNITURE_TYPE_NAMES,
        furnitureLevels: cfg.furnitureLevels,
        furnitureLevelNeeds: cfg.furnitureLevelNeeds,
        expansions: cfg.expansions,
        schemes: cfg.layoutSchemes,
        layoutSlots: cfg.layoutSlots,
        slots: cfg.layoutSchemes.map((row: any) => row.slot),
    };
}

async function getStudyData(): Promise<any> {
    const restaurant = await getRestaurantRaw();
    if (!isRestaurantCreated(restaurant)) {
        return {
            exists: false,
            records: [],
            hostLearners: null,
            friends: [],
            dishes: dishCatalog({ recipes: {} }),
            cuisines: cfg.cuisines,
            roles: cfg.roles,
        };
    }
    const dispatches = await safe(getStudyRaw, null);
    const hostLearners = await safe(() => rpc('getHostLearners'), null);
    const friends = await safe(getFriendsPlain, []);
    const overview = await safe(getRecipeRaw, null);
    const records = plain('GetStudyDispatchesReply', dispatches)?.records || [];
    return {
        exists: true,
        records,
        hostLearners: hostLearners ? plain('GetHostLearnersReply', hostLearners) : null,
        friends: friends.map((friend: any) => ({
            gid: toNum(friend.gid),
            name: String(friend.name || ''),
            remark: String(friend.remark || ''),
            avatarUrl: String(friend.avatar_url || ''),
            restaurant: friend.restaurant ? {
                name: friend.restaurant.restaurant?.name || '',
                level: toNum(friend.restaurant.restaurant?.level),
                exp: toNum(friend.restaurant.restaurant?.exp),
                coin: toNum(friend.restaurant.restaurant?.coin),
                canStudy: !!friend.restaurant.study?.can_study,
                receptionFree: toNum(friend.restaurant.study?.reception_free),
                canSocial: !!friend.restaurant.social?.can_social,
                canMooch: !!friend.restaurant.social?.can_mooch,
                canCleanTrash: !!friend.restaurant.social?.can_clean_trash,
            } : null,
        })).filter((friend: any) => friend.restaurant),
        dishes: dishCatalog(overview),
    };
}

function growthFundsFromReply(reply: any): any[] {
    return flattenActivityGroups(reply?.activities || []).map((group: any) => {
        const fund = group?.growth_fund;
        if (!fund) return null;
        const content = group.activity || {};
        return {
            id: toNum(content.activity_id),
            name: String(content.name || ''),
            beginTime: toNum(content.begin_time),
            endTime: toNum(content.end_time),
            unlocked: !!fund.unlocked,
            tiers: list(fund.tiers).map((tier: any) => ({
                tierId: toNum(tier.tier_id),
                groupId: toNum(tier.group_id),
                state: toNum(tier.state),
                claimable: tier.claimable === true || toNum(tier.state) === 2,
                reached: !!tier.reached,
                freeRewards: list(tier.free_rewards || tier.free_reward).map((x: any) => ({
                    id: toNum(x.id),
                    count: toNum(x.count),
                    name: getItemById(toNum(x.id))?.name || `物品 #${toNum(x.id)}`,
                    image: getItemImageById(toNum(x.id)) || '',
                })),
                rewards: list(tier.reward).map((x: any) => ({
                    id: toNum(x.id),
                    count: toNum(x.count),
                    name: getItemById(toNum(x.id))?.name || `物品 #${toNum(x.id)}`,
                    image: getItemImageById(toNum(x.id)) || '',
                })),
            })),
        };
    }).filter(Boolean);
}

function inviteGiftsFromReply(reply: any): any[] {
    return flattenActivityGroups(reply?.activities || []).map((group: any) => {
        const gift = group?.invite_gift;
        if (!gift) return null;
        const content = group.activity || {};
        return {
            id: toNum(content.activity_id),
            name: String(content.name || ''),
            beginTime: toNum(content.begin_time),
            endTime: toNum(content.end_time),
            validInvites: toNum(gift.valid_invites),
            tiers: list(gift.tiers).map((tier: any) => ({
                tierId: toNum(tier.tier_id),
                requiredInvites: toNum(tier.required_invites),
                status: toNum(tier.status),
                progress: toNum(tier.progress),
                claimable: toNum(tier.status) === 1,
                rewards: list(tier.reward).map((x: any) => ({
                    id: toNum(x.id),
                    count: toNum(x.count),
                    name: getItemById(toNum(x.id))?.name || `物品 #${toNum(x.id)}`,
                    image: getItemImageById(toNum(x.id)) || '',
                })),
            })),
        };
    }).filter(Boolean);
}

async function getGrowthFundEvents(): Promise<any[]> {
    const reply = await getActivityListReply();
    return growthFundsFromReply(reply);
}

async function getInviteGiftEvents(): Promise<any[]> {
    const reply = await getActivityListReply();
    return inviteGiftsFromReply(reply);
}

async function getEventsData(): Promise<any> {
    const reply = await safe(getActivityListReply, null);
    const events = reply ? taskEventsFromReply(reply) : [];
    const growthFunds = reply ? growthFundsFromReply(reply) : [];
    const inviteEvents = reply ? inviteGiftsFromReply(reply) : [];
    const rewardsMeta = new Map<number, any>();
    for (const event of events) {
        for (const row of [...(event.tasks || []), ...(event.tiers || [])]) {
            for (const reward of row.rewards || []) {
                if (!rewardsMeta.has(reward.id)) {
                    rewardsMeta.set(reward.id, {
                        id: reward.id,
                        name: getItemById(reward.id)?.name || `物品 #${reward.id}`,
                        image: getItemImageById(reward.id) || '',
                    });
                }
            }
        }
    }
    const decorated = events.map((event: any) => ({
        ...event,
        tasks: event.tasks.map((row: any) => ({ ...row, rewards: row.rewards.map((x: any) => ({ ...x, ...rewardsMeta.get(x.id) })) })),
        tiers: event.tiers.map((row: any) => ({ ...row, rewards: row.rewards.map((x: any) => ({ ...x, ...rewardsMeta.get(x.id) })) })),
    }));
    return { events: decorated, growthFunds, inviteEvents };
}

function readCurrencyBalances(bagItems: any[]): { foodCoin: number; coupon: number; goldBean: number; gold: number } {
    let foodCoin = 0;
    let coupon = 0;
    let goldBean = 0;
    let gold = 0;
    for (const item of bagItems) {
        const id = toNum(item?.id);
        const count = toNum(item?.count);
        if (id === 1034) foodCoin += count;
        else if (id === 1002) coupon += count;
        else if (id === 1005) goldBean += count;
        else if (id === 1001) gold += count;
    }
    return { foodCoin, coupon, goldBean, gold };
}

async function getUsableItems(existingBagReply?: any): Promise<any[]> {
    const reply = existingBagReply || await warehouse.getBag();
    const bag = warehouse.getBagItems(reply);
    const useConfig = new Map<number, any>();
    for (const row of list(cfg.getRestaurantItemUseConfigs())) {
        if (String(row.scene || '').includes('餐厅')) useConfig.set(toNum(row.item_id), row);
    }
    return bag.map((item: any) => {
        const id = toNum(item.id);
        const config = useConfig.get(id);
        if (!config) return null;
        return {
            itemId: id,
            count: toNum(item.count),
            name: String(getItemById(id)?.name || cfg.getRestaurantIngredient(id)?.name || `道具 #${id}`),
            image: String(getItemImageById(id) || ''),
            useId: toNum(config.id),
            effect: String(config.effect || ''),
            scene: String(config.scene || ''),
        };
    }).filter(Boolean);
}

async function getOverviewData(): Promise<any> {
    const restaurant = await getRestaurantRaw();
    const created = isRestaurantCreated(restaurant);
    if (!created) {
        const activityReply = await safe(getActivityListReply, null);
        const bagReply = await safe(() => warehouse.getBag(), null);
        const tasksData = await safe(() => tasksService.getTasksData(), { growthTasks: [], dailyTasks: [], otherTasks: [], actives: [] });
        const mallReply = await safe(() => mallService.getMallList(8), null);
        const bagItems = bagReply ? warehouse.getBagItems(bagReply) : [];
        const currencies = readCurrencyBalances(bagItems);
        const taskEvents = activityReply ? taskEventsFromReply(activityReply) : [];
        const growthFunds = activityReply ? growthFundsFromReply(activityReply) : [];
        const inviteEvents = activityReply ? inviteGiftsFromReply(activityReply) : [];
        const claimableEventsCount = taskEvents.reduce((sum, ev) => sum
            + ev.tasks.filter((t: any) => toNum(t.status) === 2).length
            + ev.tiers.filter((t: any) => toNum(t.status) === 2).length, 0)
            + growthFunds.reduce((sum, gf) => sum + gf.tiers.filter((t: any) => t.claimable).length, 0)
            + inviteEvents.reduce((sum, ig) => sum + ig.tiers.filter((t: any) => t.claimable).length, 0);
        const allTasks = [...(tasksData.growthTasks || []), ...(tasksData.dailyTasks || []), ...(tasksData.otherTasks || [])];
        const claimableTasksCount = allTasks.filter((t: any) => t.is_unlocked && !t.is_claimed && toNum(t.total_progress) > 0 && toNum(t.progress) >= toNum(t.total_progress)).length;
        const freeDailyGiftsCount = mallReply ? mallService.freeClaimableGoods(mallReply).length : 0;
        return {
            exists: false,
            status: toNum(restaurant?.status),
            serverTime: getServerTimeSec(),
            currencies,
            cuisines: cfg.cuisines,
            roles: cfg.roles,
            events: taskEvents.length + growthFunds.length + inviteEvents.length,
            claimableEventsCount,
            tasksSummary: {
                total: allTasks.length,
                claimable: claimableTasksCount,
            },
            freeDailyGiftsCount,
        };
    }
    const recipe = await safe(getRecipeRaw, null);
    const employ = await safe(getEmployRaw, null);
    const study = await safe(getStudyRaw, null);
    const activityReply = await safe(getActivityListReply, null);
    const friends = await safe(getFriendsPlain, []);
    const bagReply = await safe(() => warehouse.getBag(), null);
    const tasksData = await safe(() => tasksService.getTasksData(), { growthTasks: [], dailyTasks: [], otherTasks: [], actives: [] });
    const mallReply = await safe(() => mallService.getMallList(8), null);
    const bagItems = bagReply ? warehouse.getBagItems(bagReply) : [];
    const currencies = readCurrencyBalances(bagItems);
    const usableItems = bagReply ? await safe(() => getUsableItems(bagReply), []) : [];
    const taskEvents = activityReply ? taskEventsFromReply(activityReply) : [];
    const growthFunds = activityReply ? growthFundsFromReply(activityReply) : [];
    const inviteEvents = activityReply ? inviteGiftsFromReply(activityReply) : [];
    const claimableEventsCount = taskEvents.reduce((sum, ev) => sum
        + ev.tasks.filter((t: any) => toNum(t.status) === 2).length
        + ev.tiers.filter((t: any) => toNum(t.status) === 2).length, 0)
        + growthFunds.reduce((sum, gf) => sum + gf.tiers.filter((t: any) => t.claimable).length, 0)
        + inviteEvents.reduce((sum, ig) => sum + ig.tiers.filter((t: any) => t.claimable).length, 0);

    const allTasks = [...(tasksData.growthTasks || []), ...(tasksData.dailyTasks || []), ...(tasksData.otherTasks || [])];
    const claimableTasksCount = allTasks.filter((t: any) => t.is_unlocked && !t.is_claimed && toNum(t.total_progress) > 0 && toNum(t.progress) >= toNum(t.total_progress)).length;
    const freeDailyGiftsCount = mallReply ? mallService.freeClaimableGoods(mallReply).length : 0;

    const profile = restaurant.profile || {};
    const level = toNum(profile.level);
    const r = plain('Restaurant', restaurant);
    return {
        exists: true,
        status: toNum(restaurant.status),
        serverTime: getServerTimeSec(),
        restaurant: r,
        currencies,
        profile: {
            name: String(profile.name || ''),
            level,
            exp: toNum(profile.exp),
            nextExp: toNum(cfg.getRestaurantLevelInfo(level + 1)?.exp),
            currentExp: toNum(cfg.getRestaurantLevelInfo(level)?.exp),
            cuisineId: toNum(recipe?.cuisine_id ?? r.cuisine_id),
            cuisineName: cfg.getRestaurantCuisine(toNum(recipe?.cuisine_id ?? r.cuisine_id))?.name || '',
            characterId: toNum(profile.character_id),
            levelInfo: levelInfo(level),
            employeeLimit: toNum(levelInfo(level).employee_limit),
            baseWagePerHour: toNum(levelInfo(level).base_wage_per_hour),
        },
        recipe: recipe ? {
            cuisineId: toNum(recipe.cuisine_id),
            cuisineName: cfg.getRestaurantCuisine(toNum(recipe.cuisine_id))?.name || '',
            research: recipeList(recipe),
            dishes: dishCatalog(recipe),
        } : null,
        employ: employ ? plain('GetEmployOverviewResponse', employ) : null,
        study: study ? plain('GetStudyDispatchesReply', study).records || [] : [],
        events: taskEvents.length + growthFunds.length + inviteEvents.length,
        claimableEventsCount,
        tasksSummary: {
            total: allTasks.length,
            claimable: claimableTasksCount,
        },
        freeDailyGiftsCount,
        usableItemsCount: usableItems.reduce((sum: number, item: any) => sum + toNum(item.count), 0),
        friendsCount: friends.filter((friend: any) => friend.restaurant).length,
        dishes: dishCatalog(recipe || { recipes: {} }),
        staffs: r?.staffs || [],
        roles: cfg.roles,
    };
}

async function getMallData(): Promise<any> {
    const restaurant = await getRestaurantRaw();
    const created = isRestaurantCreated(restaurant);
    const bagReply = await safe(() => warehouse.getBag(), null);
    const currencies = readCurrencyBalances(bagReply ? warehouse.getBagItems(bagReply) : []);
    const overview = await safe(() => mallService.getMallOverview(), { tabs: [] });
    return {
        exists: created,
        currencies,
        tabs: overview.tabs || [],
    };
}

/** 轻量实时订单读取：只进入餐厅场景并调用一次 GetRestaurant，供页面轮询专用，避免每 5 秒拉整套概览的十余个 RPC。 */
async function getOrdersData(): Promise<any> {
    await holdSceneForViewing().catch(() => null);
    const data = await inScene(async () => {
        const restaurant = await getRestaurantRaw();
        if (!restaurant) return { exists: false, status: 0, serverTime: getServerTimeSec(), open_orders: [] };
        const plainRestaurant = plain('Restaurant', restaurant);
        return {
            exists: isRestaurantCreated(restaurant),
            status: toNum(restaurant.status),
            serverTime: getServerTimeSec(),
            open_orders: plainRestaurant?.open_orders || [],
        };
    });
    if (data && typeof data === 'object') data.sceneHold = getViewHoldStatus();
    return data;
}

async function getPage(page: string): Promise<any> {
    // 打开概览页时停留在餐厅场景迎客；前端轻量轮询会续期，关闭页面约 75 秒后自动回农场场景。
    if (page === 'overview') await holdSceneForViewing().catch(() => null);
    const data = await inScene(async () => {
        switch (page) {
            case 'overview': return getOverviewData();
            case 'recipes': return getRecipesData();
            case 'staff': return getStaffData();
            case 'build': return getBuildData();
            case 'study': return getStudyData();
            case 'events': return getEventsData();
            case 'mall': return getMallData();
            case 'items': return { items: await getUsableItems() };
            case 'tasks': {
                const tasksData = await tasksService.getTasksData();
                const mallReply = await safe(() => mallService.getMallList(8), null);
                return {
                    ...tasksData,
                    freeDailyGifts: mallReply ? mallService.freeClaimableGoods(mallReply).map((g: any) => ({
                        goodsId: toNum(g.goods_id),
                        name: String(g.name || `礼包 #${toNum(g.goods_id)}`),
                    })) : [],
                };
            }
            default: throw Object.assign(new Error('未知餐厅页面'), { code: 'INVALID_PAGE' });
        }
    });
    if (data && typeof data === 'object') data.sceneHold = getViewHoldStatus();
    return data;
}

/**
 * 读取餐厅场景（global_scene_id=3）里的道具/货币余额，读不到时回退农场背包。
 * 美食金币(1034)、厨师券(1036)等属于餐厅场景背包，只看农场背包会误判为 0。
 */
async function getRestaurantItemBalance(itemId: number): Promise<number> {
    const targetId = toNum(itemId);
    if (!targetId) return 0;
    try {
        const reply: any = await rpc('bag', { global_scene_id: 3 });
        const all = [
            ...(Array.isArray(reply?.virtual_items) ? reply.virtual_items : []),
            ...(Array.isArray(reply?.physical_items) ? reply.physical_items : []),
        ];
        const matched = all.filter((item: any) => toNum(item?.id ?? item?.item_id) === targetId);
        if (matched.length) return matched.reduce((sum: number, item: any) => sum + toNum(item?.count), 0);
    } catch {}
    try {
        const bag = await warehouse.getBag();
        return warehouse.getBagItems(bag)
            .filter((item: any) => toNum(item.id) === targetId)
            .reduce((sum: number, item: any) => sum + toNum(item.count), 0);
    } catch {
        return 0;
    }
}

module.exports = {
    isRestaurantCreated,
    getRestaurantItemBalance,
    getRestaurantRaw, getRecipeRaw, getEmployRaw, getStudyRaw, getStaffCandidatesRaw,
    getBuilderRaw, getActivityTaskEvents, getFriendsRaw, getFriendsPlain,
    getOverviewData, getRecipesData, getStaffData, getBuildData, getStudyData, getEventsData, getUsableItems, getPage, getOrdersData, getGrowthFundEvents, getInviteGiftEvents,
    flattenActivityGroups, taskEventsFromReply, decorateDish, recipeList, plain, list, ms, toNum, cfg, errText,
};
