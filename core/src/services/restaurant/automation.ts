export {};

const { getAutomation } = require('../../models/store');
const { toNum, log } = require('../../utils/utils');
const { inScene, rpcActivity } = require('./transport');
const { execute, executeActivity } = require('./actions');
const service = require('./service');
const warehouse = require('../warehouse');
const cfg = require('../../config/restaurantConfig');
const tasks = require('./tasks');
const mall = require('./mall');

let nextCheckAt = 0;
let lastRunAt = 0;
let busyUntil = 0;
let lastBusyLogAt = 0;
const blockedResearch = new Map<number, number>();
const studyBlocked = new Map<number, number>();

const SWITCH_KEYS = [
    'restaurant_auto_orders',
    'restaurant_auto_restock',
    'restaurant_auto_research',
    'restaurant_auto_study',
    'restaurant_auto_staff_claim',
    'restaurant_auto_hire',
    'restaurant_auto_use_takeout',
    'restaurant_event_claim',
    'restaurant_auto_tasks',
    'restaurant_auto_daily_gift',
    'restaurant_auto_build',
    'restaurant_auto_skin',
];

function isBusyError(error: any): boolean {
    const text = String(error?.code || error?.message || error || '');
    return text.includes('1020002') || text.includes('网络繁忙');
}

function noteBusy(label: string): void {
    const now = Date.now();
    busyUntil = Math.max(busyUntil, now + 30_000);
    if (now - lastBusyLogAt >= 30_000) {
        lastBusyLogAt = now;
        log('餐厅', `${label}触发服务器繁忙（1020002），已暂停餐厅巡查 30 秒`, { module: 'restaurant', event: 'restaurant_busy', result: 'warn' });
    }
}

function getCheckIntervalMs(auto: any): number {
    const rawSec = Number(auto?.restaurant_check_seconds);
    if (Number.isFinite(rawSec) && rawSec > 0) {
        return Math.max(30, Math.min(3600, Math.round(rawSec))) * 1000;
    }
    const legacyMin = Number(auto?.restaurant_check_minutes);
    const sec = Number.isFinite(legacyMin) && legacyMin > 0 ? Math.round(legacyMin * 60) : 300;
    return Math.max(30, Math.min(3600, sec)) * 1000;
}

function enabled(key: string): boolean {
    const auto: any = getAutomation();
    return auto?.[key] === true;
}

function getRoutineState(): { doneToday: boolean; nextCheckAt: number } {
    const auto: any = getAutomation();
    const any = SWITCH_KEYS.some(key => auto?.[key] === true);
    return { doneToday: !any, nextCheckAt };
}

function resetSchedule(): void {
    nextCheckAt = 0;
    busyUntil = 0;
    lastBusyLogAt = 0;
    blockedResearch.clear();
    studyBlocked.clear();
}

function getPatrolStatus(deferredUntil: number = 0): { enabled: boolean; nextCheckAt: number; lastRunAt: number } {
    const state = getRoutineState();
    return {
        enabled: !state.doneToday,
        nextCheckAt: state.doneToday ? 0 : Math.max(state.nextCheckAt, deferredUntil),
        lastRunAt,
    };
}

function nextRunAt(): number {
    if (getRoutineState().doneToday) return Number.POSITIVE_INFINITY;
    return nextCheckAt || 0;
}

function noteError(label: string, error: any): void {
    if (isBusyError(error)) {
        noteBusy(label);
        return;
    }
    log('餐厅', `${label}失败：${error?.message || error}`, { module: 'restaurant', event: label, result: 'error' });
}

function orderWork(restaurant: any) {
    const now = Date.now();
    const open = restaurant?.open_orders || [];
    const orders = open
        .filter((row: any) => toNum(row.order_id) === 0 && toNum(row.place_id) > 0 && toNum(row.client_order_id) > 0)
        .map((row: any) => ({ place_id: toNum(row.place_id), client_order_id: toNum(row.client_order_id) }));
    const checkouts = open
        .filter((row: any) => {
            const id = toNum(row.order_id);
            const checkoutAt = toNum(row.checkout_at_ms);
            return id > 0 && checkoutAt > 0 && checkoutAt <= now + 1000;
        })
        .map((row: any) => toNum(row.order_id));
    return { orders, checkouts };
}

async function autoOrders(restaurant: any): Promise<number> {
    const work = orderWork(restaurant);
    if (!work.orders.length && !work.checkouts.length) return 0;
    await execute('processOrders', { orders: work.orders, checkoutOrderIds: work.checkouts, timestamp: Date.now() });
    return work.orders.length + work.checkouts.length;
}

async function autoRestock(restaurant: any, thresholdPercent: number): Promise<number> {
    const slots = [...(restaurant?.dish_slots?.main_slot || []), ...(restaurant?.dish_slots?.side_slot || [])];
    let count = 0;
    for (const slot of slots) {
        if (!slot || slot.unlocked === false || toNum(slot.dish_id) <= 0 || toNum(slot.slot_id) <= 0) continue;
        const capacity = toNum(slot.capacity);
        const remaining = toNum(slot.remaining);
        if (capacity <= 0 || remaining > Math.ceil(capacity * thresholdPercent / 100)) continue;
        const need = Math.max(1, capacity - remaining);
        try {
            await execute('restockDish', { slotId: toNum(slot.slot_id), dishId: toNum(slot.dish_id), count: need });
            count++;
        } catch (error) {
            noteError('补货', error);
        }
    }
    return count;
}

async function autoResearch(): Promise<string> {
    const overview = await service.getRecipeRaw();
    const recipes = service.recipeList(overview);
    const now = Date.now();
    let balance = 0;
    try {
        const bag = await warehouse.getBag();
        for (const item of warehouse.getBagItems(bag)) if (toNum(item.id) === 1034) balance += toNum(item.count);
    } catch {}
    for (const row of recipes) {
        if (toNum(row.recipe_state) !== 1) continue;
        const dishId = toNum(row.dish_id);
        if ((blockedResearch.get(dishId) || 0) > now) continue;
        const dish = cfg.getRestaurantDish(dishId);
        if (!dish) continue;
        const costs = cfg.parseRestaurantCosts(dish.research_cost);
        const cost = costs.find((entry: any) => entry.id === 1034)?.count || 0;
        if (cost > balance) continue;
        try {
            const reply = await execute('researchRecipe', { dishId });
            const state = toNum(reply?.recipe?.recipe_state);
            if (state === 4) {
                log('餐厅', `开始研发 ${dish.name}`, { module: 'restaurant', event: 'restaurant_research', result: 'ok' });
                return dish.name;
            }
        } catch (error) {
            blockedResearch.set(dishId, now + 10 * 60_000);
            noteError('研发', error);
        }
    }
    return '';
}

async function autoStudy(): Promise<string> {
    const dispatchReply = await execute('getStudyDispatches');
    const records = Array.isArray(dispatchReply?.records) ? dispatchReply.records : [];
    if (records.some((row: any) => toNum(row.state) === 1)) return '';
    const done = records.find((row: any) => toNum(row.state) === 2);
    if (done) {
        try { await execute('payStudyTuition', { dispatchId: done.dispatch_id }); } catch {}
        try { await execute('recallStudy', { dispatchId: done.dispatch_id }); } catch {}
        return '完成偷师';
    }
    const now = Date.now();
    const friends = await service.getFriendsPlain();
    for (const friend of friends) {
        if (!friend?.restaurant?.study?.can_study) continue;
        const hostGid = toNum(friend.gid);
        if (!hostGid || (studyBlocked.get(hostGid) || 0) > now) continue;
        try {
            const reply = await execute('getStudyCandidates', { hostGid, hostType: 0 });
            const candidates = (Array.isArray(reply?.candidates) ? reply.candidates : [])
                .filter((row: any) => toNum(row.dish_id) > 0 && toNum(row.total_proficiency) < toNum(row.proficiency_cap))
                .sort((a: any, b: any) => (toNum(b.proficiency_cap) - toNum(b.total_proficiency)) - (toNum(a.proficiency_cap) - toNum(a.total_proficiency)));
            const candidate = candidates[0];
            if (!candidate) continue;
            await execute('dispatchStudy', { hostGid, dishId: toNum(candidate.dish_id), hostType: 0 });
            const dish = cfg.getRestaurantDish(toNum(candidate.dish_id));
            log('餐厅', `开始偷师 ${dish?.name || candidate.dish_id}（${friend.name || hostGid}）`, { module: 'restaurant', event: 'restaurant_study', result: 'ok' });
            return dish?.name || String(candidate.dish_id);
        } catch (error) {
            if (isBusyError(error)) {
                noteBusy('偷师');
                return '';
            }
            studyBlocked.set(hostGid, now + 10 * 60_000);
            noteError('偷师', error);
        }
    }
    return '';
}

async function autoStaffClaim(): Promise<number> {
    const reply = await execute('getEmployOverview');
    const active = reply?.employee_state?.active || [];
    const ids = active
        .filter((row: any) => toNum(row.status) === 2 && toNum(row.employment_id) > 0)
        .map((row: any) => toNum(row.employment_id));
    if (!ids.length) return 0;
    await execute('claimWage', { employmentIds: ids });
    return ids.length;
}

function chooseJob(overview: any): number {
    const staffs = overview?.employer_state?.staffs || [];
    for (const job of [1, 2, 3]) {
        const quota = (overview?.employer_state?.quotas || []).find((row: any) => toNum(row.job) === job);
        const current = staffs.filter((row: any) => toNum(row.job) === job).length;
        if (!quota || current < toNum(quota.max)) return job;
    }
    return 1;
}

async function autoHire(): Promise<number> {
    const overview = await execute('getEmployOverview');
    const worker = overview?.employer_state || {};
    const staffs = worker.staffs || [];
    if (toNum(worker.max_staffs) > 0 && staffs.length >= toNum(worker.max_staffs)) return 0;
    const reply = await execute('getStaffCandidates', {});
    const candidates = Array.isArray(reply?.candidates) ? reply.candidates : [];
    const available = candidates.filter((row: any) => toNum(row.state) === 1 && toNum(row.target?.gid) > 0 && (row.hire_costs || []).length);
    const candidate = available.find((row: any) => toNum(row.target?.source) === 2) || available[0];
    if (!candidate) return 0;
    const target = {
        source: toNum(candidate.target?.source) || 1,
        target_id: toNum(candidate.target.gid),
        tier_id: toNum(candidate.hire_costs[0].tier_id),
        job: chooseJob(overview),
        ark_token: '',
        cfg_id: toNum(candidate.cfg_id),
    };
    await execute('hireStaff', { targets: [target] });
    return 1;
}

async function autoUseTakeout(): Promise<number> {
    const items = await service.getUsableItems();
    let used = 0;
    for (const usable of items) {
        if (usable.effect !== '餐厅外卖' || toNum(usable.count) <= 0) continue;
        try {
            await execute('useItem', { itemId: usable.itemId, count: toNum(usable.count) });
            used++;
        } catch (error) {
            noteError('使用外卖道具', error);
        }
    }
    return used;
}

async function getItemBalance(itemId: number): Promise<number> {
    try {
        const bag = await warehouse.getBag();
        return warehouse.getBagItems(bag)
            .filter((item: any) => toNum(item.id) === itemId)
            .reduce((sum: number, item: any) => sum + toNum(item.count), 0);
    } catch {
        return 0;
    }
}

function conditionMet(cond: string | undefined, level: number, decorLevel: number): boolean {
    const parsed = cfg.parseRestaurantCondition(cond);
    return (!parsed.restaurantLevel || level >= parsed.restaurantLevel)
        && (!parsed.decorLevel || decorLevel >= parsed.decorLevel);
}

async function autoSkin(): Promise<number> {
    const result = await execute('autoEquipBestSkins');
    const count = toNum(result?.updatedCount);
    if (count > 0) {
        log('餐厅', `自动装备最高分家具皮肤 ×${count}（+${toNum(result?.scoreGain)} 装修分）`, { module: 'restaurant', event: 'restaurant_skin', result: 'ok' });
    }
    return count;
}

async function autoBuild(restaurant: any): Promise<number> {
    try {
        const placed = await execute('autoPlaceTables');
        if (toNum(placed?.placedCount) > 0) {
            log('餐厅', `自动摆放空闲桌椅 ×${toNum(placed.placedCount)}`, { module: 'restaurant', event: 'restaurant_build', result: 'ok' });
            return toNum(placed.placedCount);
        }
    } catch {}
    const level = toNum(restaurant?.profile?.level);
    const decorLevel = toNum(restaurant?.score?.decor_level);
    const balance = await getItemBalance(1034);
    const expansion = restaurant?.expansion || {};
    const nextExpansion = cfg.getRestaurantExpansion(toNum(expansion.count) + 1);
    if (nextExpansion && conditionMet(nextExpansion.conds, level, decorLevel)) {
        const cost = cfg.parseRestaurantCosts(nextExpansion.items).find((row: any) => row.id === 1034)?.count || 0;
        if (cost <= balance) {
            const size = Math.max(1, toNum(nextExpansion.size) || 1);
            for (const cells of [{ xCells: size, yCells: 0 }, { xCells: 0, yCells: size }]) {
                try {
                    await execute('expandLayout', cells);
                    log('餐厅', `自动扩建餐厅 ×${size}`, { module: 'restaurant', event: 'restaurant_build', result: 'ok' });
                    return 1;
                } catch {}
            }
        }
    }
    const furnitures = Array.isArray(restaurant?.layout?.furnitures) ? restaurant.layout.furnitures : [];
    for (const item of furnitures) {
        const config = cfg.getRestaurantFurniture(toNum(item.item_id));
        if (!config) continue;
        const currentLevel = toNum(item.level) || 1;
        const nextLevel = currentLevel + 1;
        if (!cfg.getRestaurantFurnitureLevel(config.furniture_type, nextLevel)) continue;
        const sameType = furnitures.filter((other: any) => cfg.getRestaurantFurniture(toNum(other.item_id))?.furniture_type === config.furniture_type);
        const upgraded = sameType.filter((other: any) => toNum(other.level) >= nextLevel).length;
        const needs = cfg.getRestaurantFurnitureUpgradeNeeds(config.furniture_type, nextLevel);
        const need = needs.find((row: any) => toNum(row.count) === upgraded + 1) || needs[upgraded] || needs[0];
        if (!need || !conditionMet(need.cond, level, decorLevel)) continue;
        const cost = cfg.parseRestaurantCosts(need.items_need).find((row: any) => row.id === 1034)?.count || 0;
        if (cost > balance) continue;
        try {
            await execute('upgradeFurniture', { instanceId: toNum(item.instance_id) });
            log('餐厅', `自动升级家具 ${config.furniture_type} Lv.${currentLevel}→${nextLevel}`, { module: 'restaurant', event: 'restaurant_build', result: 'ok' });
            return 1;
        } catch {}
    }
    return 0;
}

async function claimGrowthFunds(): Promise<number> {
    const reply = await rpcActivity('List', 'ActivityListRequest', 'ActivityListReply', { game_scene_id: 3 });
    const groups = service.flattenActivityGroups(reply?.activities || []);
    let total = 0;
    for (const group of groups) {
        const fund = group?.growth_fund;
        const id = toNum(group?.activity?.activity_id);
        if (!fund || !id) continue;
        for (const tier of fund.tiers || []) {
            const state = toNum(tier?.state);
            if (!(tier?.claimable === true || state === 2)) continue;
            try {
                await rpcActivity('Operate', 'OperateRequest', 'OperateReply', {
                    id,
                    cmd: 76,
                    growth_fund_claim: { tier_id: toNum(tier.tier_id) },
                });
                total++;
            } catch (error) {
                noteError('成长基金领奖', error);
            }
        }
    }
    return total;
}

async function claimInviteGifts(): Promise<number> {
    const reply = await rpcActivity('List', 'ActivityListRequest', 'ActivityListReply', { game_scene_id: 3 });
    const groups = service.flattenActivityGroups(reply?.activities || []);
    let total = 0;
    for (const group of groups) {
        const gift = group?.invite_gift;
        const id = toNum(group?.activity?.activity_id);
        if (!gift || !id) continue;
        const tierIds = (gift.tiers || [])
            .filter((tier: any) => toNum(tier?.status) === 1)
            .map((tier: any) => toNum(tier.tier_id))
            .filter(Boolean);
        if (!tierIds.length) continue;
        try {
            await rpcActivity('Operate', 'OperateRequest', 'OperateReply', {
                id,
                cmd: 110,
                invite_gift_claim_all: { tier_ids: tierIds },
            });
            total += tierIds.length;
        } catch (error) {
            noteError('餐厅相聚领奖', error);
        }
    }
    return total;
}

async function claimEventsManual(): Promise<number> {
    return inScene(() => claimEvents());
}

async function claimEvents(): Promise<number> {
    let total = 0;
    const attempted = new Set<string>();
    for (let pass = 0; pass < 5; pass++) {
        const events = await service.getActivityTaskEvents();
        let claimed = 0;
        for (const event of events) {
            if (!event?.id) continue;
            for (const task of event.tasks || []) {
                if (toNum(task.status) !== 2) continue;
                const key = `${event.id}:task:${task.taskId}`;
                if (attempted.has(key)) continue;
                attempted.add(key);
                try {
                    await executeActivity('Operate', { id: event.id, cmd: 82, task_claim: { task_id: task.taskId } });
                    total++;
                    claimed++;
                } catch (error) {
                    noteError('活动任务领奖', error);
                }
            }
            for (const tier of event.tiers || []) {
                if (toNum(tier.status) !== 2) continue;
                const key = `${event.id}:tier:${tier.tierId}`;
                if (attempted.has(key)) continue;
                attempted.add(key);
                try {
                    await executeActivity('Operate', { id: event.id, cmd: 83, task_tier_claim: { tier_id: tier.tierId } });
                    total++;
                    claimed++;
                } catch (error) {
                    noteError('活动档位领奖', error);
                }
            }
        }
        if (!claimed) break;
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    try { total += await claimGrowthFunds(); } catch (error) { noteError('成长基金领奖', error); }
    try { total += await claimInviteGifts(); } catch (error) { noteError('餐厅相聚领奖', error); }
    return total;
}

async function run(): Promise<void> {
    if (getRoutineState().doneToday) return;
    const now = Date.now();
    if (busyUntil > now) {
        nextCheckAt = busyUntil;
        return;
    }
    const auto: any = getAutomation();
    nextCheckAt = now + getCheckIntervalMs(auto);
    lastRunAt = now;
    try {
        await inScene(async (sceneRestaurant) => {
            const restaurant = sceneRestaurant || await execute('getRestaurant').then((reply: any) => reply?.restaurant || null);
            if (!service.isRestaurantCreated(restaurant)) return;
            const actions: string[] = [];
            if (enabled('restaurant_auto_orders')) {
                try { const n = await autoOrders(restaurant); if (n) actions.push(`上菜/结账${n}`); } catch (error) { noteError('上菜', error); }
            }
            if (busyUntil > Date.now()) { nextCheckAt = busyUntil; return; }
            if (enabled('restaurant_auto_restock')) {
                try { const n = await autoRestock(restaurant, Number(auto?.restaurant_restock_threshold_percent) || 20); if (n) actions.push(`补货${n}`); } catch (error) { noteError('补货', error); }
            }
            if (enabled('restaurant_auto_research')) {
                try { const n = await autoResearch(); if (n) actions.push(`研发${n}`); } catch (error) { noteError('研发', error); }
            }
            if (enabled('restaurant_auto_study')) {
                try { const n = await autoStudy(); if (n) actions.push(`偷师${n}`); } catch (error) { noteError('偷师', error); }
            }
            if (enabled('restaurant_auto_staff_claim')) {
                try { const n = await autoStaffClaim(); if (n) actions.push(`领工资${n}`); } catch (error) { noteError('员工工资', error); }
            }
            if (enabled('restaurant_auto_hire')) {
                try { const n = await autoHire(); if (n) actions.push(`雇佣${n}`); } catch (error) { noteError('雇佣', error); }
            }
            if (enabled('restaurant_auto_use_takeout')) {
                try { const n = await autoUseTakeout(); if (n) actions.push(`使用外卖${n}`); } catch (error) { noteError('使用外卖', error); }
            }
            if (enabled('restaurant_event_claim')) {
                try { const n = await claimEvents(); if (n) actions.push(`活动领奖${n}`); } catch (error) { noteError('活动领奖', error); }
            }
            if (enabled('restaurant_auto_tasks')) {
                try { const n = await tasks.claimAll(); if (n) actions.push(`任务领奖${n}`); } catch (error) { noteError('任务领奖', error); }
            }
            if (enabled('restaurant_auto_daily_gift')) {
                try { const n = await mall.claimDailyGift(); if (n) actions.push(`每日礼包${n}`); } catch (error) { noteError('每日礼包', error); }
            }
            if (enabled('restaurant_auto_build')) {
                try { const n = await autoBuild(restaurant); if (n) actions.push(`装修推进${n}`); } catch (error) { noteError('自动装修', error); }
            }
            if (enabled('restaurant_auto_skin')) {
                try { const n = await autoSkin(); if (n) actions.push(`装备皮肤${n}`); } catch (error) { noteError('自动皮肤', error); }
            }
            if (actions.length) log('餐厅', `自动处理：${actions.join('，')}`, { module: 'restaurant', event: 'restaurant_auto', result: 'ok' });
        });
    } catch (error: any) {
        if (error?.code === 'RESTAURANT_LOCKED') {
            nextCheckAt = Date.now() + 30 * 60_000;
            return;
        }
        noteError('自动巡查', error);
        if (busyUntil > Date.now()) nextCheckAt = busyUntil;
    }
}

module.exports = { getRoutineState, resetSchedule, getPatrolStatus, nextRunAt, run, claimEvents, claimEventsManual, getCheckIntervalMs, SWITCH_KEYS };
