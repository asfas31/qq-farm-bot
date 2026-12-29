export {};

const { rpc, rpcActivity, inScene } = require('./transport');
const { types } = require('../../utils/proto');
const { getServerTimeSec, toNum } = require('../../utils/utils');
const { getUserState, sendMsgAsync } = require('../../utils/network');
const { getItemById } = require('../../config/gameConfig');
const cfg = require('../../config/restaurantConfig');

function toPlainMessage(message: any): any {
    if (!message) return null;
    if (typeof message.$type?.toObject === 'function') {
        return message.$type.toObject(message, { longs: Number, enums: Number, defaults: true, arrays: true, objects: true });
    }
    return message;
}

async function autoEquipBestSkins(): Promise<{ updatedCount: number; scoreGain: number }> {
    const restReply = await rpc('getRestaurant');
    const restaurant = restReply?.restaurant;
    const layoutId = toNum(restaurant?.layout?.layout_id) || 1;
    const layoutReply = await rpc('getLayout', { layout_id: layoutId });
    const layout = layoutReply?.layout || restaurant?.layout;
    if (!layout || !Array.isArray(layout.furnitures)) return { updatedCount: 0, scoreGain: 0 };
    const invReply = await rpc('getBuildInventory');
    const ownedSkins = new Set<number>((invReply?.skin_ids || []).map((id: any) => toNum(id)).filter(Boolean));
    if (!ownedSkins.size) return { updatedCount: 0, scoreGain: 0 };

    const updated: any[] = [];
    let scoreGain = 0;
    for (const f of layout.furnitures) {
        const itemId = toNum(f?.item_id);
        const instanceId = toNum(f?.instance_id);
        if (!itemId || !instanceId) continue;
        const candidates = cfg.getRestaurantFurnitureSkins(itemId).filter((s: any) => ownedSkins.has(toNum(s.id)));
        if (!candidates.length) continue;
        candidates.sort((a: any, b: any) => toNum(b.score) - toNum(a.score));
        const best = candidates[0];
        const curSkinId = toNum(f?.skin?.skin_id);
        const curScore = curSkinId ? toNum(cfg.getRestaurantFurnitureSkin(curSkinId)?.score) : 0;
        const bestScore = toNum(best.score);
        if (bestScore > curScore && toNum(best.id) !== curSkinId) {
            updated.push({
                instance_id: instanceId,
                item_id: itemId,
                placement: f.placement ? {
                    zone_id: toNum(f.placement.zone_id),
                    position_x: toNum(f.placement.position_x),
                    position_y: toNum(f.placement.position_y),
                    direction: toNum(f.placement.direction),
                } : undefined,
                skin: { skin_id: toNum(best.id) },
            });
            scoreGain += bestScore - curScore;
        }
    }
    if (!updated.length) return { updatedCount: 0, scoreGain: 0 };
    // 服务端要求先预览再保存（直接 SaveLayout 会报 1054410 缺少有效预览或版本不匹配）
    await rpc('previewSaveLayout', { layout_id: layoutId, change: { updated } });
    await rpc('saveLayout', { layout_id: layoutId, change: { updated }, name: String(layout.name || '') }, true);
    return { updatedCount: updated.length, scoreGain };
}

async function autoPlaceTables(): Promise<{ placedCount: number; message?: string }> {
    const restReply = await rpc('getRestaurant');
    const restaurant = restReply?.restaurant;
    const layoutId = toNum(restaurant?.layout?.layout_id) || 1;
    const layoutReply = await rpc('getLayout', { layout_id: layoutId });
    const layout = layoutReply?.layout || restaurant?.layout;
    const invReply = await rpc('getBuildInventory');
    if (!layout || !invReply) return { placedCount: 0, message: '未读取到布局与家具库存' };

    const invFurnitures = Array.isArray(invReply.furnitures) ? invReply.furnitures : [];
    const idleTables = invFurnitures.filter((f: any) => cfg.getRestaurantFurniture(toNum(f?.item_id))?.furniture_type === '桌椅');
    if (!idleTables.length) return { placedCount: 0, message: '仓库中没有空闲桌椅' };

    const placedFurnitures = Array.isArray(layout.furnitures) ? layout.furnitures : [];
    const placedTables = placedFurnitures.filter((f: any) => cfg.getRestaurantFurniture(toNum(f?.item_id))?.furniture_type === '桌椅');
    const tableLimit = toNum(invReply?.limit_by_furniture_type?.[1]);
    if (tableLimit > 0 && placedTables.length >= tableLimit) {
        return { placedCount: 0, message: `桌椅摆放数量已达当前上限（${placedTables.length}/${tableLimit}）` };
    }

    const refTable = placedTables[0];
    // 桌椅区 zone_id 实测为 102；旧逻辑在还没有任何桌椅时退回 1 会被服务端判定摆放规范不符
    const zoneId = toNum(refTable?.placement?.zone_id) || 102;
    const direction = toNum(refTable?.placement?.direction) || 2;
    const maxX = Math.max(10, toNum(restaurant?.expansion?.x) || toNum(layoutReply?.expansion?.x) || 14);
    const maxY = Math.max(10, toNum(restaurant?.expansion?.y) || toNum(layoutReply?.expansion?.y) || 14);

    const occupied = new Set<string>();
    const markOccupied = (fx: number, fy: number, w: number, h: number) => {
        for (let dx = 0; dx < Math.max(1, w); dx++) {
            for (let dy = 0; dy < Math.max(1, h); dy++) {
                occupied.add(`${fx + dx},${fy + dy}`);
            }
        }
    };
    // 任意分区/图层的家具占格都算占用，避免把桌椅摆到墙饰、灶台等已有家具的格子上被服务端拒绝
    for (const f of placedFurnitures) {
        const p = f?.placement;
        if (!p) continue;
        const meta = cfg.getRestaurantFurniture(toNum(f.item_id));
        const w = toNum(meta?.grid_size?.width) || 1;
        const h = toNum(meta?.grid_size?.height) || 1;
        markOccupied(toNum(p.position_x), toNum(p.position_y), w, h);
    }

    // 优先只在布局的「地面铺装」区域里找空位：cell_id 编码为 y*10000 + x
    const covers = Array.isArray(layout.covers) ? layout.covers : [];
    const coverCells = new Set<string>();
    for (const cover of covers) {
        const ids = Array.isArray(cover?.cell_ids) ? cover.cell_ids : [];
        for (const raw of ids) {
            const cell = toNum(raw);
            if (cell > 0) coverCells.add(`${cell % 10000},${Math.floor(cell / 10000)}`);
        }
    }
    const useFloorCells = coverCells.size > 0;

    const maxPlace = tableLimit > 0 ? Math.min(idleTables.length, tableLimit - placedTables.length) : idleTables.length;
    const added: any[] = [];
    let lastPreviewError = '';
    for (let idx = 0; idx < maxPlace; idx++) {
        const table = idleTables[idx];
        const meta = cfg.getRestaurantFurniture(toNum(table.item_id));
        const w = toNum(meta?.grid_size?.width) || 1;
        const h = toNum(meta?.grid_size?.height) || 2;
        let chosen: any = null;
        let attempts = 0;
        const maxPreviewAttempts = 12;
        const tryCandidate = async (x: number, y: number): Promise<boolean> => {
            for (let dx = 0; dx < w; dx++) {
                for (let dy = 0; dy < h; dy++) {
                    const key = `${x + dx},${y + dy}`;
                    if (occupied.has(key)) return false;
                    if (useFloorCells && !coverCells.has(key)) return false;
                }
            }
            attempts++;
            const candidate = {
                instance_id: toNum(table.instance_id),
                item_id: toNum(table.item_id),
                placement: { zone_id: zoneId, position_x: x, position_y: y, direction },
                skin: table.skin ? { skin_id: toNum(table.skin.skin_id) } : undefined,
            };
            try {
                await rpc('previewSaveLayout', { layout_id: layoutId, change: { added: [...added, candidate] } });
                chosen = candidate;
                markOccupied(x, y, w, h);
                return true;
            } catch (error: any) {
                lastPreviewError = String(error?.message || error || '');
                if (/1020002|网络繁忙/.test(lastPreviewError)) throw error;
                return false;
            }
        };
        for (let y = 2; y < maxY - h && !chosen && attempts < maxPreviewAttempts; y++) {
            for (let x = 2; x < maxX - w && !chosen && attempts < maxPreviewAttempts; x++) {
                if (await tryCandidate(x, y)) break;
            }
        }
        if (chosen) added.push(chosen);
    }
    if (!added.length) return { placedCount: 0, message: lastPreviewError ? `未找到合法的桌椅摆放坐标：${lastPreviewError}` : '未找到可用的空闲摆放坐标，请先扩建餐厅或调整布局' };
    // 最后一次预览可能停在失败候选上，保存前必须用最终变更重新预览，否则报 1054410（缺少有效预览或版本不匹配）
    await rpc('previewSaveLayout', { layout_id: layoutId, change: { added } });
    await rpc('saveLayout', { layout_id: layoutId, change: { added }, name: String(layout.name || '') }, true);
    return { placedCount: added.length };
}

async function execute(action: string, input: any = {}): Promise<any> {
    const data = input || {};
    switch (action) {
        case 'getRestaurant': return rpc('getRestaurant');
        case 'createRestaurant': return rpc('createRestaurant', { name: String(data.name || ''), cuisine_id: toNum(data.cuisineId), character_id: toNum(data.characterId) }, true);
        case 'renameRestaurant': return rpc('renameRestaurant', { name: String(data.name || '') }, true);
        case 'setCharacter': return rpc('setRestaurantCharacter', { character_id: toNum(data.characterId) }, true);
        case 'processOrders': {
            const orders = Array.isArray(data.orders) ? data.orders.map((row: any) => ({ place_id: toNum(row.place_id ?? row.placeId), client_order_id: toNum(row.client_order_id ?? row.clientOrderId) })) : [];
            const checkout_order_ids = Array.isArray(data.checkoutOrderIds)
                ? data.checkoutOrderIds.map(toNum)
                : Array.isArray(data.checkout_order_ids)
                    ? data.checkout_order_ids.map(toNum)
                    : [];
            return rpc('processOrders', { orders, checkout_order_ids, timestamp: toNum(data.timestamp) || getServerTimeSec() * 1000 }, true);
        }
        case 'restockDish': {
            if (data.all) return rpc('restockDish', { all: {} }, true);
            return rpc('restockDish', { slot: { slot_id: toNum(data.slotId ?? data.slot_id), dish_id: toNum(data.dishId ?? data.dish_id), count: toNum(data.count) } }, true);
        }
        case 'restockAll': return rpc('restockDish', { all: {} }, true);
        case 'researchRecipe': return rpc('researchRecipe', { dish_id: toNum(data.dishId ?? data.dish_id) }, true);
        case 'speedUpResearch': return rpc('speedUpRecipeResearch', { dish_id: toNum(data.dishId ?? data.dish_id), count: toNum(data.count) || 1 }, true);
        case 'selectCuisine': return rpc('selectCuisine', { cuisine_id: toNum(data.cuisineId ?? data.cuisine_id) }, true);
        case 'trialRecipe': return rpc('trialRecipe', { dish_id: toNum(data.dishId ?? data.dish_id), ingredient_ids: (data.ingredientIds || data.ingredient_ids || []).map(toNum) }, true);
        case 'revealRecipe': return rpc('revealRecipe', { dish_id: toNum(data.dishId ?? data.dish_id) }, true);
        case 'replaceDish': return rpc('replaceDish', { slot_id: toNum(data.slotId ?? data.slot_id), dish_id: toNum(data.dishId ?? data.dish_id) }, true);
        case 'recycleDish': return rpc('recycleDish', { slot_id: toNum(data.slotId ?? data.slot_id), dish_id: toNum(data.dishId ?? data.dish_id), count: toNum(data.count) }, true);
        case 'expandLayout': return rpc('expandLayout', { x_cells: toNum(data.xCells ?? data.x_cells), y_cells: toNum(data.yCells ?? data.y_cells) }, true);
        case 'upgradeFurniture': return rpc('upgradeFurniture', { instance_id: toNum(data.instanceId ?? data.instance_id) }, true);
        case 'switchLayout': return rpc('switchLayout', { layout_id: toNum(data.layoutId ?? data.layout_id) }, true);
        case 'buyLayout': return rpc('buyLayout', { layout_id: toNum(data.layoutId ?? data.layout_id), expected_costs: Array.isArray(data.expectedCosts) ? data.expectedCosts.map((row: any) => ({ id: toNum(row.id), count: toNum(row.count) })) : [] }, true);
        case 'renameLayout': return rpc('renameLayout', { layout_id: toNum(data.layoutId ?? data.layout_id), name: String(data.name || '') }, true);
        case 'saveLayout': return rpc('saveLayout', { layout_id: toNum(data.layoutId ?? data.layout_id), change: data.change || {}, name: String(data.name || '') }, true);
        case 'previewSaveLayout': return rpc('previewSaveLayout', { layout_id: toNum(data.layoutId ?? data.layout_id), change: data.change || {} });
        case 'getLayoutSet': return rpc('getLayoutSet');
        case 'getLayout': return rpc('getLayout', { layout_id: toNum(data.layoutId ?? data.layout_id) });
        case 'getBuildInventory': return rpc('getBuildInventory');
        case 'getDecorLevelRewards': return rpc('getDecorLevelRewards');
        case 'getFurnitureLimits': return rpc('getFurnitureLimits', { type: toNum(data.type), start_level: toNum(data.startLevel), end_level: toNum(data.endLevel) });
        case 'hireStaff': {
            const targets = Array.isArray(data.targets)
                ? data.targets
                : [{ source: toNum(data.source), target_id: toNum(data.targetId ?? data.target_id), tier_id: toNum(data.tierId ?? data.tier_id), job: toNum(data.job), ark_token: String(data.arkToken || ''), cfg_id: toNum(data.cfgId ?? data.cfg_id) }];
            return rpc('hireStaff', { targets }, true);
        }
        case 'changeStaffJob': return rpc('changeStaffJob', { employment_id: toNum(data.employmentId ?? data.employment_id), job: toNum(data.job) }, true);
        case 'previewDismissStaff': return rpc('previewDismissStaff', { employment_id: toNum(data.employmentId ?? data.employment_id) });
        case 'dismissStaff': return rpc('dismissStaff', { employment_id: toNum(data.employmentId ?? data.employment_id) }, true);
        case 'claimWage': return rpc('claimWage', { employment_ids: (data.employmentIds || data.employment_ids || [toNum(data.employmentId ?? data.employment_id)]).map(toNum).filter(Boolean) }, true);
        case 'claimEmploymentReward': return rpc('claimEmploymentReward', { employment_ids: (data.employmentIds || data.employment_ids || [toNum(data.employmentId ?? data.employment_id)]).map(toNum).filter(Boolean) }, true);
        case 'resignEmployment': return rpc('resignEmployment', { employment_id: toNum(data.employmentId ?? data.employment_id) }, true);
        case 'previewResignEmployment': return rpc('previewResignEmployment', { employment_id: toNum(data.employmentId ?? data.employment_id) });
        case 'getEmploymentRecords': return rpc('getEmploymentRecords');
        case 'getStaffCandidates': return rpc('getStaffCandidates', { ark_sharer_gid: toNum(data.arkSharerGid ?? data.ark_sharer_gid), ark_token: String(data.arkToken || data.ark_token || '') });
        case 'getEmployOverview': return rpc('getEmployOverview');
        case 'getVisitorView': return rpc('getRestaurantVisitorView', { host_gid: toNum(data.hostGid ?? data.host_gid), host_type: toNum(data.hostType ?? data.host_type) });
        case 'claimTasks': return require('./tasks').claimAll();
        case 'claimTask': return require('./tasks').claimOne(toNum(data.taskId ?? data.task_id), !!data.doShared);
        case 'claimDailyGift': return require('./mall').claimDailyGift();
        case 'buyMallGoods': return require('./mall').purchaseGoods(toNum(data.goodsId ?? data.goods_id), Math.max(1, toNum(data.count) || 1));
        case 'claimEventTask': return executeActivity('Operate', { id: toNum(data.activityId ?? data.id), cmd: 82, task_claim: { task_id: toNum(data.taskId ?? data.task_id) } });
        case 'claimEventTier': return executeActivity('Operate', { id: toNum(data.activityId ?? data.id), cmd: 83, task_tier_claim: { tier_id: toNum(data.tierId ?? data.tier_id) } });
        case 'claimGrowthFundTier': return executeActivity('Operate', { id: toNum(data.activityId ?? data.id), cmd: 76, growth_fund_claim: { tier_id: toNum(data.tierId ?? data.tier_id) } });
        case 'claimInviteTier': {
            const tierIds = Array.isArray(data.tierIds ?? data.tier_ids)
                ? (data.tierIds ?? data.tier_ids).map(toNum).filter(Boolean)
                : [toNum(data.tierId ?? data.tier_id)].filter(Boolean);
            return executeActivity('Operate', { id: toNum(data.activityId ?? data.id), cmd: 110, invite_gift_claim_all: { tier_ids: tierIds } });
        }
        case 'autoEquipBestSkins': return autoEquipBestSkins();
        case 'autoPlaceTables': return autoPlaceTables();
        case 'getStudyCandidates': return rpc('getStudyCandidates', { host_gid: toNum(data.hostGid ?? data.host_gid), host_type: toNum(data.hostType ?? data.host_type) });
        case 'dispatchStudy': return rpc('dispatchStudy', { host_gid: toNum(data.hostGid ?? data.host_gid), dish_id: toNum(data.dishId ?? data.dish_id), host_type: toNum(data.hostType ?? data.host_type) }, true);
        case 'recallStudy': return rpc('recallStudy', { dispatch_id: toNum(data.dispatchId ?? data.dispatch_id) }, true);
        case 'payStudyTuition': return rpc('payStudyTuition', { dispatch_id: toNum(data.dispatchId ?? data.dispatch_id) }, true);
        case 'getStudyDispatches': return rpc('getStudyDispatches');
        case 'getHostLearners': return rpc('getHostLearners');
        case 'previewEvictLearner': return rpc('previewEvictLearner', { learner_gid: toNum(data.learnerGid ?? data.learner_gid), dispatch_id: toNum(data.dispatchId ?? data.dispatch_id) });
        case 'evictLearner': return rpc('evictLearner', { learner_gid: toNum(data.learnerGid ?? data.learner_gid), dispatch_id: toNum(data.dispatchId ?? data.dispatch_id), preview_token: String(data.previewToken || data.preview_token || '') }, true);
        case 'exposeLearner': return rpc('exposeLearner', { host_gid: toNum(data.hostGid ?? data.host_gid), learner_gid: toNum(data.learnerGid ?? data.learner_gid), dispatch_id: toNum(data.dispatchId ?? data.dispatch_id) }, true);
        case 'cleanTrash': return rpc('cleanTrash', { host_gid: toNum(data.hostGid ?? data.host_gid), trash_ids: (data.trashIds || data.trash_ids || []).map(toNum) }, true);
        case 'cleanSocialItems': return rpc('cleanSocialItems', { instance_ids: (data.instanceIds || data.instance_ids || []).map(toNum) }, true);
        case 'moochDish': return rpc('moochDish', { host_gid: toNum(data.hostGid ?? data.host_gid) }, true);
        case 'trustCheckStart': return rpc('trustCheckStart', { employment_id: toNum(data.employmentId ?? data.employment_id), option: toNum(data.option) }, true);
        case 'trustCheckDecide': return rpc('trustCheckDecide', { employment_id: toNum(data.employmentId ?? data.employment_id), check_id: toNum(data.checkId ?? data.check_id), option: toNum(data.option) }, true);
        case 'trustCheckMarkViewed': return rpc('trustCheckMarkViewed', { employment_id: toNum(data.employmentId ?? data.employment_id), check_id: toNum(data.checkId ?? data.check_id) }, true);
        case 'useItem': {
            const itemId = toNum(data.itemId ?? data.item_id);
            const count = Math.max(1, toNum(data.count) || 1);
            const metadata = getItemById(itemId);
            const target = data.hostGid || data.host_gid || data.useConfigId || data.use_config_id
                ? { host_gid: toNum(data.hostGid ?? data.host_gid) || toNum(getUserState().gid), use_config_id: toNum(data.useConfigId ?? data.use_config_id) }
                : undefined;
            const request = types.UseRequest.create({ item: { id: itemId, count, uid: toNum(data.uid) }, target });
            const body = types.UseRequest.encode(request).finish();
            const { body: replyBody } = await sendMsgAsync('gamepb.itempb.ItemService', 'Use', body);
            const reply = types.UseReply.decode(replyBody);
            return { reply, metadata };
        }
        default: throw Object.assign(new Error(`未知餐厅操作: ${action}`), { code: 'INVALID_ACTION' });
    }
}

async function executeActivity(method: 'List' | 'Operate', input: any = {}): Promise<any> {
    if (method === 'List') return rpcActivity('List', 'ActivityListRequest', 'ActivityListReply', { game_scene_id: 3 });
    return rpcActivity('Operate', 'OperateRequest', 'OperateReply', input);
}

async function manual(action: string, input: any = {}): Promise<any> {
    const result = await inScene(async () => execute(action, input));
    return result?.reply ? { ...toPlainMessage(result.reply), metadata: result.metadata || null } : toPlainMessage(result);
}

module.exports = { execute, executeActivity, manual, toPlainMessage };
