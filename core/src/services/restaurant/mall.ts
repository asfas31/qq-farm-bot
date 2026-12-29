export {};

const { sendMsgAsync } = require('../../utils/network');
const { types } = require('../../utils/proto');
const { toNum, log, getSystemDateKey } = require('../../utils/utils');
const { getItemById, getItemImageById } = require('../../config/gameConfig');
const share = require('../share');

let shareGiftDoneDate = '';
let shareGiftLastTryAt = 0;

async function getMallList(slotType: number = 8, manualOpen: boolean = false): Promise<any> {
    const body = types.GetMallListBySlotTypeRequest.encode(types.GetMallListBySlotTypeRequest.create({
        slot_type: slotType,
        is_manual_open: manualOpen,
        global_scene_id: 3,
    })).finish();
    const { body: replyBody } = await sendMsgAsync('gamepb.mallpb.MallService', 'GetMallListBySlotType', body);
    return types.GetMallListBySlotTypeResponse.decode(replyBody);
}

async function purchaseGoods(goodsId: number, count: number = 1): Promise<any> {
    const body = types.PurchaseRequest.encode(types.PurchaseRequest.create({ goods_id: goodsId, count })).finish();
    const { body: replyBody } = await sendMsgAsync('gamepb.mallpb.MallService', 'Purchase', body);
    const reply = types.PurchaseResponse.decode(replyBody);
    if (reply.success !== true) throw new Error('商城未确认购买成功');
    return reply;
}

function mapMallProduct(g: any, slotType: number) {
    const priceId = toNum(g?.price?.id);
    const priceCount = toNum(g?.price?.count);
    const discountPrice = toNum(g?.discount_price);
    const limit = g?.purchase_limit || null;
    const limitCount = toNum(limit?.limit_count);
    const boughtCount = toNum(limit?.bought_count);
    const rewards = Array.isArray(g?.reward_items) ? g.reward_items.map((item: any) => {
        const id = toNum(item?.id);
        return {
            id,
            count: toNum(item?.count),
            name: String(getItemById(id)?.name || `物品 #${id}`),
            image: String(getItemImageById(id) || ''),
        };
    }) : [];
    const limitType = toNum(limit?.limit_type);
    const hasLimit = limitType > 0 && limitCount > 0;
    const soldOut = hasLimit && boughtCount >= limitCount;
    const adOnly = !!g?.ad_only;
    const shareOnly = !!g?.share?.share_only && toNum(g?.share?.share_status) !== 2;
    const isOwned = !!g?.is_owned;
    const isAvailable = g?.is_available === true || (!hasLimit && !isOwned && !adOnly && !shareOnly);
    return {
        goodsId: toNum(g?.goods_id),
        slotType,
        name: String(g?.name || rewards[0]?.name || `商品 #${toNum(g?.goods_id)}`),
        isFree: g?.is_free === true || priceCount === 0,
        isAvailable,
        isOwned,
        adOnly,
        shareOnly,
        discountText: String(g?.discount_text || ''),
        isDiscounted: !!g?.is_discounted,
        price: {
            id: priceId,
            count: priceCount,
            name: priceId === 1034 ? '美食金币' : String(getItemById(priceId)?.name || (priceId ? `物品 #${priceId}` : '免费')),
            image: String(getItemImageById(priceId) || ''),
        },
        discountPrice: discountPrice > 0 ? discountPrice : null,
        limitType,
        boughtCount,
        limitCount,
        soldOut,
        rewards,
    };
}

async function getMallOverview(): Promise<{ tabs: Array<{ slotType: number; label: string; refreshCountdown: number; products: any[] }> }> {
    const slotDefs = [
        { slotType: 8, label: '餐厅礼包' },
        { slotType: 9, label: '精选特惠' },
    ];
    const tabs: Array<{ slotType: number; label: string; refreshCountdown: number; products: any[] }> = [];
    for (const def of slotDefs) {
        try {
            const reply = await getMallList(def.slotType, true);
            const rawList = Array.isArray(reply?.goods_list) ? reply.goods_list : [];
            const products = rawList.filter((g: any) => g && toNum(g.goods_id) > 0).map((g: any) => mapMallProduct(g, def.slotType));
            if (products.length || def.slotType === 8) {
                tabs.push({
                    slotType: def.slotType,
                    label: def.label,
                    refreshCountdown: toNum(reply?.refresh_countdown),
                    products,
                });
            }
        } catch {}
    }
    return { tabs };
}

function freeClaimableGoods(reply: any): any[] {
    const goods = Array.isArray(reply?.goods_list) ? reply.goods_list : [];
    return goods.filter((g: any) => {
        if (!g || !toNum(g.goods_id)) return false;
        if (g.is_free !== true && toNum(g.price?.count) !== 0) return false;
        if (g.ad_only || g.share?.share_only || /分享/.test(String(g.name || ''))) return false;
        if (g.is_available === false) return false;
        const limit = g.purchase_limit;
        if (limit && toNum(limit.limit_count) > 0 && toNum(limit.bought_count) >= toNum(limit.limit_count)) return false;
        return true;
    });
}

async function claimDailyGift(): Promise<number> {
    try {
        const reply = await getMallList(8);
        const free = freeClaimableGoods(reply);
        let bought = 0;
        for (const g of free) {
            try {
                await purchaseGoods(toNum(g.goods_id), 1);
                bought++;
            } catch (error: any) {
                log('餐厅', `每日礼包领取失败：${g.name || g.goods_id} ${error?.message || error}`, {
                    module: 'restaurant',
                    event: 'restaurant_daily_gift',
                    result: 'error',
                    goodsId: toNum(g.goods_id),
                });
            }
        }
        if (bought > 0) {
            log('餐厅', `领取餐厅商城每日礼包 ×${bought}`, {
                module: 'restaurant',
                event: 'restaurant_daily_gift',
                result: 'ok',
                count: bought,
            });
        }
        return bought;
    } catch (error: any) {
        log('餐厅', `读取餐厅商城失败：${error?.message || error}`, {
            module: 'restaurant',
            event: 'restaurant_daily_gift',
            result: 'error',
        });
        return 0;
    }
}

/**
 * 餐厅每日分享礼包：上报分享 204/3001 → 领取分享奖励 204 → 领取商城里的分享专属免费商品。
 * 每日只尝试一次（失败 60 秒内不重试）；已领取 1009001 视为处理完成。
 */
async function claimRestaurantShareGift(force: boolean = false): Promise<number> {
    const today = getSystemDateKey();
    if (!force && shareGiftDoneDate === today) return 0;
    if (!force && Date.now() - shareGiftLastTryAt < 60_000) return 0;
    shareGiftLastTryAt = Date.now();
    let claimed = 0;
    let handled = false;
    try {
        try {
            await share.reportShareById(204, 3001);
        } catch (error: any) {
            if (!String(error?.message || error).includes('1009001')) {
                log('餐厅', `餐厅每日分享上报失败：${error?.message || error}`, { module: 'restaurant', event: 'restaurant_daily_share', result: 'error' });
            }
        }
        try {
            const reward = await share.claimShareRewardById(204);
            const rewards = Array.isArray(reward?.rewards) ? reward.rewards : (Array.isArray(reward?.items) ? reward.items : []);
            if (rewards.length) {
                claimed += rewards.length;
                handled = true;
                log('餐厅', `领取餐厅每日分享奖励 ×${rewards.length}`, { module: 'restaurant', event: 'restaurant_daily_share', result: 'ok' });
            }
        } catch (error: any) {
            if (String(error?.message || error).includes('1009001')) {
                handled = true;
            } else {
                log('餐厅', `餐厅每日分享奖励领取失败：${error?.message || error}`, { module: 'restaurant', event: 'restaurant_daily_share', result: 'error' });
            }
        }
        const reply = await getMallList(8);
        const goods = Array.isArray(reply?.goods_list) ? reply.goods_list : [];
        const shareGoods = goods.filter((g: any) => {
            if (!g || !toNum(g.goods_id) || g.is_owned) return false;
            if (!g.share?.share_only || toNum(g.share?.share_status) !== 2) return false;
            const limit = g.purchase_limit;
            if (limit && toNum(limit.limit_count) > 0 && toNum(limit.bought_count) >= toNum(limit.limit_count)) return false;
            return g.is_available !== false;
        });
        for (const g of shareGoods) {
            try {
                await purchaseGoods(toNum(g.goods_id), 1);
                claimed++;
                log('餐厅', `领取餐厅分享专属商品：${g.name || g.goods_id}`, { module: 'restaurant', event: 'restaurant_daily_share', result: 'ok', goodsId: toNum(g.goods_id) });
            } catch (error: any) {
                log('餐厅', `餐厅分享商品领取失败：${g.name || g.goods_id} ${error?.message || error}`, { module: 'restaurant', event: 'restaurant_daily_share', result: 'error', goodsId: toNum(g.goods_id) });
            }
        }
        if (claimed > 0 || handled) shareGiftDoneDate = today;
        return claimed;
    } catch (error: any) {
        log('餐厅', `餐厅每日分享礼包处理失败：${error?.message || error}`, { module: 'restaurant', event: 'restaurant_daily_share', result: 'error' });
        return 0;
    }
}

function resetShareGiftState(): void {
    shareGiftDoneDate = '';
    shareGiftLastTryAt = 0;
}

module.exports = { getMallList, getMallOverview, purchaseGoods, freeClaimableGoods, claimDailyGift, claimRestaurantShareGift, resetShareGiftState };
