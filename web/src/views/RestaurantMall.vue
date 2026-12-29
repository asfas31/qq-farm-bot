<script setup lang="ts">
import NTab from '@/components/ui/NTab.vue'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTabs from '@/components/PageTabs.vue'
import RestaurantGate from '@/components/restaurant/RestaurantGate.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'
import { useAccountStore } from '@/stores/account'
import { useRestaurantStore } from '@/stores/restaurant'
import { useStatusStore } from '@/stores/status'
import { useToastStore } from '@/stores/toast'

const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const statusStore = useStatusStore()
const restaurantStore = useRestaurantStore()
const toast = useToastStore()

const { currentAccountId } = storeToRefs(accountStore)
const { currentAccountConnected: isOnline } = storeToRefs(statusStore)

const data = computed(() => restaurantStore.pages.mall || null)
const loading = computed(() => Boolean(restaurantStore.loadingPages.mall))
const busy = computed(() => restaurantStore.busy)
const buyingId = ref(0)

const tabs = computed<Array<{ slotType: number, label: string, refreshCountdown: number, products: any[] }>>(() => {
  const list = Array.isArray(data.value?.tabs) ? data.value.tabs : []
  if (list.length)
    return list
  return [{ slotType: 8, label: '餐厅礼包', refreshCountdown: 0, products: [] }]
})

const activeSlot = computed<string>({
  get() {
    const q = String(route.query.tab || '')
    if (tabs.value.some(t => String(t.slotType) === q))
      return q
    return String(tabs.value[0]?.slotType || 8)
  },
  set(val) {
    if (val !== activeSlot.value)
      void router.replace({ query: { ...route.query, tab: val } })
  },
})

const currentTab = computed(() => tabs.value.find(t => String(t.slotType) === activeSlot.value) || tabs.value[0]!)
const products = computed<any[]>(() => currentTab.value?.products || [])
const currencies = computed(() => data.value?.currencies || { foodCoin: 0, coupon: 0, goldBean: 0, gold: 0 })

async function refresh(silent = false) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  await restaurantStore.loadPage(id, 'mall', { silent })
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void refresh(false)
}, { immediate: true })

function canBuy(item: any) {
  if (!item || item.soldOut || !item.isAvailable || item.adOnly || item.shareOnly)
    return false
  return true
}

function actionLabel(item: any) {
  if (item.soldOut)
    return '已售罄'
  if (item.adOnly)
    return '需观看广告'
  if (item.shareOnly)
    return '需分享领取'
  if (!item.isAvailable)
    return '暂不可购'
  return item.isFree ? '免费领取' : '立即购买'
}

function priceText(item: any) {
  if (item.isFree)
    return '免费'
  const priceCount = item.discountPrice ?? item.price?.count ?? 0
  return `${item.price?.name || '消耗'} ×${Number(priceCount).toLocaleString('zh-CN')}`
}

function primaryThumb(item: any) {
  const firstReward = item?.rewards?.[0]
  if (firstReward)
    return restaurantStore.itemIcon(Number(firstReward.id), firstReward.image)
  return '/rst-assets/ui/icon_rt_coin.png'
}

function onImgError(event: Event) {
  const img = event.currentTarget as HTMLImageElement | null
  if (img && !img.src.endsWith('/rst-assets/ui/icon_rt_coin.png'))
    img.src = '/rst-assets/ui/icon_rt_coin.png'
}

async function purchase(item: any) {
  const id = String(currentAccountId.value || '')
  if (!id || !canBuy(item) || busy.value)
    return
  buyingId.value = Number(item.goodsId)
  try {
    const res = await restaurantStore.runAction(id, 'buyMallGoods', { goodsId: Number(item.goodsId), count: 1 }, ['mall', 'overview'])
    if (res.ok)
      toast.success(`${item.isFree ? '已领取' : '已购买'}「${item.name}」`)
    else
      toast.error(res.error || '购买失败')
  }
  finally {
    buyingId.value = 0
  }
}
</script>

<template>
  <div class="rst-mall-page">
    <PageTabs v-model:value="activeSlot">
      <NTab v-for="tab in tabs" :key="tab.slotType" :name="String(tab.slotType)">
        <span class="inline-flex items-center gap-2">
          <span :class="tab.slotType === 8 ? 'i-carbon-gift' : 'i-carbon-shopping-bag'" />
          {{ tab.label }} ({{ tab.products.length }})
        </span>
      </NTab>
      <template #suffix>
        <RefreshButton :loading="loading" title="刷新餐厅商店" @click="refresh(false)" />
      </template>
    </PageTabs>

    <RestaurantGate page="mall" subject="餐厅商店" @retry="refresh(false)" @created="refresh(false)">
      <section class="farm-card rst-panel">
        <header class="rst-panel__head">
          <div>
            <h3>{{ currentTab?.label || '餐厅商店' }}</h3>
            <p class="rst-muted">
              查看餐厅每日免费礼包与精选商品，支持一键领取或购买
            </p>
          </div>
          <div class="rst-balances">
            <span class="rst-balance-chip">
              <img :src="restaurantStore.currencyIcon(1034)" alt="" width="16" height="16">
              <span>美食金币 {{ Number(currencies.foodCoin || 0).toLocaleString('zh-CN') }}</span>
            </span>
            <span class="rst-balance-chip">
              <img :src="restaurantStore.currencyIcon(1002)" alt="" width="16" height="16">
              <span>点券 {{ Number(currencies.coupon || 0).toLocaleString('zh-CN') }}</span>
            </span>
            <span class="rst-balance-chip">
              <img :src="restaurantStore.currencyIcon(1005)" alt="" width="16" height="16">
              <span>金豆豆 {{ Number(currencies.goldBean || 0).toLocaleString('zh-CN') }}</span>
            </span>
          </div>
        </header>

        <EmptyState
          v-if="!products.length"
          bare
          title="当前分类暂无商品"
          description="可切换其他商店分类或稍后刷新查看最新上架商品"
          icon="i-carbon-shopping-cart"
        />
        <div v-else class="rst-mall-grid">
          <article v-for="item in products" :key="item.goodsId" class="rst-goods-card" :class="{ 'is-soldout': item.soldOut }">
            <div class="rst-goods-card__head">
              <div class="rst-goods-card__thumb">
                <img :src="primaryThumb(item)" alt="" width="38" height="38" @error="onImgError">
              </div>
              <div class="min-w-0 flex-1">
                <div class="rst-goods-card__title-row">
                  <strong class="block truncate">{{ item.name }}</strong>
                  <span v-if="item.discountText" class="rst-pill is-ready">{{ item.discountText }}</span>
                  <span v-else-if="item.isFree" class="rst-pill is-ready">免费</span>
                </div>
                <p class="rst-muted mt-0.5">
                  <template v-if="item.limitCount > 0">
                    限购 {{ item.boughtCount }} / {{ item.limitCount }}
                  </template>
                  <template v-else>
                    不限购
                  </template>
                </p>
              </div>
            </div>

            <div v-if="(item.rewards || []).length" class="rst-goods-card__rewards">
              <span v-for="r in item.rewards" :key="`${item.goodsId}-${r.id}`" class="rst-reward-tag">
                {{ r.name }} ×{{ Number(r.count || 0).toLocaleString('zh-CN') }}
              </span>
            </div>

            <div class="rst-goods-card__foot">
              <span class="rst-goods-price">{{ priceText(item) }}</span>
              <BaseButton
                :variant="item.isFree && canBuy(item) ? 'primary' : 'secondary'"
                size="sm"
                :loading="buyingId === Number(item.goodsId)"
                :disabled="busy || !canBuy(item)"
                @click="purchase(item)"
              >
                {{ actionLabel(item) }}
              </BaseButton>
            </div>
          </article>
        </div>
      </section>
    </RestaurantGate>
  </div>
</template>

<style scoped>
.rst-mall-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rst-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
}

.rst-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-border);
}

.rst-panel__head h3 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.rst-balances {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-balance-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--ui-surface-soft);
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
  color: var(--ui-ink);
  font-variant-numeric: tabular-nums;
}

.rst-mall-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-goods-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-goods-card.is-soldout {
  opacity: 0.7;
}

.rst-goods-card__head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rst-goods-card__thumb {
  width: 44px;
  height: 44px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--ui-bg-soft);
  overflow: hidden;
}

.rst-goods-card__thumb img {
  width: 36px;
  height: 36px;
  object-fit: contain;
}

.rst-goods-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-goods-card__rewards {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.rst-reward-tag {
  padding: 2px 8px;
  border-radius: 8px;
  background: var(--ui-bg-soft);
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
}

.rst-goods-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--ui-border);
}

.rst-goods-price {
  font-size: var(--text-body, 13px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
  font-variant-numeric: tabular-nums;
}

.rst-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ui-bg-soft);
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
  white-space: nowrap;
}

.rst-pill.is-ready {
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
}

.rst-muted {
  margin: 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

@media (max-width: 1199px) {
  .rst-mall-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-mall-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
