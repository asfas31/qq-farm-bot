<script setup lang="ts">
import NTab from '@/components/ui/NTab.vue'
import { storeToRefs } from 'pinia'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTabs from '@/components/PageTabs.vue'
import RestaurantGate from '@/components/restaurant/RestaurantGate.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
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

type TabKey = 'slots' | 'tasks' | 'items'
const activeTab = computed<TabKey>({
  get() {
    const q = String(route.query.tab || '')
    return q === 'tasks' || q === 'items' ? q : 'slots'
  },
  set(tab) {
    if (tab !== activeTab.value)
      void router.replace({ query: { ...route.query, tab } })
  },
})

const overview = computed(() => restaurantStore.pages.overview || null)
const tasksData = computed(() => restaurantStore.pages.tasks || null)
const itemsData = computed(() => restaurantStore.pages.items || null)
const busy = computed(() => restaurantStore.busy)
const loading = computed(() => Boolean(
  restaurantStore.loadingPages.overview
  || (activeTab.value === 'tasks' && restaurantStore.loadingPages.tasks)
  || (activeTab.value === 'items' && restaurantStore.loadingPages.items),
))

async function loadActive(silent = false, withOverview = true) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  const tasks: Promise<any>[] = []
  if (withOverview)
    tasks.push(restaurantStore.loadPage(id, 'overview', { silent }))
  if (activeTab.value === 'tasks')
    tasks.push(restaurantStore.loadPage(id, 'tasks', { silent }))
  else if (activeTab.value === 'items')
    tasks.push(restaurantStore.loadPage(id, 'items', { silent }))
  await Promise.all(tasks)
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void loadActive(false, true)
}, { immediate: true })

// 切换 tab 只加载该 tab 自己的数据，不再重复拉整套概览（概览包含十余个 RPC）
watch(activeTab, (tab) => {
  if (tab === 'slots')
    return
  void loadActive(true, false)
})

// 打开餐厅页时后端会让机器人留在餐厅场景迎客；只低频轮询轻量订单接口（单次 GetRestaurant），
// 失败时指数退避（15s→30s→60s），页面隐藏/离开时暂停；离开约 75 秒后自动回农场。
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

onMounted(() => {
  pollDisposed = false
  schedulePoll(ORDER_POLL_MS)
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onBeforeUnmount(() => {
  pollDisposed = true
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})

const profile = computed(() => overview.value?.profile || null)
const restaurant = computed(() => overview.value?.restaurant || null)
const dishes = computed<any[]>(() => overview.value?.dishes || [])
const dishMap = computed(() => new Map(dishes.value.map(d => [Number(d.dishId), d])))
const masteredDishes = computed(() => dishes.value.filter(d => Number(d.recipeState) === 2))

const mainSlots = computed<any[]>(() => restaurant.value?.dish_slots?.main_slot || [])
const sideSlots = computed<any[]>(() => restaurant.value?.dish_slots?.side_slot || [])
const openOrders = computed<any[]>(() => restaurant.value?.open_orders || [])

const renameOpen = ref(false)
const renameDraft = ref('')
const roleOpen = ref(false)
const selectedRoleId = ref(1)
const replaceSlotTarget = ref<{ slotId: number, slotType: '主餐' | '副餐', currentDishId: number } | null>(null)
const roles = computed<any[]>(() => overview.value?.roles || [])

function openRename() {
  renameDraft.value = String(profile.value?.name || '')
  renameOpen.value = true
}

function openRolePicker() {
  selectedRoleId.value = Number(profile.value?.characterId || roles.value[0]?.ID || 1)
  roleOpen.value = true
}

async function submitRole() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'setCharacter', { characterId: selectedRoleId.value }, ['overview'])
  if (res.ok) {
    toast.success('已切换店长形象')
    roleOpen.value = false
  }
  else {
    toast.error(res.error || '切换形象失败')
  }
}

async function submitRename() {
  const id = String(currentAccountId.value || '')
  const name = renameDraft.value.trim()
  if (!id || !name)
    return
  const res = await restaurantStore.runAction(id, 'renameRestaurant', { name }, ['overview'])
  if (res.ok) {
    toast.success(`餐厅已更名为「${name}」`)
    renameOpen.value = false
  }
  else {
    toast.error(res.error || '改名失败')
  }
}

async function processOrders() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const now = Date.now()
  const orders = openOrders.value
    .filter(r => Number(r.order_id) === 0 && Number(r.place_id) > 0 && Number(r.client_order_id) > 0)
    .map(r => ({ place_id: Number(r.place_id), client_order_id: Number(r.client_order_id) }))
  const checkoutOrderIds = openOrders.value
    .filter(r => Number(r.order_id) > 0 && Number(r.checkout_at_ms) > 0 && Number(r.checkout_at_ms) <= now + 1000)
    .map(r => Number(r.order_id))
  if (!orders.length && !checkoutOrderIds.length) {
    toast.info('当前暂无可上菜或可结账的订单')
    return
  }
  const res = await restaurantStore.runAction(id, 'processOrders', { orders, checkoutOrderIds }, ['overview'])
  if (res.ok)
    toast.success(`已处理 ${orders.length + checkoutOrderIds.length} 笔订单`)
  else
    toast.error(res.error || '处理订单失败')
}

async function restockAll() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'restockAll', {}, ['overview'])
  if (res.ok)
    toast.success('已完成全部餐槽补货')
  else
    toast.error(res.error || '补货失败')
}

async function restockSlot(slot: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const need = Math.max(1, Number(slot.capacity || 0) - Number(slot.remaining || 0))
  const res = await restaurantStore.runAction(id, 'restockDish', {
    slotId: Number(slot.slot_id),
    dishId: Number(slot.dish_id),
    count: need,
  }, ['overview'])
  if (res.ok)
    toast.success(`槽位 #${slot.slot_id} 已补货 ${need} 份`)
  else
    toast.error(res.error || '单槽补货失败')
}

async function recycleSlot(slot: any) {
  const id = String(currentAccountId.value || '')
  const count = Number(slot.remaining || 0)
  if (!id || count <= 0)
    return
  const res = await restaurantStore.runAction(id, 'recycleDish', {
    slotId: Number(slot.slot_id),
    dishId: Number(slot.dish_id),
    count,
  }, ['overview'])
  if (res.ok)
    toast.success(`已回收槽位 #${slot.slot_id} 剩余菜品`)
  else
    toast.error(res.error || '回收失败')
}

const replaceCandidates = computed(() => {
  if (!replaceSlotTarget.value)
    return []
  const wantSide = replaceSlotTarget.value.slotType === '副餐'
  return masteredDishes.value.filter((d) => {
    const t = String(d.type || '')
    if (!t)
      return true
    const isSide = t.includes('副') || t.includes('配')
    return wantSide ? isSide : !isSide
  })
})

async function confirmReplaceDish(dishId: number) {
  const id = String(currentAccountId.value || '')
  const target = replaceSlotTarget.value
  if (!id || !target)
    return
  const res = await restaurantStore.runAction(id, 'replaceDish', { slotId: target.slotId, dishId }, ['overview'])
  if (res.ok) {
    toast.success(`槽位 #${target.slotId} 已更换菜品`)
    replaceSlotTarget.value = null
  }
  else {
    toast.error(res.error || '更换菜品失败')
  }
}

const taskGroups = computed(() => {
  const d = tasksData.value
  if (!d)
    return []
  return [
    { key: 'daily', title: '每日任务', rows: d.dailyTasks || [] },
    { key: 'growth', title: '成长任务', rows: d.growthTasks || [] },
    { key: 'other', title: '其他任务', rows: d.otherTasks || [] },
  ].filter(g => g.rows.length > 0)
})

const freeDailyGifts = computed<any[]>(() => tasksData.value?.freeDailyGifts || [])
const usableItems = computed<any[]>(() => itemsData.value?.items || [])

function canClaimTask(task: any) {
  return !!task.is_unlocked && !task.is_claimed && Number(task.total_progress) > 0 && Number(task.progress) >= Number(task.total_progress)
}

async function claimAllTasks() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'claimTasks', {}, ['tasks', 'overview'])
  if (res.ok)
    toast.success('已完成可领任务领取')
  else
    toast.error(res.error || '任务领取失败')
}

async function claimOneTask(task: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const doShared = Number(task.share_multiple || 0) > 1
  const res = await restaurantStore.runAction(id, 'claimTask', { taskId: Number(task.id), doShared }, ['tasks', 'overview'])
  if (res.ok)
    toast.success(`已领取「${task.desc || `任务 #${task.id}`}」`)
  else
    toast.error(res.error || '领取失败')
}

async function claimDailyGift() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'claimDailyGift', {}, ['tasks', 'overview'])
  if (res.ok)
    toast.success('已领取每日免费礼包')
  else
    toast.error(res.error || '领取失败')
}

async function useItem(item: any, count: number) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'useItem', {
    itemId: Number(item.itemId),
    count,
    useConfigId: Number(item.useId || 0),
  }, ['items', 'overview'])
  if (res.ok)
    toast.success(`已使用 ${item.name} ×${count}`)
  else
    toast.error(res.error || '使用道具失败')
}

function slotPct(slot: any) {
  const cap = Number(slot.capacity || 0)
  return cap > 0 ? Math.min(100, Math.max(0, (Number(slot.remaining || 0) / cap) * 100)) : 0
}
</script>

<template>
  <div class="rst-page">
    <PageTabs v-model:value="activeTab">
      <NTab name="slots">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-restaurant" />餐槽与经营</span>
      </NTab>
      <NTab name="items">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-box" />餐厅仓库</span>
      </NTab>
      <NTab name="tasks">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-gift" />任务与福利</span>
      </NTab>
      <template #suffix>
        <RefreshButton :loading="loading" title="刷新餐厅数据" @click="loadActive(false)" />
      </template>
    </PageTabs>

    <RestaurantGate page="overview" subject="我的餐厅" @retry="loadActive(false)" @created="loadActive(false)">
      <template v-if="activeTab === 'slots'">
        <section class="farm-card rst-banner">
          <div class="rst-banner__info">
            <img src="/nav-icons/restaurant-hall.svg" alt="" width="24" height="24">
            <div>
              <div class="rst-banner__title-row">
                <h3>{{ profile?.name || '我的餐厅' }}</h3>
                <span class="rst-pill">Lv.{{ profile?.level ?? 0 }}</span>
                <span v-if="profile?.cuisineName" class="rst-pill">{{ profile.cuisineName }}</span>
              </div>
              <p class="rst-muted">
                当前在桌订单 {{ openOrders.length }} 桌 · 美食金币 {{ Number(overview?.currencies?.foodCoin || 0).toLocaleString('zh-CN') }}
              </p>
            </div>
          </div>
          <div class="rst-banner__actions">
            <BaseButton v-if="roles.length > 1" variant="secondary" size="sm" :disabled="busy" @click="openRolePicker">
              切换形象
            </BaseButton>
            <BaseButton variant="secondary" size="sm" :disabled="busy" @click="openRename">
              餐厅改名
            </BaseButton>
            <BaseButton variant="secondary" size="sm" :disabled="busy" @click="restockAll">
              一键补货
            </BaseButton>
            <BaseButton variant="primary" size="sm" :disabled="busy" @click="processOrders">
              处理上菜/结账
            </BaseButton>
          </div>
        </section>

        <div class="rst-slot-sections">
          <section class="farm-card rst-panel">
            <header class="rst-panel__head">
              <h3>主餐槽位</h3>
              <span class="rst-muted">{{ mainSlots.length }} 个槽位</span>
            </header>
            <div class="rst-cards">
              <article v-for="slot in mainSlots" :key="`m-${slot.slot_id}`" class="rst-slot-card">
                <div class="rst-slot-card__top">
                  <div class="rst-slot-card__dish">
                    <img
                      v-if="Number(slot.dish_id) > 0 && restaurantStore.dishIcon(Number(slot.dish_id))"
                      :src="restaurantStore.dishIcon(Number(slot.dish_id))"
                      alt=""
                      width="36"
                      height="36"
                      class="rst-dish-icon"
                    >
                    <div class="min-w-0">
                      <strong class="block truncate">{{ Number(slot.dish_id) > 0 ? (dishMap.get(Number(slot.dish_id))?.name || `菜品 #${slot.dish_id}`) : (slot.unlocked === false ? '未解锁' : '空槽位') }}</strong>
                      <span class="rst-muted">主餐 #{{ slot.slot_id }}</span>
                    </div>
                  </div>
                  <span class="rst-num">{{ slot.unlocked === false ? '未解锁' : `${slot.remaining || 0} / ${slot.capacity || 0}` }}</span>
                </div>
                <div class="rst-bar">
                  <div class="rst-bar__fill" :style="{ width: `${slotPct(slot)}%` }" />
                </div>
                <div v-if="slot.unlocked !== false" class="rst-slot-card__actions">
                  <BaseButton
                    variant="secondary"
                    size="sm"
                    :disabled="busy || Number(slot.dish_id) <= 0 || Number(slot.remaining) >= Number(slot.capacity)"
                    @click="restockSlot(slot)"
                  >
                    补满
                  </BaseButton>
                  <BaseButton
                    variant="secondary"
                    size="sm"
                    :disabled="busy"
                    @click="replaceSlotTarget = { slotId: Number(slot.slot_id), slotType: '主餐', currentDishId: Number(slot.dish_id) }"
                  >
                    换菜
                  </BaseButton>
                  <BaseButton
                    v-if="Number(slot.remaining) > 0"
                    variant="text"
                    size="sm"
                    :disabled="busy"
                    @click="recycleSlot(slot)"
                  >
                    回收
                  </BaseButton>
                </div>
              </article>
            </div>
          </section>

          <section class="farm-card rst-panel">
            <header class="rst-panel__head">
              <h3>副餐槽位</h3>
              <span class="rst-muted">{{ sideSlots.length }} 个槽位</span>
            </header>
            <div class="rst-cards">
              <article v-for="slot in sideSlots" :key="`s-${slot.slot_id}`" class="rst-slot-card">
                <div class="rst-slot-card__top">
                  <div class="rst-slot-card__dish">
                    <img
                      v-if="Number(slot.dish_id) > 0 && restaurantStore.dishIcon(Number(slot.dish_id))"
                      :src="restaurantStore.dishIcon(Number(slot.dish_id))"
                      alt=""
                      width="36"
                      height="36"
                      class="rst-dish-icon"
                    >
                    <div class="min-w-0">
                      <strong class="block truncate">{{ Number(slot.dish_id) > 0 ? (dishMap.get(Number(slot.dish_id))?.name || `菜品 #${slot.dish_id}`) : (slot.unlocked === false ? '未解锁' : '空槽位') }}</strong>
                      <span class="rst-muted">副餐 #{{ slot.slot_id }}</span>
                    </div>
                  </div>
                  <span class="rst-num">{{ slot.unlocked === false ? '未解锁' : `${slot.remaining || 0} / ${slot.capacity || 0}` }}</span>
                </div>
                <div class="rst-bar">
                  <div class="rst-bar__fill" :style="{ width: `${slotPct(slot)}%` }" />
                </div>
                <div v-if="slot.unlocked !== false" class="rst-slot-card__actions">
                  <BaseButton
                    variant="secondary"
                    size="sm"
                    :disabled="busy || Number(slot.dish_id) <= 0 || Number(slot.remaining) >= Number(slot.capacity)"
                    @click="restockSlot(slot)"
                  >
                    补满
                  </BaseButton>
                  <BaseButton
                    variant="secondary"
                    size="sm"
                    :disabled="busy"
                    @click="replaceSlotTarget = { slotId: Number(slot.slot_id), slotType: '副餐', currentDishId: Number(slot.dish_id) }"
                  >
                    换菜
                  </BaseButton>
                  <BaseButton
                    v-if="Number(slot.remaining) > 0"
                    variant="text"
                    size="sm"
                    :disabled="busy"
                    @click="recycleSlot(slot)"
                  >
                    回收
                  </BaseButton>
                </div>
              </article>
            </div>
          </section>
        </div>

        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>
                在桌顾客订单
                <span v-if="overview?.sceneHold?.active" class="rst-pill is-ready">迎客中</span>
              </h3>
              <p class="rst-muted">
                当前共 {{ openOrders.length }} 桌用餐或待上菜订单
              </p>
            </div>
            <BaseButton variant="secondary" size="sm" :disabled="busy || !openOrders.length" @click="processOrders">
              上菜 / 结账
            </BaseButton>
          </header>
          <EmptyState
            v-if="!openOrders.length"
            bare
            title="暂无在桌订单"
            description="打开本页时机器人会留在餐厅场景迎客，每 15 秒轻量刷新在桌订单，顾客到店后会显示在此处；离开约 75 秒后自动回农场"
            icon="i-carbon-receipt"
          />
          <div v-else class="rst-item-grid">
            <article v-for="order in openOrders" :key="order.order_id || `${order.place_id}-${order.client_order_id}`" class="rst-slot-card">
              <div class="rst-slot-card__top">
                <strong>座位 #{{ order.place_id }}</strong>
                <span class="rst-pill">
                  {{ Number(order.order_id) === 0 ? '待上菜' : (Number(order.checkout_at_ms) > 0 && Number(order.checkout_at_ms) <= Date.now() ? '可结账' : '用餐中') }}
                </span>
              </div>
              <p class="rst-muted">
                主餐：{{ dishMap.get(Number(order.main_dish_id))?.name || (order.main_dish_id ? `菜品 #${order.main_dish_id}` : '—') }}
                <template v-if="order.side_dish_id">
                  · 副餐：{{ dishMap.get(Number(order.side_dish_id))?.name || `菜品 #${order.side_dish_id}` }}
                </template>
              </p>
            </article>
          </div>
        </section>
      </template>

      <template v-else-if="activeTab === 'tasks'">
        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>每日免费礼包</h3>
              <p class="rst-muted">
                餐厅商城每日可免费领取的福利礼包
              </p>
            </div>
            <BaseButton variant="primary" size="sm" :disabled="busy || !freeDailyGifts.length" @click="claimDailyGift">
              {{ freeDailyGifts.length ? `一键领取 (${freeDailyGifts.length})` : '今日已领完' }}
            </BaseButton>
          </header>
          <div v-if="freeDailyGifts.length" class="rst-inline-chips">
            <span v-for="gift in freeDailyGifts" :key="gift.goodsId" class="rst-pill">{{ gift.name }}</span>
          </div>
        </section>

        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>餐厅日常与成长任务</h3>
              <p class="rst-muted">
                支持自动按任务分享倍率领取奖励
              </p>
            </div>
            <BaseButton variant="primary" size="sm" :disabled="busy" @click="claimAllTasks">
              一键领取全部可领
            </BaseButton>
          </header>

          <EmptyState v-if="!taskGroups.length" title="暂无餐厅任务" description="当前账号暂无可展示的餐厅任务" icon="i-carbon-task-complete" />
          <div v-else class="rst-task-groups">
            <div v-for="group in taskGroups" :key="group.key" class="rst-task-group">
              <h4>{{ group.title }}</h4>
              <div class="rst-task-list">
                <article v-for="task in group.rows" :key="task.id" class="rst-task-row">
                  <div class="rst-task-row__top">
                    <strong class="min-w-0 flex-1 truncate">{{ task.desc || `任务 #${task.id}` }}</strong>
                    <span class="rst-num">{{ task.progress || 0 }} / {{ task.total_progress || 0 }}</span>
                  </div>
                  <div class="rst-bar">
                    <div
                      class="rst-bar__fill"
                      :style="{ width: `${Number(task.total_progress) > 0 ? Math.min(100, (Number(task.progress || 0) / Number(task.total_progress)) * 100) : 0}%` }"
                    />
                  </div>
                  <div class="rst-task-row__foot">
                    <span class="rst-pill" :class="{ 'is-ready': canClaimTask(task) }">
                      {{ canClaimTask(task) ? '可领取' : (task.is_claimed ? '已领取' : '进行中') }}
                    </span>
                    <BaseButton
                      v-if="canClaimTask(task)"
                      variant="primary"
                      size="sm"
                      :disabled="busy"
                      @click="claimOneTask(task)"
                    >
                      领取
                    </BaseButton>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>
      </template>

      <template v-else>
        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>餐厅可用道具</h3>
              <p class="rst-muted">
                背包中可在餐厅场景使用的外卖包与互动道具
              </p>
            </div>
            <span class="rst-muted">共 {{ usableItems.length }} 种</span>
          </header>

          <EmptyState v-if="!usableItems.length" title="暂无可用餐厅道具" description="获得外卖道具或餐厅活动物品后会显示在这里" icon="i-carbon-box" />
          <div v-else class="rst-item-grid">
            <article v-for="item in usableItems" :key="item.itemId" class="rst-item-card">
              <div class="rst-item-card__top">
                <img
                  v-if="restaurantStore.itemIcon(item.itemId, item.image)"
                  :src="restaurantStore.itemIcon(item.itemId, item.image)"
                  alt=""
                  width="36"
                  height="36"
                  class="rst-dish-icon"
                >
                <div class="min-w-0 flex-1">
                  <strong class="block truncate">{{ item.name }}</strong>
                  <span class="rst-muted">{{ item.effect || '餐厅道具' }} · 持有 {{ item.count }}</span>
                </div>
              </div>
              <div class="rst-slot-card__actions">
                <BaseButton variant="secondary" size="sm" :disabled="busy || item.count <= 0" @click="useItem(item, 1)">
                  使用 1 个
                </BaseButton>
                <BaseButton v-if="item.count > 1" variant="primary" size="sm" :disabled="busy" @click="useItem(item, item.count)">
                  全部使用 ({{ item.count }})
                </BaseButton>
              </div>
            </article>
          </div>
        </section>
      </template>
    </RestaurantGate>

    <BaseModal :show="roleOpen" title="切换店长形象" @close="roleOpen = false">
      <div class="space-y-4">
        <div class="flex flex-wrap gap-2">
          <button
            v-for="role in roles"
            :key="role.ID"
            type="button"
            class="rst-picker-row"
            :class="{ 'is-current': Number(role.ID) === selectedRoleId }"
            @click="selectedRoleId = Number(role.ID)"
          >
            {{ role.name || `形象 #${role.ID}` }}
          </button>
        </div>
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" size="sm" @click="roleOpen = false">
            取消
          </BaseButton>
          <BaseButton variant="primary" size="sm" :loading="busy" @click="submitRole">
            确认切换
          </BaseButton>
        </div>
      </div>
    </BaseModal>

    <BaseModal :show="renameOpen" title="修改餐厅名称" @close="renameOpen = false">
      <div class="space-y-4">
        <BaseInput v-model="renameDraft" label="新餐厅名称" placeholder="输入新的餐厅名字" maxlength="16" />
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" size="sm" @click="renameOpen = false">
            取消
          </BaseButton>
          <BaseButton variant="primary" size="sm" :loading="busy" @click="submitRename">
            确认修改
          </BaseButton>
        </div>
      </div>
    </BaseModal>

    <BaseModal :show="!!replaceSlotTarget" :title="`更换${replaceSlotTarget?.slotType || ''}槽位 #${replaceSlotTarget?.slotId || ''}`" @close="replaceSlotTarget = null">
      <div class="rst-picker-list">
        <EmptyState v-if="!replaceCandidates.length" title="暂无已掌握菜品" description="请先在菜谱研发中掌握对应类型的菜品" icon="i-carbon-book" />
        <button
          v-for="dish in replaceCandidates"
          :key="dish.dishId"
          type="button"
          class="rst-picker-row"
          :class="{ 'is-current': dish.dishId === replaceSlotTarget?.currentDishId }"
          :disabled="busy"
          @click="confirmReplaceDish(dish.dishId)"
        >
          <img
            v-if="restaurantStore.dishIcon(dish.dishId)"
            :src="restaurantStore.dishIcon(dish.dishId)"
            alt=""
            width="32"
            height="32"
            class="rst-dish-icon"
          >
          <div class="min-w-0 flex-1 text-left">
            <strong class="block truncate">{{ dish.name }}</strong>
            <span class="rst-muted">售价 {{ dish.sellPrice || '—' }} · 经验 {{ dish.exp || 0 }}</span>
          </div>
          <span class="rst-pill">{{ dish.dishId === replaceSlotTarget?.currentDishId ? '在售' : '上架' }}</span>
        </button>
      </div>
    </BaseModal>
  </div>
</template>

<style scoped>
.rst-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rst-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 20px;
}

.rst-banner__info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rst-banner__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rst-banner__title-row h3 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-700, 700);
  color: var(--ui-ink);
}

.rst-banner__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-slot-sections {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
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
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-border);
}

.rst-panel__head h3 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.rst-cards {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rst-slot-card,
.rst-task-row,
.rst-item-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-task-row {
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 10px;
}

.rst-task-row__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rst-pill.is-ready {
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
}

.rst-slot-card__top,
.rst-item-card__top,
.rst-task-row__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.rst-slot-card__dish {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-slot-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-dish-icon {
  border-radius: 10px;
  object-fit: contain;
  background: var(--ui-bg-soft);
  flex-shrink: 0;
}

.rst-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ui-bg-soft);
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
}

.rst-inline-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-muted {
  margin: 0;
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
}

.rst-task-groups {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rst-task-group h4 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: var(--fw-600, 600);
  color: var(--ui-muted);
}

.rst-task-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-item-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-picker-list {
  display: flex;
  max-height: 55vh;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}

.rst-picker-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  cursor: pointer;
}

.rst-picker-row.is-current {
  border-color: var(--ui-selected-border);
  background: var(--ui-selected-bg);
}

@media (max-width: 1199px) {
  .rst-slot-sections {
    grid-template-columns: minmax(0, 1fr);
  }

  .rst-task-list,
  .rst-item-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-task-list,
  .rst-item-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
