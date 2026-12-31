<script setup lang="ts">
import type { Ref } from 'vue'
import type { OverviewSpan } from '@/composables/useOverviewLayout'
import { useNow } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import OverviewEditDock from '@/components/OverviewEditDock.vue'
import OverviewHeroCard from '@/components/OverviewHeroCard.vue'
import OverviewLayoutTrigger from '@/components/OverviewLayoutTrigger.vue'
import OverviewWidgetFrame from '@/components/OverviewWidgetFrame.vue'
import RestaurantGate from '@/components/restaurant/RestaurantGate.vue'
import RunLogPanel from '@/components/RunLogPanel.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { RESTAURANT_WIDGET_DEFS } from '@/composables/overview-widget-defs'
import { useOverviewLayout } from '@/composables/useOverviewLayout'
import { getAccountLoginLabel, useAccountStore } from '@/stores/account'
import { useAppStore } from '@/stores/app'
import { useRestaurantStore } from '@/stores/restaurant'
import { useStatusStore } from '@/stores/status'
import { useToastStore } from '@/stores/toast'

const layout = useOverviewLayout('restaurant', RESTAURANT_WIDGET_DEFS)
const draggingId = ref('')
const pageHeaderActionsTarget = inject<Ref<HTMLElement | null>>('page-header-actions-target')

const appStore = useAppStore()
const accountStore = useAccountStore()
const statusStore = useStatusStore()
const restaurantStore = useRestaurantStore()
const toast = useToastStore()

const { currentAccountId, currentAccount, accounts } = storeToRefs(accountStore)
const { status, currentAccountConnected: isOnline } = storeToRefs(statusStore)

const overview = computed(() => restaurantStore.pages.overview || null)
const loading = computed(() => Boolean(restaurantStore.loadingPages.overview))
const error = computed(() => String(restaurantStore.errors.overview || ''))
const errorCode = computed(() => String(restaurantStore.errorCodes.overview || ''))
const busy = computed(() => restaurantStore.busy)

const showGate = computed(() => {
  if (!isOnline.value)
    return false
  if (errorCode.value === 'RESTAURANT_LOCKED' || error.value.includes('尚未解锁'))
    return true
  if (errorCode.value === '1054003' || error.value.includes('餐厅未创建'))
    return true
  if (overview.value && overview.value.exists === false)
    return true
  return !!error.value && !overview.value
})

const clock = useNow({ interval: 1000 })
const statusReceivedAt = ref(Date.now())
const liveStatus = computed(() => String(status.value?.accountId || '') === String(currentAccountId.value || '') ? status.value : null)
watch(liveStatus, () => {
  statusReceivedAt.value = Date.now()
}, { immediate: true })
const statusAge = computed(() => Math.max(0, Math.floor((clock.value.getTime() - statusReceivedAt.value) / 1000)))
const uptime = computed(() => liveStatus.value ? (Number(liveStatus.value.uptime) || 0) + statusAge.value : 0)

function formatCount(value: unknown) {
  const n = Number(value)
  if (!Number.isFinite(n))
    return '0'
  return Math.trunc(n).toLocaleString('zh-CN')
}

function formatUptime(seconds: number) {
  const part = (value: number) => String(Math.floor(value)).padStart(2, '0')
  return `${part(seconds / 3600)}:${part(seconds / 60 % 60)}:${part(seconds % 60)}`
}

async function refresh(silent = false) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  await restaurantStore.loadPage(id, 'overview', { silent })
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void refresh(false)
}, { immediate: true })

// 概览页只低频轮询轻量订单接口（单次 GetRestaurant），不再反复拉整套概览；
// 失败时指数退避（15s→30s→60s），页面隐藏/离开即暂停；关闭约 75 秒后自动回农场场景。
const ORDER_POLL_MS = 15000
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollFailures = 0
let pollInFlight = false
let pollDisposed = false

function schedulePoll(delay: number) {
  if (pollDisposed)
    return
  if (pollTimer)
    clearTimeout(pollTimer)
  pollTimer = setTimeout(() => { void pollOrders() }, delay)
}

async function pollOrders() {
  if (pollDisposed)
    return
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value || busy.value || pollInFlight || (typeof document !== 'undefined' && document.hidden)) {
    schedulePoll(ORDER_POLL_MS)
    return
  }
  pollInFlight = true
  let delay = ORDER_POLL_MS
  try {
    const res = await restaurantStore.loadOrders(id)
    if (res.ok) {
      pollFailures = 0
    }
    else {
      pollFailures = Math.min(3, pollFailures + 1)
      delay = Math.min(60000, ORDER_POLL_MS * (2 ** pollFailures))
    }
  }
  catch {
    pollFailures = Math.min(3, pollFailures + 1)
    delay = Math.min(60000, ORDER_POLL_MS * (2 ** pollFailures))
  }
  finally {
    pollInFlight = false
    schedulePoll(delay)
  }
}

function handleVisibilityChange() {
  if (!document.hidden) {
    pollFailures = 0
    if (pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
    void pollOrders()
  }
}

const profile = computed(() => overview.value?.profile || null)
const restaurant = computed(() => overview.value?.restaurant || null)
const displayName = computed(() => {
  const shopName = String(profile.value?.name || '').trim()
  const account = currentAccount.value
  const live = String(status.value?.accountId || '') === String(account?.id || '') ? status.value?.status?.name : ''
  const owner = live || account?.nick || account?.name || '我的餐厅'
  return shopName ? `${shopName} · ${owner}` : owner
})
const avatar = computed(() => {
  const account = currentAccount.value
  const live = String(status.value?.accountId || '') === String(account?.id || '') ? String(status.value?.status?.avatarUrl || '').trim() : ''
  return live || String(account?.avatar || '').trim()
})
const platformLabel = computed(() => getAccountLoginLabel(currentAccount.value))

const expCurrent = computed(() => {
  const cur = Number(profile.value?.exp || 0) - Number(profile.value?.currentExp || 0)
  return Math.max(0, cur)
})
const expNeeded = computed(() => {
  const next = Number(profile.value?.nextExp || 0)
  const base = Number(profile.value?.currentExp || 0)
  return next > base ? next - base : next
})
const expPercent = computed(() => {
  if (!profile.value)
    return 0
  if (expNeeded.value <= 0)
    return 100
  return Math.min(100, Math.max(0, (expCurrent.value / expNeeded.value) * 100))
})
const expHint = computed(() => {
  if (!isOnline.value || !profile.value)
    return '上线后同步餐厅等级与主菜系'
  const cuisine = profile.value.cuisineName ? `${profile.value.cuisineName} · ` : ''
  if (expNeeded.value <= 0)
    return `${cuisine}餐厅已满级`
  return `${cuisine}距 Lv.${Number(profile.value.level || 0) + 1} 还差 ${formatCount(Math.max(0, expNeeded.value - expCurrent.value))} 经验`
})

const assetTiles = computed(() => {
  const c = overview.value?.currencies || {}
  return [
    { key: '1034', label: '美食金币', image: restaurantStore.currencyIcon(1034), value: currentAccountId.value ? formatCount(c.foodCoin) : '—' },
    { key: '1002', label: '点券', image: restaurantStore.currencyIcon(1002), value: currentAccountId.value ? formatCount(c.coupon) : '—' },
    { key: '1005', label: '金豆豆', image: restaurantStore.currencyIcon(1005), value: currentAccountId.value ? formatCount(c.goldBean) : '—' },
    { key: '1001', label: '金币', image: restaurantStore.currencyIcon(1001), value: currentAccountId.value ? formatCount(c.gold) : '—' },
  ]
})

const dishNameMap = computed(() => {
  const map = new Map<number, string>()
  for (const d of overview.value?.dishes || [])
    map.set(Number(d.dishId), String(d.name || `菜品 #${d.dishId}`))
  return map
})

const mainSlots = computed<any[]>(() => restaurant.value?.dish_slots?.main_slot || [])
const sideSlots = computed<any[]>(() => restaurant.value?.dish_slots?.side_slot || [])
const allSlots = computed<any[]>(() => [
  ...mainSlots.value.map(s => ({ ...s, groupLabel: '主餐' })),
  ...sideSlots.value.map(s => ({ ...s, groupLabel: '副餐' })),
])

const openOrders = computed<any[]>(() => restaurant.value?.open_orders || [])
const actionableOrders = computed(() => {
  const now = clock.value.getTime()
  const place = openOrders.value
    .filter(row => Number(row.order_id) === 0 && Number(row.place_id) > 0 && Number(row.client_order_id) > 0)
    .map(row => ({ place_id: Number(row.place_id), client_order_id: Number(row.client_order_id) }))
  const checkout = openOrders.value
    .filter(row => Number(row.order_id) > 0 && Number(row.checkout_at_ms) > 0 && Number(row.checkout_at_ms) <= now + 1000)
    .map(row => Number(row.order_id))
  return { place, checkout, total: place.length + checkout.length }
})

const lowStockSlotsCount = computed(() =>
  allSlots.value.filter(s => s.unlocked !== false && Number(s.dish_id) > 0 && Number(s.capacity) > 0 && Number(s.remaining) < Number(s.capacity)).length,
)

const dishes = computed<any[]>(() => overview.value?.dishes || [])
const masteredCount = computed(() => dishes.value.filter(d => Number(d.recipeState) === 2).length)
const researchingDishes = computed(() => dishes.value.filter(d => Number(d.recipeState) === 4))
const researchableCount = computed(() => dishes.value.filter(d => Number(d.recipeState) === 1).length)

const staffs = computed<any[]>(() => overview.value?.employ?.employer_state?.staffs || overview.value?.staffs || [])
const maxStaffs = computed(() => Number(overview.value?.employ?.employer_state?.max_staffs || profile.value?.employeeLimit || 0))
const myActiveJobs = computed<any[]>(() => overview.value?.employ?.employee_state?.active || [])
const claimableWageIds = computed<number[]>(() =>
  myActiveJobs.value.filter(j => Number(j.status) === 2 && Number(j.employment_id) > 0).map(j => Number(j.employment_id)),
)
const studyRecords = computed<any[]>(() => overview.value?.study || [])
const activeStudyCount = computed(() => studyRecords.value.filter(r => Number(r.state) === 1).length)
const readyStudyCount = computed(() => studyRecords.value.filter(r => Number(r.state) === 2).length)

const decorLevel = computed(() => Number(restaurant.value?.score?.decor_level || 0))
const decorScore = computed(() => Number(restaurant.value?.score?.total_score || restaurant.value?.score?.score || 0))
const expansionSize = computed(() => {
  const exp = restaurant.value?.expansion
  if (!exp)
    return isOnline.value ? '初始规格' : '—'
  const x = Number(exp.x ?? exp.x_size ?? 0)
  const y = Number(exp.y ?? exp.y_size ?? 0)
  return x && y ? `${x} × ${y}` : `已扩建 ${Number(exp.count || 0)} 次`
})

function slotPercent(slot: any) {
  const cap = Number(slot.capacity || 0)
  if (cap <= 0)
    return 0
  return Math.min(100, Math.max(0, (Number(slot.remaining || 0) / cap) * 100))
}

function slotTileClass(slot: any) {
  if (slot?.unlocked === false)
    return 'is-locked'
  if (!(Number(slot?.dish_id) > 0))
    return 'is-empty'
  return slotPercent(slot) <= 20 ? 'is-low' : 'is-active'
}

function slotPillClass(slot: any) {
  if (slot?.unlocked === false)
    return 'is-locked'
  if (!(Number(slot?.dish_id) > 0))
    return 'is-empty'
  return slotPercent(slot) <= 20 ? 'is-low' : 'is-active'
}

async function handleProcessOrders() {
  const id = String(currentAccountId.value || '')
  if (!id || !actionableOrders.value.total)
    return
  const res = await restaurantStore.runAction(id, 'processOrders', {
    orders: actionableOrders.value.place,
    checkoutOrderIds: actionableOrders.value.checkout,
  }, ['overview'])
  if (res.ok)
    toast.success(`已处理 ${actionableOrders.value.total} 笔上菜与结账`)
  else
    toast.error(res.error || '处理订单失败')
}

async function handleRestockAll() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'restockAll', {}, ['overview'])
  if (res.ok)
    toast.success('已完成全部餐槽补货')
  else
    toast.error(res.error || '补货失败')
}

async function handleClaimTasks() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'claimTasks', {}, ['overview', 'tasks'])
  if (res.ok)
    toast.success('已领取可领餐厅任务')
  else
    toast.error(res.error || '领取任务失败')
}

async function handleClaimDailyGift() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'claimDailyGift', {}, ['overview', 'tasks'])
  if (res.ok)
    toast.success('已领取每日免费礼包')
  else
    toast.error(res.error || '领取礼包失败')
}

async function handleClaimEvents() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.claimEvents(id, ['overview', 'events'])
  if (res.ok)
    toast.success(res.claimed > 0 ? `已领取 ${res.claimed} 项餐厅活动奖励` : '当前暂无可领活动奖励')
  else
    toast.error(res.error || '活动领奖失败')
}

async function handleClaimWages() {
  const id = String(currentAccountId.value || '')
  if (!id || !claimableWageIds.value.length)
    return
  const res = await restaurantStore.runAction(id, 'claimWage', { employmentIds: claimableWageIds.value }, ['overview', 'staff'])
  if (res.ok)
    toast.success('已领取兼职工资')
  else
    toast.error(res.error || '领取工资失败')
}

function onDropOn(targetId: string) {
  if (draggingId.value && draggingId.value !== targetId)
    layout.reorderWidget(draggingId.value, targetId)
  draggingId.value = ''
}

function onResize(id: string, span: OverviewSpan) {
  layout.setWidgetSpan(id, span)
}

function onResizeHeight(id: string, height: number | null) {
  layout.setWidgetHeight(id, height)
}

onMounted(() => {
  appStore.overviewLayoutHost = {
    title: '餐厅首页模块',
    items: () => layout.drawerItems.value,
    isEditing: () => layout.editing.value,
    toggleVisible: layout.setWidgetVisible,
    resize: onResize,
    resizeHeight: onResizeHeight,
    move: layout.moveItem,
    startDragMode: () => { layout.editing.value = true },
    stopDragMode: () => { layout.editing.value = false },
    reset: layout.resetLayout,
  }
  pollDisposed = false
  schedulePoll(ORDER_POLL_MS)
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onBeforeUnmount(() => {
  appStore.overviewLayoutHost = null
  pollDisposed = true
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <div class="rst-overview" :class="{ 'is-editing-pad': layout.editing.value }">
    <OverviewLayoutTrigger
      v-model:drawer-open="layout.drawerOpen.value"
      title="餐厅首页模块"
      :target="pageHeaderActionsTarget ?? null"
      :editing="layout.editing.value"
      :items="layout.drawerItems.value"
      @toggle-visible="layout.setWidgetVisible"
      @resize="onResize"
      @resize-height="onResizeHeight"
      @move="layout.moveItem"
      @start-drag-mode="layout.startDragMode()"
      @stop-drag-mode="layout.editing.value = false"
      @reset="layout.resetLayout()"
    />

    <EmptyState v-if="!currentAccountId" title="请先选择账号" description="在左侧选择账号后查看餐厅" icon="i-carbon-user-avatar" />
    <RestaurantGate v-else-if="showGate" page="overview" @retry="refresh(false)" @created="refresh(false)" />
    <template v-else>
      <div class="overview-bento" :class="{ 'is-editing': layout.editing.value }">
        <OverviewWidgetFrame
          v-for="item in layout.visibleItems.value"
          :id="item.id"
          :key="item.id"
          :label="layout.labelOf(item.id)"
          :span="item.span"
          :height="item.height"
          :editing="layout.editing.value"
          @hide="layout.setWidgetVisible(item.id, false)"
          @resize="(s) => onResize(item.id, s)"
          @resize-height="(h) => onResizeHeight(item.id, h)"
          @drag-start="(id) => draggingId = id"
          @drag-end="draggingId = ''"
          @drop-on="onDropOn"
        >
          <OverviewHeroCard
            v-if="item.id === 'hero'"
            space="restaurant"
            section-label="餐厅账号与资产"
            :display-name="displayName"
            :avatar="avatar"
            :level-text="`Lv.${profile?.level ?? 0}`"
            :level-aria-label="`餐厅等级 ${profile?.level ?? 0}`"
            :online="isOnline"
            :status-text="isOnline ? '运行中' : '离线'"
            :platform-label="platformLabel"
            :meta-right="isOnline && liveStatus ? `已运行 ${formatUptime(uptime)}` : '上线后实时同步'"
            :refreshing="loading"
            refresh-title="刷新餐厅概览"
            :assets="assetTiles"
            :exp-current="profile ? formatCount(expCurrent) : '0'"
            :exp-needed="profile ? (expNeeded > 0 ? formatCount(expNeeded) : '满级') : '—'"
            :exp-percent="expPercent"
            :exp-rate="profile?.cuisineName || '未选菜系'"
            exp-rate-label="主菜系"
            :exp-hint="expHint"
            @refresh="refresh(false)"
          />

          <section v-else-if="item.id === 'slots-orders'" class="ov-module rst-mod">
            <header class="rst-mod__head">
              <div class="rst-mod__title">
                <img src="/nav-icons/restaurant-hall.svg" alt="" width="18" height="18">
                <h3>餐槽与经营</h3>
              </div>
              <div class="rst-mod__actions">
                <BaseButton
                  v-if="actionableOrders.total > 0"
                  variant="primary"
                  size="sm"
                  :disabled="busy"
                  @click="handleProcessOrders"
                >
                  上菜结账 ({{ actionableOrders.total }})
                </BaseButton>
                <BaseButton
                  variant="secondary"
                  size="sm"
                  :disabled="busy || lowStockSlotsCount === 0"
                  @click="handleRestockAll"
                >
                  一键补货
                </BaseButton>
              </div>
            </header>

            <div v-if="!isOnline && !allSlots.length" class="rst-offline-box">
              <strong>账号未登录</strong>
              <span>上线后同步主配餐槽位与在桌订单</span>
            </div>
            <div v-else class="rst-slot-grid">
              <article v-for="slot in allSlots" :key="`${slot.groupLabel}-${slot.slot_id}`" class="rst-slot-tile" :class="slotTileClass(slot)">
                <div class="rst-slot-tile__top">
                  <div class="rst-slot-tile__dish">
                    <img
                      v-if="Number(slot.dish_id) > 0 && restaurantStore.dishIcon(Number(slot.dish_id))"
                      :src="restaurantStore.dishIcon(Number(slot.dish_id))"
                      alt=""
                      width="36"
                      height="36"
                      class="rst-slot-tile__img"
                    >
                    <div class="min-w-0">
                      <strong class="block truncate">{{ Number(slot.dish_id) > 0 ? (dishNameMap.get(Number(slot.dish_id)) || `菜品 #${slot.dish_id}`) : (slot.unlocked === false ? '未解锁槽位' : '空闲槽位') }}</strong>
                      <span class="rst-sub">{{ slot.groupLabel }} #{{ slot.slot_id }}</span>
                    </div>
                  </div>
                  <span class="rst-slot-pill" :class="slotPillClass(slot)">{{ slot.unlocked === false ? '未解锁' : `${slot.remaining || 0} / ${slot.capacity || 0}` }}</span>
                </div>
                <div class="rst-bar">
                  <div class="rst-bar__fill" :style="{ width: `${slotPercent(slot)}%` }" />
                </div>
              </article>
            </div>
            <footer class="rst-mod__foot">
              <span>在桌订单 {{ openOrders.length }} 桌 · 可结算 {{ actionableOrders.checkout.length }}</span>
              <BaseButton to="/restaurant/personal" variant="text" size="sm">
                进入我的餐厅 →
              </BaseButton>
            </footer>
          </section>

          <section v-else-if="item.id === 'tasks-gifts'" class="ov-module rst-mod">
            <header class="rst-mod__head">
              <div class="rst-mod__title">
                <img src="/nav-icons/op-task.svg" alt="" width="18" height="18">
                <h3>任务与活动</h3>
              </div>
              <BaseButton to="/restaurant/plugins" variant="text" size="sm">
                餐厅活动 →
              </BaseButton>
            </header>

            <div class="rst-kpi-list">
              <div class="rst-kpi-row" :class="{ 'is-actionable': (overview?.tasksSummary?.claimable ?? 0) > 0 }">
                <div class="rst-kpi-row__main">
                  <span class="rst-kpi-row__icon"><span class="i-carbon-task" /></span>
                  <div class="rst-kpi-row__text">
                    <strong>
                      餐厅任务
                      <span v-if="(overview?.tasksSummary?.claimable ?? 0) > 0" class="rst-kpi-badge">待领 {{ overview.tasksSummary.claimable }}</span>
                    </strong>
                    <span class="rst-sub">共 {{ overview?.tasksSummary?.total ?? 0 }} 项，待领 {{ overview?.tasksSummary?.claimable ?? 0 }} 项</span>
                  </div>
                </div>
                <BaseButton
                  variant="secondary"
                  size="sm"
                  :disabled="busy || !(overview?.tasksSummary?.claimable > 0)"
                  @click="handleClaimTasks"
                >
                  领取任务
                </BaseButton>
              </div>
              <div class="rst-kpi-row" :class="{ 'is-actionable': (overview?.freeDailyGiftsCount ?? 0) > 0 }">
                <div class="rst-kpi-row__main">
                  <span class="rst-kpi-row__icon is-warm"><span class="i-carbon-gift" /></span>
                  <div class="rst-kpi-row__text">
                    <strong>
                      每日免费礼包
                      <span v-if="(overview?.freeDailyGiftsCount ?? 0) > 0" class="rst-kpi-badge">可领 {{ overview.freeDailyGiftsCount }}</span>
                    </strong>
                    <span class="rst-sub">今日可领 {{ overview?.freeDailyGiftsCount ?? 0 }} 份</span>
                  </div>
                </div>
                <BaseButton
                  variant="secondary"
                  size="sm"
                  :disabled="busy || !(overview?.freeDailyGiftsCount > 0)"
                  @click="handleClaimDailyGift"
                >
                  领取礼包
                </BaseButton>
              </div>
              <div class="rst-kpi-row" :class="{ 'is-actionable': (overview?.claimableEventsCount ?? 0) > 0 }">
                <div class="rst-kpi-row__main">
                  <span class="rst-kpi-row__icon is-blue"><span class="i-carbon-events" /></span>
                  <div class="rst-kpi-row__text">
                    <strong>
                      餐厅活动奖励
                      <span v-if="(overview?.claimableEventsCount ?? 0) > 0" class="rst-kpi-badge">待领 {{ overview.claimableEventsCount }}</span>
                    </strong>
                    <span class="rst-sub">进行中 {{ overview?.events ?? 0 }} 项，待领 {{ overview?.claimableEventsCount ?? 0 }} 档</span>
                  </div>
                </div>
                <BaseButton
                  variant="secondary"
                  size="sm"
                  :disabled="busy || !(overview?.claimableEventsCount > 0)"
                  @click="handleClaimEvents"
                >
                  一键领奖
                </BaseButton>
              </div>
              <div class="rst-kpi-row">
                <div class="rst-kpi-row__main">
                  <span class="rst-kpi-row__icon"><span class="i-carbon-box" /></span>
                  <div class="rst-kpi-row__text">
                    <strong>餐厅仓库道具</strong>
                    <span class="rst-sub">外卖与可用道具共 {{ overview?.usableItemsCount ?? 0 }} 件</span>
                  </div>
                </div>
                <BaseButton to="/restaurant/personal?tab=items" variant="secondary" size="sm">
                  前往使用
                </BaseButton>
              </div>
            </div>
          </section>

          <section v-else-if="item.id === 'staff-study'" class="ov-module rst-mod">
            <header class="rst-mod__head">
              <div class="rst-mod__title">
                <img src="/nav-icons/restaurant-staff.svg" alt="" width="18" height="18">
                <h3>员工与偷师</h3>
              </div>
              <div class="rst-mod__actions">
                <BaseButton
                  v-if="claimableWageIds.length"
                  variant="primary"
                  size="sm"
                  :disabled="busy"
                  @click="handleClaimWages"
                >
                  领工资 ({{ claimableWageIds.length }})
                </BaseButton>
                <BaseButton to="/restaurant/staff" variant="text" size="sm">
                  工作管理 →
                </BaseButton>
              </div>
            </header>

            <div class="rst-stat-grid">
              <div class="rst-stat-box">
                <span class="rst-stat-box__head"><span class="i-carbon-user-multiple is-ico" />店铺在职</span>
                <strong class="rst-kpi">{{ staffs.length }} / {{ maxStaffs || '—' }}</strong>
              </div>
              <div class="rst-stat-box">
                <span class="rst-stat-box__head"><span class="i-carbon-portfolio is-ico" />我的兼职</span>
                <strong class="rst-kpi">{{ myActiveJobs.length }}</strong>
              </div>
              <div class="rst-stat-box" :class="{ 'is-warm': readyStudyCount > 0 }">
                <span class="rst-stat-box__head"><span class="i-carbon-events is-ico" />偷师派遣</span>
                <strong class="rst-kpi">{{ activeStudyCount }} 进行 / {{ readyStudyCount }} 可收</strong>
              </div>
              <div class="rst-stat-box">
                <span class="rst-stat-box__head"><span class="i-carbon-user-follow is-ico" />好友餐厅</span>
                <strong class="rst-kpi">{{ overview?.friendsCount ?? 0 }} 家</strong>
              </div>
            </div>
            <footer class="rst-mod__foot">
              <span>基础时薪 {{ formatCount(profile?.baseWagePerHour || 0) }} 美食金币</span>
              <BaseButton to="/restaurant/friends" variant="text" size="sm">
                前往好友餐厅 →
              </BaseButton>
            </footer>
          </section>

          <section v-else-if="item.id === 'research-decor'" class="ov-module rst-mod">
            <header class="rst-mod__head">
              <div class="rst-mod__title">
                <img src="/nav-icons/restaurant-recipe.svg" alt="" width="18" height="18">
                <h3>研发与装修</h3>
              </div>
              <BaseButton to="/restaurant/recipes" variant="text" size="sm">
                菜谱研发 →
              </BaseButton>
            </header>

            <div class="rst-stat-grid">
              <div class="rst-stat-box">
                <span class="rst-stat-box__head"><span class="i-carbon-restaurant is-ico" />已掌握菜谱</span>
                <strong class="rst-kpi">{{ masteredCount }} / {{ dishes.length }}</strong>
              </div>
              <div class="rst-stat-box" :class="{ 'is-warm': researchableCount > 0 }">
                <span class="rst-stat-box__head"><span class="i-carbon-events is-ico" />当前可研发</span>
                <strong class="rst-kpi">{{ researchableCount }} 道</strong>
              </div>
              <div class="rst-stat-box">
                <span class="rst-stat-box__head"><span class="i-carbon-paint-brush is-ico" />装修等级 / 评分</span>
                <strong class="rst-kpi">Lv.{{ decorLevel }} · {{ formatCount(decorScore) }}</strong>
              </div>
              <div class="rst-stat-box">
                <span class="rst-stat-box__head"><span class="i-carbon-grid is-ico" />店铺规模</span>
                <strong class="rst-kpi">{{ expansionSize }}</strong>
              </div>
            </div>

            <div class="rst-bar-block">
              <div class="rst-bar-block__top">
                <span>菜谱收集进度</span>
                <span class="rst-num">{{ dishes.length ? Math.round(masteredCount / dishes.length * 100) : 0 }}%</span>
              </div>
              <div class="rst-bar">
                <div class="rst-bar__fill" :style="{ width: `${dishes.length ? (masteredCount / dishes.length * 100) : 0}%` }" />
              </div>
            </div>

            <footer class="rst-mod__foot">
              <span>{{ researchingDishes.length ? `研发中：${researchingDishes.map(d => d.name).join('、')}` : '当前无研发中菜品' }}</span>
              <BaseButton to="/restaurant/build" variant="text" size="sm">
                餐厅装修 →
              </BaseButton>
            </footer>
          </section>

          <RunLogPanel v-else-if="item.id === 'logs'" default-module="restaurant" />

          <section v-else-if="item.id === 'accounts'" class="ov-module rst-mod">
            <header class="rst-mod__head">
              <div class="rst-mod__title">
                <img src="/activity-assets/friend-recall/icon.png" alt="" width="18" height="18">
                <h3>多账号健康</h3>
              </div>
            </header>
            <EmptyState v-if="!accounts.length" title="暂无账号" description="在账号管理中添加账号" icon="i-carbon-user-avatar" />
            <div v-else class="rst-kpi-list">
              <button
                v-for="acc in accounts"
                :key="acc.id"
                type="button"
                class="rst-acc-row"
                :class="{ 'is-current': String(acc.id) === String(currentAccountId) }"
                @click="accountStore.selectAccount(String(acc.id))"
              >
                <span class="truncate font-medium">{{ acc.nick || acc.name || acc.id }}</span>
                <span class="rst-sub">{{ acc.running ? '运行中' : '已停止' }}</span>
              </button>
            </div>
          </section>
        </OverviewWidgetFrame>
      </div>

      <OverviewEditDock
        v-if="layout.editing.value"
        @open-drawer="layout.drawerOpen.value = true"
        @reset="layout.resetLayout()"
        @done="layout.editing.value = false"
      />
    </template>
  </div>
</template>

<style scoped>
.rst-overview {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rst-overview.is-editing-pad {
  padding-bottom: 84px;
}

.rst-mod {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  padding: 18px 20px;
}

.rst-mod__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-border);
}

.rst-mod__title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rst-mod__title h3 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.rst-mod__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rst-mod__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--ui-border);
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

.rst-slot-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rst-slot-tile {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-slot-tile__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rst-slot-tile__dish {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-slot-tile__img {
  border-radius: 8px;
  object-fit: contain;
  background: var(--ui-bg-soft);
  flex-shrink: 0;
}

.rst-kpi-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rst-kpi-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-kpi-row strong {
  display: block;
  font-size: var(--text-body, 13.5px);
  font-weight: var(--fw-600, 600);
  color: var(--ui-ink);
}

.rst-stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rst-stat-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-kpi {
  font-size: var(--text-kpi, 18px);
  font-weight: var(--fw-700, 700);
  color: var(--ui-ink);
  font-variant-numeric: tabular-nums;
}

.rst-sub {
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

.rst-num {
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
  color: var(--ui-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.rst-bar-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rst-bar-block__top {
  display: flex;
  justify-content: space-between;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

.rst-bar {
  height: 6px;
  width: 100%;
  overflow: hidden;
  border-radius: 999px;
  background: var(--progress-track);
}

.rst-bar__fill {
  height: 100%;
  border-radius: 999px;
  background: var(--progress-fill);
  transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rst-acc-row {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  font-size: var(--text-body, 13.5px);
  cursor: pointer;
}

.rst-acc-row.is-current {
  border-color: var(--ui-selected-border);
  background: var(--ui-selected-bg);
}

.rst-offline-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 120px;
  padding: 18px 14px;
  border: 1px dashed var(--ui-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
  text-align: center;
}

.rst-offline-box strong {
  font-size: var(--text-body, 13.5px);
  font-weight: var(--fw-600, 600);
  color: var(--ui-ink);
}

.rst-offline-box span {
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

@media (max-width: 639px) {
  .rst-slot-grid,
  .rst-stat-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<style scoped src="@/styles/overview-modules.css"></style>
