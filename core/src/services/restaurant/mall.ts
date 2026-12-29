export {};

const { sendMsgAsync } = require('../../utils/network');
const { types } = require('../../utils/proto');
const { toNum, log } = require('../../utils/utils');
const { getItemById, getItemImageById } = require('../../config/gameConfig');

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

module.exports = { getMallList, getMallOverview, purchaseGoods, freeClaimableGoods, claimDailyGift };
