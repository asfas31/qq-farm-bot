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
    // 可自动摆放的功能家具类型（墙纸/地板/门等装饰层不自动摆）；同类型已摆过时沿用其分区与方向
    const PLACEABLE_TYPES = ['桌椅', '灶台', '出餐台', '学艺台'];
    const FALLBACK_ZONE: Record<string, number> = { 桌椅: 102, 灶台: 101, 出餐台: 103, 学艺台: 107 };
    const typeNameById = cfg.FURNITURE_TYPE_NAMES || {};
    const typeIdByName: Record<string, number> = {};
    for (const key of Object.keys(typeNameById)) typeIdByName[String(typeNameById[key])] = Number(key);
    const limitByType = (typeId: number): number => {
        const raw = invReply?.limit_by_furniture_type;
        if (!raw) return 0;
        if (raw[typeId] !== undefined) return toNum(raw[typeId]);
        if (raw[String(typeId)] !== undefined) return toNum(raw[String(typeId)]);
        for (const key of Object.keys(raw)) {
            if (toNum(key) === typeId) return toNum(raw[key]);
        }
        return 0;
    };
    const placedFurnitures = Array.isArray(layout.furnitures) ? layout.furnitures : [];
    const idle = invFurnitures.filter((f: any) => {
        const meta = cfg.getRestaurantFurniture(toNum(f?.item_id));
        return !!meta && PLACEABLE_TYPES.includes(meta.furniture_type);
    });
    if (!idle.length) return { placedCount: 0, message: '仓库中没有可自动摆放的功能家具' };

    const occupied = new Set<string>();
    const markOccupied = (fx: number, fy: number, w: number, h: number) => {
        for (let dx = 0; dx < Math.max(1, w); dx++) {
            for (let dy = 0; dy < Math.max(1, h); dy++) {
                occupied.add(`${fx + dx},${fy + dy}`);
            }
        }
    };
    // 任意分区/图层的家具占格都算占用，避免把新家具摆到已有家具的格子上被服务端拒绝
    for (const f of placedFurnitures) {
        const p = f?.placement;
        if (!p) continue;
        const meta = cfg.getRestaurantFurniture(toNum(f.item_id));
        const w = toNum(meta?.grid_size?.width) || 1;
        const h = toNum(meta?.grid_size?.height) || 1;
        markOccupied(toNum(p.position_x), toNum(p.position_y), w, h);
    }

    // 只在布局的地面铺装区域里找空位：cell_id 编码为 y*10000 + x
    const covers = Array.isArray(layout.covers) ? layout.covers : [];
    let floorCells: Array<{ x: number, y: number }> = [];
    let floorCellSet = new Set<string>();
    for (const cover of covers) {
        const ids = Array.isArray(cover?.cell_ids) ? cover.cell_ids : [];
        const cells: Array<{ x: number, y: number }> = [];
        const set = new Set<string>();
        for (const raw of ids) {
            const cell = toNum(raw);
            if (cell <= 0) continue;
            const x = cell % 10000;
            const y = Math.floor(cell / 10000);
            cells.push({ x, y });
            set.add(`${x},${y}`);
        }
        if (cells.length > floorCells.length) {
            floorCells = cells;
            floorCellSet = set;
        }
    }
    const useFloorCells = floorCells.length > 0;
    const maxX = Math.max(10, toNum(restaurant?.expansion?.x) || toNum(layoutReply?.expansion?.x) || 14);
    const maxY = Math.max(10, toNum(restaurant?.expansion?.y) || toNum(layoutReply?.expansion?.y) || 14);

    const added: any[] = [];
    let lastPreviewError = '';
    for (const type of PLACEABLE_TYPES) {
        const idleOfType = idle.filter((f: any) => cfg.getRestaurantFurniture(toNum(f?.item_id))?.furniture_type === type);
        if (!idleOfType.length) continue;
        const placedOfType = placedFurnitures.filter((f: any) => cfg.getRestaurantFurniture(toNum(f?.item_id))?.furniture_type === type);
        const template = placedOfType[0];
        const zoneId = toNum(template?.placement?.zone_id) || FALLBACK_ZONE[type] || 0;
        if (!zoneId) continue;
        const direction = toNum(template?.placement?.direction) || (type === '桌椅' ? 2 : 1);
        const limit = limitByType(typeIdByName[type] || 0);
        if (limit > 0 && placedOfType.length >= limit) continue;
        const maxPlace = Math.min(idleOfType.length, 3, limit > 0 ? Math.max(0, limit - placedOfType.length) : 3);

        // 候选坐标：优先已有同类家具周围（通常就在同一功能区），再扫地面铺装格
        const candidates: Array<{ x: number, y: number }> = [];
        const candidateKeys = new Set<string>();
        const pushCandidate = (x: number, y: number) => {
            if (x < 1 || y < 1 || x >= maxX || y >= maxY) return;
            const key = `${x},${y}`;
            if (candidateKeys.has(key)) return;
            candidateKeys.add(key);
            candidates.push({ x, y });
        };
        const tx = toNum(template?.placement?.position_x);
        const ty = toNum(template?.placement?.position_y);
        if (tx && ty) {
            for (let radius = 1; radius <= 5; radius++) {
                for (let dx = -radius; dx <= radius; dx++) {
                    for (let dy = -radius; dy <= radius; dy++) {
                        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
                        pushCandidate(tx + dx, ty + dy);
                    }
                }
            }
        }
        if (useFloorCells) {
            const sorted = [...floorCells].sort((a, b) => (a.y - b.y) || (a.x - b.x));
            for (const cell of sorted) pushCandidate(cell.x, cell.y);
        } else {
            for (let y = 2; y < maxY; y++) for (let x = 2; x < maxX; x++) pushCandidate(x, y);
        }

        for (let idx = 0; idx < maxPlace; idx++) {
            const furniture = idleOfType[idx];
            const meta = cfg.getRestaurantFurniture(toNum(furniture.item_id));
            const w = toNum(meta?.grid_size?.width) || 1;
            const h = toNum(meta?.grid_size?.height) || 1;
            let chosen: any = null;
            let attempts = 0;
            for (const pos of candidates) {
                if (attempts >= 10 || chosen) break;
                let fits = true;
                for (let dx = 0; dx < w && fits; dx++) {
                    for (let dy = 0; dy < h && fits; dy++) {
                        const key = `${pos.x + dx},${pos.y + dy}`;
                        if (occupied.has(key)) { fits = false; break; }
                        if (useFloorCells && !floorCellSet.has(key)) { fits = false; break; }
                    }
                }
                if (!fits) continue;
                attempts++;
                const candidate = {
                    instance_id: toNum(furniture.instance_id),
                    item_id: toNum(furniture.item_id),
                    placement: { zone_id: zoneId, position_x: pos.x, position_y: pos.y, direction },
                    skin: furniture.skin ? { skin_id: toNum(furniture.skin.skin_id) } : undefined,
                };
                try {
                    await rpc('previewSaveLayout', { layout_id: layoutId, change: { added: [...added, candidate] } });
                    chosen = candidate;
                    markOccupied(pos.x, pos.y, w, h);
                } catch (error: any) {
                    lastPreviewError = String(error?.message || error || '');
                    if (/1020002|网络繁忙/.test(lastPreviewError)) throw error;
                }
            }
            if (chosen) added.push(chosen);
            else break; // 该类型找不到合法位置时本轮不再尝试，避免连续失败刷日志
        }
    }
    if (!added.length) {
        return { placedCount: 0, message: lastPreviewError ? `未找到合法的家具摆放坐标：${lastPreviewError}` : '未找到可用的空闲摆放坐标，请先扩建餐厅或调整布局' };
    }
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
