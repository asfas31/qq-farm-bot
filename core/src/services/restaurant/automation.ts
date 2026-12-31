export {};

const { getAutomation } = require('../../models/store');
const { toNum, log, getServerTimeSec, getSystemClockMinutes, getSystemDateKey } = require('../../utils/utils');
const { inScene, rpcActivity, withFriendRestaurant } = require('./transport');
const { execute, executeActivity } = require('./actions');
const { restaurantQuietMinutesRemaining } = require('../../config/restaurant-automation');
const service = require('./service');
const warehouse = require('../warehouse');
const cfg = require('../../config/restaurantConfig');
const tasks = require('./tasks');
const mall = require('./mall');

let nextCheckAt = 0;
let lastRunAt = 0;
let busyUntil = 0;
let lastBusyLogAt = 0;
let lastOwnActionAt = 0;
let lastStudyActionAt = 0;
// 自动购买外卖（80041/80042/80043）的每日额度计数与失败冷却
let takeoutBuyDate = '';
let takeoutBuyCounts: Record<string, number> = {};
const takeoutBuyBlockedUntil = new Map<string, number>();
const blockedResearch = new Map<number, number>();
const blockedSpeedResearch = new Map<number, number>();
const studyBlocked = new Map<number, number>();
// 菜品试配进度：每道菜记住当前候选组合与每个位置已试过的食材，避免每次巡查从同一组合重试
const researchTrials = new Map<number, { guess: number[], tried: Array<Set<number>> }>();
// 功能未解锁（员工/装修等）时暂停对应动作一段时间，避免每轮巡查都撞锁并刷警告日志
const featureBlockedUntil = new Map<string, number>();
// 好友餐厅互动失败冷却（按好友 gid），避免单个好友异常反复重试
const friendInteractBlocked = new Map<number, number>();

const SWITCH_KEYS = [
    'restaurant_auto_orders',
    'restaurant_auto_restock',
    'restaurant_auto_research',
    'restaurant_auto_speed_research',
    'restaurant_auto_study',
    'restaurant_auto_staff_claim',
    'restaurant_auto_hire',
    'restaurant_auto_trust_check',
    'restaurant_auto_buy_takeout',
    'restaurant_auto_use_takeout',
    'restaurant_auto_clean_social',
    'restaurant_auto_friend_interact',
    'restaurant_event_claim',
    'restaurant_auto_tasks',
    'restaurant_auto_daily_gift',
    'restaurant_auto_share',
    'restaurant_auto_build',
    'restaurant_auto_skin',
];

function isBusyError(error: any): boolean {
    const text = String(error?.code || error?.message || error || '');
    return text.includes('1020002') || text.includes('网络繁忙');
}

/** 玩法尚未解锁（员工功能未解锁 / 装修功能未解锁）——不是异常，跳过并冷却即可。 */
function isLockedError(error: any): boolean {
    const text = String(error?.code || error?.message || error || '');
    return text.includes('1054347') || text.includes('员工功能未解锁')
        || text.includes('1054428') || text.includes('装修功能未解锁');
}

/** 玩法/功能尚未开启（如低等级餐厅 RestockDish 报 1000026 功能未开启）。 */
function isNotOpenError(error: any): boolean {
    const text = String(error?.code || error?.message || error || '');
    return text.includes('1000026') || text.includes('功能未开启');
}

function isFeatureBlocked(key: string): boolean {
    return (featureBlockedUntil.get(key) || 0) > Date.now();
}

function blockFeature(key: string, message: string, minutes: number = 30): void {
    const until = Date.now() + Math.max(1, minutes) * 60_000;
    const prev = featureBlockedUntil.get(key) || 0;
    featureBlockedUntil.set(key, until);
    if (prev <= Date.now()) {
        log('餐厅', `${message}（${Math.max(1, minutes)} 分钟后重试）`, { module: 'restaurant', event: 'restaurant_locked', result: 'warn' });
    }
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

/** 餐厅安静时段（默认 01:00–07:30，可跨午夜）：返回安静结束的时间戳，不在安静时段返回 0。 */
function quietUntil(auto: any, now: number): number {
    if (!auto?.restaurant_quiet_enabled) return 0;
    const serverSeconds = getServerTimeSec();
    const remaining = restaurantQuietMinutesRemaining(
        auto?.restaurant_quiet_start || '01:00',
        auto?.restaurant_quiet_end || '07:30',
        getSystemClockMinutes(serverSeconds * 1000),
    );
    if (remaining <= 0) return 0;
    if (!Number.isFinite(remaining)) return now + 24 * 60 * 60_000;
    return now + remaining * 60_000 - (serverSeconds % 60) * 1000;
}

/** 自家动作间隔（秒，0–60）：避免连续 RPC 压满网关；0 表示不额外等待。 */
function getActionDelayMs(auto: any): number {
    const sec = Number(auto?.restaurant_action_delay_seconds);
    return Number.isFinite(sec) && sec > 0 ? Math.min(60, Math.floor(sec)) * 1000 : 0;
}

/** 偷师/好友互动动作间隔（秒，0–300）。 */
function getStudyDelayMs(auto: any): number {
    const sec = Number(auto?.restaurant_study_delay_seconds);
    return Number.isFinite(sec) && sec > 0 ? Math.min(300, Math.floor(sec)) * 1000 : 0;
}

async function waitOwnDelay(delayMs: number): Promise<void> {
    if (delayMs <= 0) return;
    const wait = lastOwnActionAt + delayMs - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    lastOwnActionAt = Date.now();
}

async function waitStudyDelay(delayMs: number): Promise<void> {
    if (delayMs <= 0) return;
    const wait = lastStudyActionAt + delayMs - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    lastStudyActionAt = Date.now();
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
    lastOwnActionAt = 0;
    lastStudyActionAt = 0;
    takeoutBuyDate = '';
    takeoutBuyCounts = {};
    takeoutBuyBlockedUntil.clear();
    blockedResearch.clear();
    studyBlocked.clear();
    friendInteractBlocked.clear();
    if (typeof mall.resetShareGiftState === 'function') mall.resetShareGiftState();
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
    if (isFeatureBlocked('restock')) return 0;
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
            if (isNotOpenError(error)) { blockFeature('restock', '菜品补货功能暂未开启，暂停自动补货', 10); return count; }
            if (isBusyError(error)) { noteBusy('补货'); return count; }
            noteError('补货', error);
        }
    }
    return count;
}

function parseResearchCandidates(dish: any): number[] {
    return String(dish?.candidate_ingredients || '')
        .split(/[;，,|]/)
        .map(part => Number(String(part).trim()))
        .filter(id => Number.isInteger(id) && id > 0);
}

function revealedResearchIds(row: any): number[] {
    const ids = row?.trial_progress?.ingredient_ids;
    return (Array.isArray(ids) ? ids : []).map((id: any) => toNum(id)).filter((id: number) => id > 0);
}

/**
 * 自动研发：服务端要求先「试配」成功才能 ResearchRecipe（直接研发会报 1054208 请先试配成功）。
 * 流程：trial_progress 已揭示的食材 → 否则用候选食材试配，根据回包每个位置的 match 调整组合；
 * 失败次数达到条件（can_reveal）时自动调用 revealRecipe 拿到正确食材再试配，匹配成功后立即研发。
 */
async function autoResearch(): Promise<string> {
    const overview = await service.getRecipeRaw();
    const recipes = service.recipeList(overview);
    const now = Date.now();
    let balance = 0;
    try {
        const bag = await warehouse.getBag();
        for (const item of warehouse.getBagItems(bag)) if (toNum(item.id) === 1034) balance += toNum(item.count);
    } catch {}
    const restaurant = await execute('getRestaurant').then((reply: any) => reply?.restaurant || null).catch(() => null);
    const level = toNum(restaurant?.profile?.level);
    const decorLevel = toNum(restaurant?.score?.decor_level);
    for (const row of recipes) {
        if (toNum(row.recipe_state) !== 1) continue;
        const dishId = toNum(row.dish_id);
        if ((blockedResearch.get(dishId) || 0) > now) continue;
        const dish = cfg.getRestaurantDish(dishId);
        if (!dish) continue;
        if (!conditionMet(dish.cond, level, decorLevel)) continue;
        const costs = cfg.parseRestaurantCosts(dish.research_cost);
        const cost = costs.find((entry: any) => entry.id === 1034)?.count || 0;
        if (cost > balance) continue;
        const candidates = parseResearchCandidates(dish);
        if (!candidates.length) continue;
        const k = Math.min(Math.max(1, toNum(dish.ingredient_count) || 2), candidates.length);
        const trialProgress = row.trial_progress || {};
        let canReveal = !!trialProgress.can_reveal;
        let state = researchTrials.get(dishId);
        if (!state || state.guess.length !== k) {
            const revealed = revealedResearchIds(row);
            state = {
                guess: revealed.length >= k ? revealed.slice(0, k) : candidates.slice(0, k),
                tried: Array.from({ length: k }, () => new Set<number>()),
            };
            researchTrials.set(dishId, state);
        }
        let { guess } = state;
        let matched = false;
        let fatal = false;
        for (let attempt = 0; attempt < 5 && !matched && !fatal; attempt++) {
            let reply: any;
            try {
                reply = await execute('trialRecipe', { dishId, ingredientIds: guess });
            } catch (error) {
                if (isBusyError(error)) { noteBusy('试配'); return ''; }
                if (isLockedError(error)) { blockedResearch.set(dishId, now + 30 * 60_000); return ''; }
                blockedResearch.set(dishId, now + 10 * 60_000);
                noteError('试配', error);
                fatal = true;
                break;
            }
            if (reply?.matched) { matched = true; break; }
            if (reply?.trial_progress?.can_reveal) canReveal = true;
            if (canReveal) {
                let revealed: number[] = [];
                try {
                    const rev = await execute('revealRecipe', { dishId });
                    revealed = (Array.isArray(rev?.ingredient_ids) ? rev.ingredient_ids : []).map((id: any) => toNum(id)).filter((id: number) => id > 0);
                } catch (error) {
                    if (isBusyError(error)) { noteBusy('揭示配方'); return ''; }
                    // 配方已揭示（1054221）等：从最新进度里读已揭示的食材
                    try {
                        const fresh = await service.getRecipeRaw();
                        const freshRow = service.recipeList(fresh).find((item: any) => toNum(item.dish_id) === dishId);
                        revealed = revealedResearchIds(freshRow);
                    } catch {}
                }
                if (revealed.length >= k) {
                    guess = revealed.slice(0, k);
                    state.guess = guess;
                    state.tried = Array.from({ length: k }, () => new Set<number>());
                    canReveal = false;
                    continue;
                }
                blockedResearch.set(dishId, now + 15 * 60_000);
                fatal = true;
                break;
            }
            // 根据每个位置是否匹配，只替换不匹配位置的食材（已试过的组合不重复）
            const slots = Array.isArray(reply?.slots) ? reply.slots : [];
            const used = new Set<number>();
            const nextGuess: number[] = new Array(k).fill(0);
            for (let i = 0; i < k; i++) {
                const cur = guess[i];
                if (slots[i]?.match) { nextGuess[i] = cur; used.add(cur); state.tried[i].add(cur); }
            }
            for (let i = 0; i < k; i++) {
                if (nextGuess[i]) continue;
                state.tried[i].add(guess[i]);
                const next = candidates.find(c => !used.has(c) && !state.tried[i].has(c));
                nextGuess[i] = next || guess[i];
                used.add(nextGuess[i]);
            }
            if (nextGuess.every((value, index) => value === guess[index])) {
                // 所有组合都试完仍未匹配：交给下一轮（届时通常会满足 can_reveal 直接揭示）
                state.tried = Array.from({ length: k }, () => new Set<number>());
                blockedResearch.set(dishId, now + 60_000);
                fatal = true;
                break;
            }
            guess = nextGuess;
            state.guess = guess;
            await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (!matched) continue;
        try {
            const reply = await execute('researchRecipe', { dishId });
            const stateCode = toNum(reply?.recipe?.recipe_state);
            researchTrials.delete(dishId);
            log('餐厅', `开始研发 ${dish.name}${stateCode && stateCode !== 4 ? `（状态 ${stateCode}）` : ''}`, { module: 'restaurant', event: 'restaurant_research', result: 'ok' });
            return dish.name;
        } catch (error) {
            if (isBusyError(error)) { noteBusy('研发'); return ''; }
            blockedResearch.set(dishId, now + 10 * 60_000);
            noteError('研发', error);
        }
    }
    return '';
}

async function autoStudy(studyDelayMs = 0): Promise<string> {
    const dispatchReply = await execute('getStudyDispatches');
    const records = Array.isArray(dispatchReply?.records) ? dispatchReply.records : [];
    if (records.some((row: any) => toNum(row.state) === 1)) return '';
    const done = records.find((row: any) => toNum(row.state) === 2);
    if (done) {
        await waitStudyDelay(studyDelayMs);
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
            await waitStudyDelay(studyDelayMs);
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

/**
 * 自动加速研发：仅对已在研发中且尚未到完成的菜品使用，每次巡查最多用 1 个加速道具，避免一次烧完库存。
 * 加速道具由服务端按 speedUpRecipeResearch 规则扣除，不主动发起新的研发；失败后冷却 30 分钟。
 */
async function autoSpeedResearch(): Promise<string> {
    if (isFeatureBlocked('speed_research')) return '';
    const overview = await service.getRecipeRaw();
    const rows = service.recipeList(overview);
    const now = Date.now();
    for (const row of rows) {
        if (toNum(row?.recipe_state) !== 4) continue;
        const dishId = toNum(row?.dish_id);
        if (!dishId || (blockedSpeedResearch.get(dishId) || 0) > now) continue;
        const endAt = toNum(row?.research_progress?.end_at_ms);
        if (!(endAt > now)) continue;
        try {
            const reply = await execute('speedUpResearch', { dishId, count: 1 });
            const name = cfg.getRestaurantDish(dishId)?.name || String(dishId);
            const costs = (Array.isArray(reply?.costs) ? reply.costs : [])
                .filter((c: any) => toNum(c?.count) > 0)
                .map((c: any) => `${c.id}×${toNum(c.count)}`)
                .join('、');
            log('餐厅', `研发加速：${name}${costs ? `（消耗 ${costs}）` : ''}`, { module: 'restaurant', event: 'restaurant_speed_research', result: 'ok' });
            return name;
        } catch (error: any) {
            if (isBusyError(error)) { noteBusy('研发加速'); return ''; }
            blockedSpeedResearch.set(dishId, now + 30 * 60_000);
            const text = String(error?.message || error || '');
            if (text.includes('不足') || text.includes('未解锁') || text.includes('未开启') || text.includes('上限')) {
                if (!isFeatureBlocked('speed_research')) {
                    featureBlockedUntil.set('speed_research', now + 30 * 60_000);
                    log('餐厅', '研发加速道具不足或暂不可用，30 分钟后重试', { module: 'restaurant', event: 'restaurant_speed_research', result: 'warn' });
                }
            } else {
                noteError('研发加速', error);
            }
            return '';
        }
    }
    return '';
}

/**
 * 自动应答员工信任检查：只回应已由对方发起、尚未选择接收方选项的检查（check_id>0 且 sender_option>0、receiver_option=0）。
 * 按当前检查服务端下发的 outcomes 收益表，为接收方选收益最高的一项；不主动发起检查、不消耗道具。
 */
async function autoTrustCheck(): Promise<number> {
    if (isFeatureBlocked('trust_check')) return 0;
    const overview = await execute('getEmployOverview');
    const active = Array.isArray(overview?.employee_state?.active) ? overview.employee_state.active : [];
    const nowSec = Math.floor(Date.now() / 1000);
    let handled = 0;
    for (const emp of active) {
        const employmentId = toNum(emp?.employment_id);
        if (!employmentId) continue;
        const checks = Array.isArray(emp?.trust_checks) ? emp.trust_checks : [];
        for (const check of checks) {
            const checkId = toNum(check?.check_id);
            if (!checkId) continue;
            if (check?.has_unread_result) {
                try { await execute('trustCheckMarkViewed', { employmentId, checkId }); } catch (error) { if (isBusyError(error)) throw error; }
            }
            const senderOption = toNum(check?.sender_option);
            const receiverOption = toNum(check?.receiver_option);
            if (!senderOption || receiverOption > 0) continue;
            const deadlineAt = toNum(check?.deadline_at);
            if (deadlineAt > 0 && deadlineAt <= nowSec) continue;
            const outcomes = Array.isArray(check?.outcomes) ? check.outcomes : [];
            let bestOption = 0;
            let bestScore = -Infinity;
            for (const outcome of outcomes) {
                if (toNum(outcome?.sender_option) !== senderOption) continue;
                const option = toNum(outcome?.receiver_option);
                if (option <= 0) continue;
                const result = outcome?.result || {};
                const win = toNum(result.receiver_win);
                const lose = toNum(result.receiver_lose);
                const score = (win - lose) * 1_000_000 + win;
                if (score > bestScore) { bestScore = score; bestOption = option; }
            }
            if (!bestOption) continue;
            try {
                await execute('trustCheckDecide', { employmentId, checkId, option: bestOption });
                handled++;
                log('餐厅', `信任检查自动应答：选择选项 ${bestOption}`, { module: 'restaurant', event: 'restaurant_trust_check', result: 'ok' });
            } catch (error: any) {
                if (isBusyError(error)) throw error;
                noteError('信任检查应答', error);
            }
        }
    }
    return handled;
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
    if (isFeatureBlocked('staff')) return 0;
    const overview = await execute('getEmployOverview');
    const worker = overview?.employer_state || {};
    const staffs = worker.staffs || [];
    if (toNum(worker.max_staffs) > 0 && staffs.length >= toNum(worker.max_staffs)) return 0;
    let reply: any;
    try {
        reply = await execute('getStaffCandidates', {});
    } catch (error) {
        if (isLockedError(error)) { blockFeature('staff', '员工功能未解锁，暂停自动雇佣/员工功能'); return 0; }
        throw error;
    }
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

/** 餐厅外卖道具：80041 小份 / 80042 中份 / 80043 大份（无人机外卖）；使用后产生外卖订单。 */
const TAKEOUT_ITEM_IDS = [80043, 80042, 80041];
const TAKEOUT_CURRENCY_VOUCHER = 1036;
const TAKEOUT_CURRENCY_DIAMOND = 1004;
const TAKEOUT_MALL_SLOTS = { gift: 8, limited: 9 } as const;

function clampTakeoutCount(value: unknown): number {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? Math.max(1, Math.min(20, n)) : 1;
}

/**
 * 自动购买餐厅外卖：按「价格货币 + 奖励道具包含外卖 80041/80042/80043」匹配，不依赖商品名。
 * - 礼包商店(8) · 厨神券(1036) → 小份外卖 80041
 * - 礼包商店(8) · 钻石(1004) → 大份(无人机)优先，其次中份、小份
 * - 限时商店(9) · 钻石(1004) → 大份(无人机)优先，其次中份、小份
 * 每日每个货币/商店通道最多买 N 份（restaurant_auto_buy_takeout_count，默认 1，1–20），
 * 余额不足、限购、已下架会安静跳过；出现意外失败时该通道冷却 30 分钟避免刷错误。
 */
async function autoBuyTakeout(auto: any): Promise<string> {
    if (isFeatureBlocked('buy_takeout')) return '';
    const today = getSystemDateKey();
    if (takeoutBuyDate !== today) {
        takeoutBuyDate = today;
        takeoutBuyCounts = {};
    }
    const limitPerChannel = clampTakeoutCount(auto?.restaurant_auto_buy_takeout_count);
    const targets: Array<{ key: string; label: string; slot: number; currency: number; itemIds: number[] }> = [
        { key: 'gift_diamond', label: '礼包商店钻石外卖', slot: TAKEOUT_MALL_SLOTS.gift, currency: TAKEOUT_CURRENCY_DIAMOND, itemIds: [80043, 80042, 80041] },
        { key: 'limited_diamond', label: '限时商店钻石外卖', slot: TAKEOUT_MALL_SLOTS.limited, currency: TAKEOUT_CURRENCY_DIAMOND, itemIds: [80043, 80042, 80041] },
        { key: 'gift_voucher', label: '礼包商店厨神券外卖', slot: TAKEOUT_MALL_SLOTS.gift, currency: TAKEOUT_CURRENCY_VOUCHER, itemIds: [80041] },
    ];
    const slotGoods = new Map<number, any[]>();
    const bought: string[] = [];
    for (const target of targets) {
        const now = Date.now();
        if ((takeoutBuyBlockedUntil.get(target.key) || 0) > now) continue;
        const leftQuota = limitPerChannel - (takeoutBuyCounts[target.key] || 0);
        if (leftQuota <= 0) continue;
        let goods = slotGoods.get(target.slot);
        if (!goods) {
            try {
                const reply = await mall.getMallList(target.slot, false);
                goods = Array.isArray(reply?.goods_list) ? reply.goods_list : [];
                slotGoods.set(target.slot, goods);
            } catch (error: any) {
                takeoutBuyBlockedUntil.set(target.key, now + 30 * 60_000);
                log('餐厅', `${target.label}读取商城失败：${error?.message || error}`, { module: 'restaurant', event: 'restaurant_buy_takeout', result: 'warn' });
                continue;
            }
        }
        const rankOf = (g: any) => {
            const rewards = Array.isArray(g?.reward_items) ? g.reward_items : [];
            const hit = rewards.find((r: any) => target.itemIds.includes(toNum(r?.id)));
            return hit ? target.itemIds.indexOf(toNum(hit.id)) : 99;
        };
        const candidates = goods.filter((g: any) => {
            if (!g || !toNum(g?.goods_id) || g.is_free || g.ad_only) return false;
            if (g.share?.share_only && toNum(g.share?.share_status) !== 2) return false;
            if (g.is_available === false) return false;
            if (toNum(g?.price?.id) !== target.currency || toNum(g?.price?.count) <= 0) return false;
            const limit = g?.purchase_limit;
            const limitCount = toNum(limit?.limit_count);
            if (limitCount > 0 && toNum(limit?.bought_count) >= limitCount) return false;
            const rewards = Array.isArray(g?.reward_items) ? g.reward_items : [];
            return rewards.some((r: any) => target.itemIds.includes(toNum(r?.id)));
        }).sort((a: any, b: any) => rankOf(a) - rankOf(b));
        if (!candidates.length) continue;
        let balance = await service.getRestaurantItemBalance(target.currency);
        let boughtHere = 0;
        for (const g of candidates) {
            const remainingQuota = limitPerChannel - (takeoutBuyCounts[target.key] || 0);
            if (remainingQuota <= 0) break;
            const priceCount = toNum(g?.price?.count);
            if (priceCount <= 0 || balance < priceCount) continue;
            const limit = g?.purchase_limit;
            const limitCount = toNum(limit?.limit_count);
            const limitLeft = limitCount > 0 ? limitCount - toNum(limit?.bought_count) : remainingQuota;
            const times = Math.min(remainingQuota, Math.max(0, limitLeft));
            for (let i = 0; i < times; i++) {
                try {
                    await execute('buyMallGoods', { goodsId: toNum(g.goods_id), count: 1 });
                    balance -= priceCount;
                    takeoutBuyCounts[target.key] = (takeoutBuyCounts[target.key] || 0) + 1;
                    boughtHere++;
                    const reward = (Array.isArray(g.reward_items) ? g.reward_items : []).find((r: any) => target.itemIds.includes(toNum(r?.id)));
                    bought.push(`${g.name || `商品 #${toNum(g.goods_id)}`}${reward && toNum(reward.count) > 1 ? `×${toNum(reward.count)}` : ''}`);
                } catch (error: any) {
                    const text = String(error?.message || error || '');
                    if (text.includes('不足') || text.includes('限购') || text.includes('上限') || text.includes('下架') || text.includes('不可购买') || text.includes('已售')) break;
                    takeoutBuyBlockedUntil.set(target.key, now + 30 * 60_000);
                    noteError('购买外卖', error);
                    break;
                }
                await new Promise(resolve => setTimeout(resolve, 300));
            }
            if (boughtHere > 0) break; // 每次巡查每个通道只买当前优先档位的商品
        }
    }
    if (!bought.length) return '';
    log('餐厅', `自动购买外卖：${bought.join('、')}`, { module: 'restaurant', event: 'restaurant_buy_takeout', result: 'ok' });
    return `购买外卖${bought.length}`;
}

/** 使用仓库里的餐厅外卖道具（80043 大份/无人机 → 80042 中份 → 80041 小份），每种每次巡查使用 1 个，避免一次吞完库存。 */
async function autoUseTakeout(): Promise<number> {
    const items = await service.getUsableItems();
    const takeouts = items
        .filter((usable: any) => usable.effect === '餐厅外卖' && toNum(usable.count) > 0)
        .sort((a: any, b: any) => {
            const ra = TAKEOUT_ITEM_IDS.indexOf(toNum(a.itemId));
            const rb = TAKEOUT_ITEM_IDS.indexOf(toNum(b.itemId));
            return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
        });
    let used = 0;
    for (const usable of takeouts.slice(0, 3)) {
        try {
            await execute('useItem', { itemId: toNum(usable.itemId), count: 1 });
            used++;
            await new Promise(resolve => setTimeout(resolve, 300));
        } catch (error) {
            noteError('使用外卖道具', error);
            break;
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
    if (isFeatureBlocked('build')) return 0;
    let result: any;
    try {
        result = await execute('autoEquipBestSkins');
    } catch (error) {
        if (isLockedError(error)) { blockFeature('build', '装修功能未解锁，暂停自动装修/皮肤'); return 0; }
        throw error;
    }
    const count = toNum(result?.updatedCount);
    if (count > 0) {
        log('餐厅', `自动装备最高分家具皮肤 ×${count}（+${toNum(result?.scoreGain)} 装修分）`, { module: 'restaurant', event: 'restaurant_skin', result: 'ok' });
    }
    return count;
}

async function autoBuild(restaurant: any): Promise<number> {
    if (isFeatureBlocked('build')) return 0;
    try {
        const placed = await execute('autoPlaceTables');
        if (toNum(placed?.placedCount) > 0) {
            log('餐厅', `自动摆放空闲桌椅 ×${toNum(placed?.placedCount)}`, { module: 'restaurant', event: 'restaurant_build', result: 'ok' });
            return toNum(placed?.placedCount);
        }
    } catch (error) {
        if (isLockedError(error)) { blockFeature('build', '装修功能未解锁，暂停自动装修/皮肤'); return 0; }
        if (isBusyError(error)) throw error;
    }
    const level = toNum(restaurant?.profile?.level);
    const decorLevel = toNum(restaurant?.score?.decor_level);
    // 美食金币(1034)存放在餐厅场景背包，优先读场景 3 余额再回退农场背包，避免把余额误判为 0
    const balance = await service.getRestaurantItemBalance(1034);
    const expansion = restaurant?.expansion || {};
    const nextExpansion = cfg.getRestaurantExpansion(toNum(expansion.count) + 1);
    if (nextExpansion && !isFeatureBlocked('expand') && conditionMet(nextExpansion.conds, level, decorLevel)) {
        const cost = cfg.parseRestaurantCosts(nextExpansion.items).find((row: any) => row.id === 1034)?.count || 0;
        if (cost <= balance) {
            const size = Math.max(1, toNum(nextExpansion.size) || 1);
            let expandStopped = false;
            for (const cells of [{ xCells: size, yCells: 0 }, { xCells: 0, yCells: size }]) {
                if (expandStopped) break;
                try {
                    await execute('expandLayout', cells);
                    log('餐厅', `自动扩建餐厅 ×${size}`, { module: 'restaurant', event: 'restaurant_build', result: 'ok' });
                    return 1;
                } catch (error) {
                    if (isBusyError(error)) throw error;
                    const text = String((error as any)?.message || error || '');
                    if (text.includes('1054429') || text.includes('扩建所需餐厅等级不足') || text.includes('等级不足') || isLockedError(error)) {
                        blockFeature('expand', '餐厅等级不足，暂停自动扩建', 360);
                        expandStopped = true;
                        break;
                    }
                    if (text.includes('1054421') || text.includes('扩建方向、步长或目标尺寸不符合当前档位')) {
                        // 方向/步长与当前档位不匹配时，继续试另一个方向只会再触发一次等级错误并刷日志
                        blockFeature('expand', '当前扩建方向或尺寸不符合档位，暂停自动扩建', 360);
                        expandStopped = true;
                        break;
                    }
                    if (isNotOpenError(error)) { blockFeature('expand', '餐厅扩建暂未开放，暂停自动扩建', 360); expandStopped = true; break; }
                }
            }
        }
    }
    const furnitures = Array.isArray(restaurant?.layout?.furnitures) ? restaurant.layout.furnitures : [];
    for (const item of furnitures) {
        if (isFeatureBlocked('upgrade')) break;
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
        } catch (error) {
            if (isLockedError(error)) { blockFeature('build', '装修功能未解锁，暂停自动装修/皮肤'); return 0; }
            if (isBusyError(error)) throw error;
            const text = String((error as any)?.message || error || '');
            if (text.includes('1033002') || text.includes('等级不足')) {
                blockFeature('upgrade', '家具升级等级不足，暂停家具升级', 360);
            } else {
                blockFeature('upgrade', '家具升级失败，暂停家具升级', 60);
            }
            break;
        }
    }
    return 0;
}

/** 清理自己餐厅里的好友互动道具（SocialItem）：餐厅社交页有可清理项时自动清理。 */
async function autoCleanSocial(restaurant: any): Promise<number> {
    const items = Array.isArray(restaurant?.social?.social_items) ? restaurant.social.social_items : [];
    const ids = items.map((row: any) => toNum(row?.instance_id)).filter((id: number) => id > 0);
    if (!ids.length) return 0;
    const reply = await execute('cleanSocialItems', { instanceIds: ids });
    const cleaned = toNum(reply?.cleaned_count) || ids.length;
    log('餐厅', `自动清理餐厅社交物品 ×${cleaned}`, { module: 'restaurant', event: 'restaurant_clean_social', result: 'ok' });
    return cleaned;
}

/**
 * 自动好友餐厅互动：好友餐厅 SocialFriendBrief 标记 can_mooch（可蹭饭）时先通过 visitpb.VisitService.EnterScene/LeaveScene
 * 真正进入好友餐厅再 moochDish（之前只调只读 getRestaurantVisitorView 会被服务端以 1054604“不在对方餐厅内”拒绝）；
 * 标记 can_clean_trash 时读取访客视图里的垃圾 ID 并帮好友清理（读不到视图时退回空列表由服务端清理全部垃圾）。
 * 每个好友失败后冷却 30 分钟（非双向好友冷却 6 小时），每轮最多各处理 12 次并间隔 300ms。
 */
async function autoFriendInteract(studyDelayMs = 0): Promise<string> {
    if (isFeatureBlocked('friends')) return '';
    const friends = await service.getFriendsPlain();
    const now = Date.now();
    let mooch = 0;
    let clean = 0;
    for (const friend of friends) {
        if (busyUntil > Date.now()) break;
        const social = friend?.restaurant?.social;
        const gid = toNum(friend?.gid);
        if (!social || !gid) continue;
        if ((friendInteractBlocked.get(gid) || 0) > now) continue;
        const doMooch = !!social.can_mooch && mooch < 12;
        const doClean = !!social.can_clean_trash && clean < 12;
        if (!doMooch && !doClean) continue;
        try {
            await waitStudyDelay(studyDelayMs);
            await withFriendRestaurant(gid, 0, async () => {
                if (doMooch) {
                    await execute('moochDish', { hostGid: gid });
                    mooch++;
                    if (doClean) await new Promise(resolve => setTimeout(resolve, 300));
                }
                if (doClean) {
                    let trashIds: number[] = [];
                    try {
                        const view: any = await execute('getVisitorView', { hostGid: gid, hostType: 0 });
                        const trashes = Array.isArray(view?.restaurant?.social?.trashes)
                            ? view.restaurant.social.trashes
                            : (Array.isArray(view?.social?.trashes) ? view.social.trashes : []);
                        trashIds = trashes.map((t: any) => toNum(t?.trash_id)).filter((id: number) => id > 0);
                    } catch {}
                    await execute('cleanTrash', { hostGid: gid, trashIds });
                    clean++;
                }
            });
            await new Promise(resolve => setTimeout(resolve, 300));
        } catch (error) {
            if (isBusyError(error)) { noteBusy('好友餐厅互动'); break; }
            const text = String((error as any)?.message || error || '');
            if (text.includes('1054102') || text.includes('非双向好友') || text.includes('已拉黑')) {
                friendInteractBlocked.set(gid, now + 6 * 60 * 60_000);
                continue;
            }
            if (isNotOpenError(error) || isLockedError(error)) {
                blockFeature('friends', '餐厅好友互动暂不可用，暂停好友餐厅互动');
                break;
            }
            friendInteractBlocked.set(gid, now + 30 * 60_000);
            noteError('好友餐厅互动', error);
        }
    }
    if (!mooch && !clean) return '';
    const parts: string[] = [];
    if (mooch) parts.push(`蹭饭 ${mooch}`);
    if (clean) parts.push(`帮清垃圾 ${clean}`);
    const text = parts.join('、');
    log('餐厅', `好友餐厅互动：${text}`, { module: 'restaurant', event: 'restaurant_friend_interact', result: 'ok' });
    return text;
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
    const quietEnd = quietUntil(auto, now);
    const quiet = quietEnd > now;
    const quietContinueOwn = auto?.restaurant_quiet_continue_own === true;
    // 安静时段：默认跳过全部餐厅动作并直接把下次巡查排到安静结束；勾选“继续照看自家餐厅”时仍执行自家不耗资源项目，但跳过好友互动/偷师与消耗类动作
    if (quiet && !quietContinueOwn) {
        nextCheckAt = quietEnd;
        return;
    }
    const quietSpending = quiet && quietContinueOwn;
    const ownDelayMs = getActionDelayMs(auto);
    const studyDelayMs = getStudyDelayMs(auto);
    nextCheckAt = now + getCheckIntervalMs(auto);
    lastRunAt = now;
    try {
        await inScene(async (sceneRestaurant) => {
            // 场景登录快照可能滞后于实时在桌订单；进入场景后主动拉一次 GetRestaurant 取权威数据，避免漏掉顾客。
            let restaurant = sceneRestaurant;
            try {
                const fresh = await execute('getRestaurant').then((reply: any) => reply?.restaurant || null);
                if (fresh) restaurant = fresh;
            } catch {}
            if (!service.isRestaurantCreated(restaurant)) return;
            const actions: string[] = [];
            if (enabled('restaurant_auto_orders')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoOrders(restaurant); if (n) actions.push(`上菜/结账${n}`); } catch (error) { noteError('上菜', error); }
            }
            if (busyUntil > Date.now()) { nextCheckAt = busyUntil; return; }
            if (enabled('restaurant_auto_restock')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoRestock(restaurant, Number(auto?.restaurant_restock_threshold_percent) || 20); if (n) actions.push(`补货${n}`); } catch (error) { noteError('补货', error); }
            }
            if (!quietSpending && enabled('restaurant_auto_speed_research')) {
                await waitOwnDelay(ownDelayMs);
                try { const name = await autoSpeedResearch(); if (name) actions.push(`加速研发(${name})`); } catch (error) { noteError('研发加速', error); }
            }
            if (!quietSpending && enabled('restaurant_auto_research')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoResearch(); if (n) actions.push(`研发${n}`); } catch (error) { noteError('研发', error); }
            }
            if (!quiet && enabled('restaurant_auto_study')) {
                try { const n = await autoStudy(studyDelayMs); if (n) actions.push(`偷师${n}`); } catch (error) { noteError('偷师', error); }
            }
            if (enabled('restaurant_auto_staff_claim')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoStaffClaim(); if (n) actions.push(`领工资${n}`); } catch (error) {
                    if (isLockedError(error)) blockFeature('staff', '员工功能未解锁，暂停自动雇佣/员工功能');
                    else noteError('员工工资', error);
                }
            }
            if (!quietSpending && enabled('restaurant_auto_hire')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoHire(); if (n) actions.push(`雇佣${n}`); } catch (error) {
                    if (isLockedError(error)) blockFeature('staff', '员工功能未解锁，暂停自动雇佣/员工功能');
                    else noteError('雇佣', error);
                }
            }
            if (enabled('restaurant_auto_trust_check')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoTrustCheck(); if (n) actions.push(`信任检查${n}`); } catch (error) {
                    if (isLockedError(error)) blockFeature('trust_check', '员工功能未解锁，暂停自动应答信任检查');
                    else noteError('信任检查', error);
                }
            }
            if (!quietSpending && enabled('restaurant_auto_buy_takeout')) {
                await waitOwnDelay(ownDelayMs);
                try { const msg = await autoBuyTakeout(auto); if (msg) actions.push(msg); } catch (error) { noteError('购买外卖', error); }
            }
            if (!quietSpending && enabled('restaurant_auto_use_takeout')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoUseTakeout(); if (n) actions.push(`使用外卖${n}`); } catch (error) { noteError('使用外卖', error); }
            }
            if (enabled('restaurant_auto_clean_social')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoCleanSocial(restaurant); if (n) actions.push(`清理社交物品${n}`); } catch (error) { if (isBusyError(error)) throw error; noteError('清理社交物品', error); }
            }
            if (busyUntil <= Date.now() && !quiet && enabled('restaurant_auto_friend_interact')) {
                try { const r = await autoFriendInteract(studyDelayMs); if (r) actions.push(`好友互动(${r})`); } catch (error) {
                    if (isBusyError(error)) throw error;
                    if (isNotOpenError(error) || isLockedError(error)) blockFeature('friends', '餐厅好友互动暂不可用，暂停好友餐厅互动');
                    else noteError('好友餐厅互动', error);
                }
            }
            if (enabled('restaurant_event_claim')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await claimEvents(); if (n) actions.push(`活动领奖${n}`); } catch (error) { noteError('活动领奖', error); }
            }
            if (enabled('restaurant_auto_tasks')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await tasks.claimAll(); if (n) actions.push(`任务领奖${n}`); } catch (error) { noteError('任务领奖', error); }
            }
            if (enabled('restaurant_auto_daily_gift')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await mall.claimDailyGift(); if (n) actions.push(`每日礼包${n}`); } catch (error) { noteError('每日礼包', error); }
            }
            if (enabled('restaurant_auto_share')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await mall.claimRestaurantShareGift(); if (n) actions.push(`分享礼包${n}`); } catch (error) { noteError('分享礼包', error); }
            }
            if (!quietSpending && enabled('restaurant_auto_build')) {
                await waitOwnDelay(ownDelayMs);
                try { const n = await autoBuild(restaurant); if (n) actions.push(`装修推进${n}`); } catch (error) { noteError('自动装修', error); }
            }
            if (!quietSpending && enabled('restaurant_auto_skin')) {
                await waitOwnDelay(ownDelayMs);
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
