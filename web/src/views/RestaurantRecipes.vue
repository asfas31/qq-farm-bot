<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import RestaurantGate from '@/components/restaurant/RestaurantGate.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import BaseSelect from '@/components/ui/BaseSelect.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'
import { useAccountStore } from '@/stores/account'
import { useRestaurantStore } from '@/stores/restaurant'
import { useStatusStore } from '@/stores/status'
import { useToastStore } from '@/stores/toast'

const accountStore = useAccountStore()
const statusStore = useStatusStore()
const restaurantStore = useRestaurantStore()
const toast = useToastStore()

const { currentAccountId } = storeToRefs(accountStore)
const { currentAccountConnected: isOnline } = storeToRefs(statusStore)

const data = computed(() => restaurantStore.pages.recipes || null)
const loading = computed(() => Boolean(restaurantStore.loadingPages.recipes))
const busy = computed(() => restaurantStore.busy)

const selectedCuisineFilter = ref<number>(0)
const dishTypeFilter = ref<'all' | '主餐' | '配餐'>('all')
const stateFilter = ref<'all' | '1' | '4' | '2' | '3'>('all')
const keyword = ref('')
const switchCuisineOpen = ref(false)
const nextCuisineId = ref<number>(1)
const slotPickDish = ref<any>(null)
const trialDish = ref<any>(null)
const trialPickedIds = ref<number[]>([])

async function refresh(silent = false) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  await restaurantStore.loadPage(id, 'recipes', { silent })
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void refresh(false)
}, { immediate: true })

const cuisines = computed<any[]>(() => data.value?.cuisines || [])
const dishes = computed<any[]>(() => data.value?.dishes || [])
const currentCuisineId = computed(() => Number(data.value?.cuisineId || 0))
const currentCuisineName = computed(() => data.value?.cuisine?.name || '未选择菜系')

const cuisineNameById = computed(() => new Map(cuisines.value.map(c => [Number(c.cuisine_id), String(c.name)])))

const masteredCount = computed(() => dishes.value.filter(d => Number(d.recipeState) === 2).length)
const researchableCount = computed(() => dishes.value.filter(d => Number(d.recipeState) === 1).length)
const researchingCount = computed(() => dishes.value.filter(d => Number(d.recipeState) === 4).length)

const filteredDishes = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  const stateRank = (state: number) => (state === 4 ? 0 : state === 1 ? 1 : state === 2 ? 2 : state === 3 ? 3 : 4)
  return dishes.value
    .filter((dish) => {
      if (selectedCuisineFilter.value > 0 && Number(dish.cuisineId) !== selectedCuisineFilter.value)
        return false
      if (dishTypeFilter.value !== 'all') {
        const t = String(dish.type || '')
        const isSide = t.includes('副') || t.includes('配')
        if (dishTypeFilter.value === '主餐' && isSide)
          return false
        if (dishTypeFilter.value === '配餐' && !isSide)
          return false
      }
      if (stateFilter.value !== 'all' && String(dish.recipeState) !== stateFilter.value)
        return false
      if (kw && !String(dish.name || '').toLowerCase().includes(kw))
        return false
      return true
    })
    .sort((a, b) => {
      const rankDiff = stateRank(Number(a.recipeState)) - stateRank(Number(b.recipeState))
      if (rankDiff !== 0)
        return rankDiff
      const aCur = Number(a.cuisineId) === currentCuisineId.value ? 0 : 1
      const bCur = Number(b.cuisineId) === currentCuisineId.value ? 0 : 1
      if (aCur !== bCur)
        return aCur - bCur
      return Number(a.dishId) - Number(b.dishId)
    })
})

const dishTypeOptions = [
  { label: '全部餐型', value: 'all' },
  { label: '主餐', value: '主餐' },
  { label: '配餐', value: '配餐' },
]

function parseCandidateIngredientIds(dish: any): number[] {
  const raw = String(dish?.candidateIngredients || '').trim()
  if (!raw)
    return restaurantStore.catalog?.dishes.get(Number(dish?.dishId))?.candidates || []
  return raw.split(/[;；,，|]/).map(Number).filter(n => Number.isFinite(n) && n > 0)
}

function ingredientName(id: number) {
  return restaurantStore.catalog?.ingredients.get(Number(id))?.name || `食材 #${id}`
}

function openTrialModal(dish: any) {
  trialDish.value = dish
  trialPickedIds.value = []
}

function toggleTrialIngredient(id: number) {
  const idx = trialPickedIds.value.indexOf(id)
  if (idx >= 0) {
    trialPickedIds.value.splice(idx, 1)
    return
  }
  const limit = Number(trialDish.value?.ingredientCount || 3)
  if (trialPickedIds.value.length >= limit)
    trialPickedIds.value.shift()
  trialPickedIds.value.push(id)
}

async function submitTrial() {
  const id = String(currentAccountId.value || '')
  if (!id || !trialDish.value || !trialPickedIds.value.length)
    return
  const res = await restaurantStore.runAction(id, 'trialRecipe', {
    dishId: Number(trialDish.value.dishId),
    ingredientIds: [...trialPickedIds.value],
  }, ['recipes', 'overview'])
  if (res.ok) {
    toast.success(`已提交「${trialDish.value.name}」试菜`)
    trialDish.value = null
  }
  else {
    toast.error(res.error || '试菜失败')
  }
}

const stateTabs = [
  { key: 'all', label: '全部' },
  { key: '1', label: '可研发' },
  { key: '4', label: '研发中' },
  { key: '2', label: '已掌握' },
  { key: '3', label: '待解锁' },
] as const

function stateLabel(state: number) {
  return ['未解锁', '可研发', '已掌握', '等级不足', '研发中'][state] || '未知'
}

function stateTone(state: number) {
  if (state === 2)
    return 'is-done'
  if (state === 4)
    return 'is-working'
  if (state === 1)
    return 'is-ready'
  return ''
}

const cuisineOptions = computed(() => [
  { label: '全部菜系', value: 0 },
  ...cuisines.value.map(c => ({ label: c.name, value: Number(c.cuisine_id) })),
])

const unlockedSlotsForPick = computed<any[]>(() => {
  const slots = data.value?.slots
  if (!slots || !slotPickDish.value)
    return []
  const t = String(slotPickDish.value.type || '')
  const isSide = t.includes('副') || t.includes('配')
  const list = isSide ? (slots.side_slot || []) : (slots.main_slot || [])
  return list.filter((s: any) => s.unlocked !== false)
})

function formatCostText(raw?: string) {
  if (!raw)
    return ''
  return String(raw)
    .split(';')
    .map((seg) => {
      const [idStr, cntStr] = seg.split(':')
      const id = Number(idStr)
      const cnt = Number(cntStr)
      if (!id || !cnt)
        return seg
      const name = id === 1034 ? '美食金币' : id === 1001 ? '金币' : id === 1002 ? '点券' : id === 1005 ? '金豆豆' : `道具 #${id}`
      return `${name} ×${cnt.toLocaleString('zh-CN')}`
    })
    .join('、')
}

async function researchDish(dish: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'researchRecipe', { dishId: Number(dish.dishId) }, ['recipes', 'overview'])
  if (res.ok)
    toast.success(`已开始研发「${dish.name}」`)
  else
    toast.error(res.error || '开始研发失败')
}

async function speedUpDish(dish: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'speedUpResearch', { dishId: Number(dish.dishId), count: 1 }, ['recipes', 'overview'])
  if (res.ok)
    toast.success(`已加速研发「${dish.name}」`)
  else
    toast.error(res.error || '加速失败')
}

async function revealDish(dish: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'revealRecipe', { dishId: Number(dish.dishId) }, ['recipes'])
  if (res.ok)
    toast.success(`已揭示「${dish.name}」配方提示`)
  else
    toast.error(res.error || '揭示失败')
}

async function placeDishToSlot(slotId: number) {
  const id = String(currentAccountId.value || '')
  if (!id || !slotPickDish.value)
    return
  const dish = slotPickDish.value
  const res = await restaurantStore.runAction(id, 'replaceDish', { slotId, dishId: Number(dish.dishId) }, ['recipes', 'overview'])
  if (res.ok) {
    toast.success(`「${dish.name}」已上架至槽位 #${slotId}`)
    slotPickDish.value = null
  }
  else {
    toast.error(res.error || '上架失败')
  }
}

function openSwitchCuisine() {
  nextCuisineId.value = currentCuisineId.value || Number(cuisines.value[0]?.cuisine_id || 1)
  switchCuisineOpen.value = true
}

async function confirmSwitchCuisine() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'selectCuisine', { cuisineId: nextCuisineId.value }, ['recipes', 'overview'])
  if (res.ok) {
    toast.success('已切换主菜系')
    switchCuisineOpen.value = false
  }
  else {
    toast.error(res.error || '切换主菜系失败')
  }
}
</script>

<template>
  <div class="rst-page">
    <RestaurantGate page="recipes" subject="菜谱研发进度" @retry="refresh(false)" @created="refresh(false)">
      <section class="farm-card rst-toolbar-card">
        <div class="rst-toolbar-card__top">
          <div class="rst-summary-info">
            <img src="/nav-icons/restaurant-recipe.svg" alt="" width="22" height="22">
            <div>
              <h3>{{ currentCuisineName }}</h3>
              <p class="rst-muted">
                已掌握 {{ masteredCount }} / {{ dishes.length }} 道 · 可研发 {{ researchableCount }} · 研发中 {{ researchingCount }}
              </p>
            </div>
          </div>
          <div class="rst-toolbar-card__actions">
            <BaseButton variant="secondary" size="sm" :disabled="busy" @click="openSwitchCuisine">
              切换主菜系
            </BaseButton>
            <RefreshButton :loading="loading" title="刷新菜谱进度" @click="refresh(false)" />
          </div>
        </div>

        <div class="rst-filter-row">
          <div v-liquid-pill="'999px'" class="segmented-pill" role="tablist" aria-label="按菜谱状态筛选">
            <button
              v-for="tab in stateTabs"
              :key="tab.key"
              type="button"
              role="tab"
              :aria-selected="stateFilter === tab.key"
              :class="{ 'is-active': stateFilter === tab.key }"
              @click="stateFilter = tab.key"
            >
              <span>{{ tab.label }}</span>
            </button>
          </div>

          <div class="rst-filter-inputs">
            <BaseSelect v-model="dishTypeFilter" :options="dishTypeOptions" class="rst-type-select" />
            <BaseSelect v-model="selectedCuisineFilter" :options="cuisineOptions" class="rst-cuisine-select" />
            <BaseInput v-model="keyword" placeholder="搜索菜品名称" clearable class="rst-search-input" />
          </div>
        </div>
      </section>

      <EmptyState
        v-if="!filteredDishes.length"
        title="暂无匹配菜品"
        description="调整菜系、状态筛选或搜索关键词后查看"
        icon="i-carbon-chemistry"
      />
      <div v-else class="rst-dish-grid">
        <article v-for="dish in filteredDishes" :key="dish.dishId" class="farm-card rst-dish-card">
          <div class="rst-dish-card__head">
            <img
              v-if="restaurantStore.dishIcon(dish.dishId)"
              :src="restaurantStore.dishIcon(dish.dishId)"
              alt=""
              width="44"
              height="44"
              loading="lazy"
              class="rst-dish-icon"
            >
            <div class="min-w-0 flex-1">
              <div class="rst-dish-card__title-row">
                <strong class="truncate">{{ dish.name }}</strong>
                <span class="rst-state" :class="stateTone(Number(dish.recipeState))">
                  {{ stateLabel(Number(dish.recipeState)) }}
                </span>
              </div>
              <p class="rst-muted">
                {{ cuisineNameById.get(Number(dish.cuisineId)) || '菜系' }} · {{ dish.type || '主餐' }} · 售价 {{ formatCostText(dish.sellPrice) || '—' }} · 经验 {{ dish.exp || 0 }}
              </p>
              <p v-if="dish.researchProgress?.endAtMs" class="rst-muted">
                预计完成：{{ new Date(Number(dish.researchProgress.endAtMs)).toLocaleString() }}
              </p>
            </div>
          </div>

          <div v-if="Number(dish.proficiencyCap) > 0" class="rst-prof">
            <div class="rst-prof__row">
              <span>熟练度</span>
              <span class="rst-num">{{ dish.proficiency || 0 }} / {{ dish.proficiencyCap }}</span>
            </div>
            <div class="rst-bar">
              <div
                class="rst-bar__fill"
                :style="{ width: `${Math.min(100, (Number(dish.proficiency || 0) / Number(dish.proficiencyCap)) * 100)}%` }"
              />
            </div>
          </div>

          <div class="rst-dish-card__foot">
            <span class="rst-muted truncate">{{ dish.cond || (dish.researchCost ? `研发消耗 ${formatCostText(dish.researchCost)}` : '常规研发') }}</span>
            <div class="rst-dish-card__btns">
              <BaseButton v-if="Number(dish.recipeState) === 1" variant="primary" size="sm" :disabled="busy" @click="researchDish(dish)">
                研发
              </BaseButton>
              <BaseButton v-if="Number(dish.recipeState) === 1 && parseCandidateIngredientIds(dish).length" variant="secondary" size="sm" :disabled="busy" @click="openTrialModal(dish)">
                试菜
              </BaseButton>
              <BaseButton v-if="Number(dish.recipeState) === 1" variant="text" size="sm" :disabled="busy" @click="revealDish(dish)">
                揭示
              </BaseButton>
              <BaseButton v-if="Number(dish.recipeState) === 4" variant="primary" size="sm" :disabled="busy" @click="speedUpDish(dish)">
                加速
              </BaseButton>
              <BaseButton v-if="Number(dish.recipeState) === 2" variant="secondary" size="sm" :disabled="busy" @click="slotPickDish = dish">
                上架
              </BaseButton>
            </div>
          </div>
        </article>
      </div>
    </RestaurantGate>

    <BaseModal :show="switchCuisineOpen" title="切换餐厅主菜系" @close="switchCuisineOpen = false">
      <div class="space-y-4">
        <p class="rst-muted">
          已使用切换次数：{{ data?.cuisineChangesUsed ?? 0 }} 次。切换后将以目标菜系为主推进研发。
        </p>
        <BaseSelect
          v-model="nextCuisineId"
          label="目标主菜系"
          :options="cuisines.map(c => ({ label: c.name, value: Number(c.cuisine_id) }))"
        />
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" size="sm" @click="switchCuisineOpen = false">
            取消
          </BaseButton>
          <BaseButton variant="primary" size="sm" :loading="busy" @click="confirmSwitchCuisine">
            确认切换
          </BaseButton>
        </div>
      </div>
    </BaseModal>

    <BaseModal :show="!!trialDish" :title="`试菜：${trialDish?.name || ''}`" @close="trialDish = null">
      <div class="space-y-4">
        <p class="rst-muted">
          从候选食材中选择 {{ trialDish?.ingredientCount || 2 }} 种组合试菜：
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="ingId in parseCandidateIngredientIds(trialDish)"
            :key="ingId"
            type="button"
            class="rst-slot-pick"
            :class="{ 'is-picked': trialPickedIds.includes(ingId) }"
            @click="toggleTrialIngredient(ingId)"
          >
            {{ ingredientName(ingId) }}
          </button>
        </div>
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" size="sm" @click="trialDish = null">
            取消
          </BaseButton>
          <BaseButton variant="primary" size="sm" :loading="busy" :disabled="!trialPickedIds.length" @click="submitTrial">
            提交试菜
          </BaseButton>
        </div>
      </div>
    </BaseModal>

    <BaseModal :show="!!slotPickDish" :title="`上架「${slotPickDish?.name || ''}」`" @close="slotPickDish = null">
      <div class="space-y-3">
        <p class="rst-muted">
          选择要替换的已解锁{{ slotPickDish?.type || '主餐' }}槽位：
        </p>
        <EmptyState v-if="!unlockedSlotsForPick.length" title="无可用槽位" description="当前没有已解锁的对应类型餐槽" icon="i-carbon-restaurant" />
        <div v-else class="grid grid-cols-1 gap-2">
          <button
            v-for="slot in unlockedSlotsForPick"
            :key="slot.slot_id"
            type="button"
            class="rst-slot-pick"
            :disabled="busy"
            @click="placeDishToSlot(Number(slot.slot_id))"
          >
            <span>槽位 #{{ slot.slot_id }}</span>
            <span class="rst-muted">库存 {{ slot.remaining || 0 }} / {{ slot.capacity || 0 }}</span>
          </button>
        </div>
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

.rst-toolbar-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
}

.rst-toolbar-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-border);
}

.rst-summary-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rst-summary-info h3 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.rst-toolbar-card__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rst-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.rst-filter-inputs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.rst-type-select {
  width: 120px;
}

.rst-cuisine-select {
  width: 152px;
}

.rst-search-input {
  width: 200px;
}

.rst-dish-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.rst-dish-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.rst-dish-card__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rst-dish-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-dish-icon {
  border-radius: 10px;
  object-fit: contain;
  background: var(--ui-bg-soft);
  flex-shrink: 0;
}

.rst-state {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ui-bg-soft);
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: var(--fw-600, 600);
}

.rst-state.is-done {
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
}

.rst-state.is-ready {
  background: var(--ui-blue-soft);
  color: var(--ui-blue);
}

.rst-state.is-working {
  background: var(--ui-warning-soft);
  color: var(--ui-warning);
}

.rst-prof {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rst-prof__row {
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
}

.rst-dish-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--ui-border);
}

.rst-dish-card__btns {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.rst-muted {
  margin: 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

.rst-num {
  font-variant-numeric: tabular-nums;
  font-weight: var(--fw-600, 600);
  color: var(--ui-ink);
}

.rst-slot-pick {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  font-size: var(--text-body, 13.5px);
  cursor: pointer;
}

.rst-slot-pick.is-picked {
  border-color: var(--theme-primary);
  background: var(--ui-selected-bg);
  color: var(--ui-selected-ink);
}

@media (max-width: 1279px) {
  .rst-dish-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-dish-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .rst-cuisine-select,
  .rst-search-input {
    width: 100%;
  }
}
</style>
