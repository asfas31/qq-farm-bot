<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'

interface RestaurantCurrency {
  id: number
  name: string
  desc: string
  icon: string
}

interface RestaurantCuisine {
  id: number
  name: string
  desc: string
  recommendNames: string[]
  initialRecipeId: number
  signatureRecipeIds: number[]
  banner: string
  dishCount: number
}

interface RestaurantDish {
  id: number
  type: '主餐' | '副餐' | string
  cuisineId: number
  cuisineName: string
  name: string
  level: number
  sell: number
  buy: number
  exp: number
  cookSec: number
  diningSec: number
  researchCost: number
  studySec: number
  profCap: number
  ingCount: number
  candidates: number[]
  hintCost: number
  desc: string
  icon: string
  missingImage?: boolean
}

interface RestaurantIngredient {
  id: number
  type: number
  typeName: string
  name: string
  bundle: string
  icon: string
  missingImage?: boolean
}

interface RestaurantFurniture {
  id: number
  name: string
  type: string
  score: number
  w: number
  h: number
  defaultSkins: number[]
  icon: string
  price: number | null
  cur: number | null
  curName: string | null
  level: number | null
  limit: number | null
}

interface RestaurantSkin {
  id: number
  name: string
  furnitureId: number
  furnitureName: string
  type: string
  score: number
  isDisabled: boolean
  icon: string
  price: number | null
  cur: number | null
  curName: string | null
  level: number | null
  limit: number | null
}

interface RestaurantSkinSet {
  id: number
  name: string
  parts: Array<{ furnitureId: number, skinId: number, furnitureName: string, skinName: string }>
}

interface RestaurantBuff {
  id: number
  name: string
  attrType: string
  opType: string
  value: number
  desc: string
  extraWageRate?: number | null
}

interface RestaurantStaffJob {
  key: string
  name: string
  skins: Array<{ id: number, name: string, staffType: string }>
}

interface RestaurantLevelRow {
  level: number
  exp: number
  employeeLimit: number
  takeoutSales: number
  baseWagePerHour: number
  diningTimeMs: number
  seatPatienceMs: number
  totalLimit: number
  enterIntervalMs: number
}

interface RestaurantExpansionRow {
  times: number
  size: number
  level: number
  decorLevel: number
  conds: string
  cost: number
}

interface RestaurantDataset {
  generatedAt: string
  overview: {
    dishCount: number
    mainCount: number
    sideCount: number
    ingredientCount: number
    furnitureCount: number
    skinCount: number
    cuisineCount: number
    levelMax: number
    staffPerJob: number
    buffCount: number
  }
  currencies: RestaurantCurrency[]
  cuisines: RestaurantCuisine[]
  dishes: RestaurantDish[]
  ingredients: RestaurantIngredient[]
  furniture: RestaurantFurniture[]
  skins: RestaurantSkin[]
  skinSets: RestaurantSkinSet[]
  furnitureBuffs: RestaurantBuff[]
  decorLevels: Array<{ level: number, coinPct: number, expPct: number }>
  staff: {
    jobs: RestaurantStaffJob[]
    tiers: Array<{ id: number, name: string, hireSec: number }>
    dailyBuffs: RestaurantBuff[]
  }
  levels: RestaurantLevelRow[]
  expansion: RestaurantExpansionRow[]
  takeout: Array<{ id: number, name: string, desc: string, saleAdditions: number, icon: string }>
  trash: {
    kinds: Array<{ id: number, icon: string }>
    drops: Array<{ id: number, name: string, icon: string }>
  }
  props: Array<{ id: number, type: number, name: string, desc: string, icon: string }>
  cfg: Array<{ key: string, desc: string, value: string | number }>
}

type SectionKey = 'dishes' | 'ingredients' | 'decor' | 'staff' | 'levels'
type DishSortKey = 'default' | 'level' | 'sell' | 'exp' | 'cookSec'
type DecorSubKey = 'sets' | 'furniture' | 'skins'

let cachedDataset: RestaurantDataset | null = null

const loading = ref(false)
const loadError = ref('')
const dataset = shallowRef<RestaurantDataset | null>(cachedDataset)

const section = ref<SectionKey>('dishes')
const selectedCuisine = ref<number>(0) // 0 = 全部菜系
const dishTypeFilter = ref<'all' | '主餐' | '副餐'>('all')
const dishSort = ref<DishSortKey>('default')
const dishKeyword = ref('')
const filterIngredientId = ref<number | null>(null)
const dishLimit = ref(48)

const ingredientTypeFilter = ref<string>('all')
const ingredientKeyword = ref('')

const decorSub = ref<DecorSubKey>('sets')
const decorTypeFilter = ref<string>('all')
const decorKeyword = ref('')
const decorLimit = ref(48)

const levelRange = ref<'all' | '1-25' | '26-50' | '51-75' | '76-100'>('1-25')
const failedImages = ref<Record<string, boolean>>({})

async function loadDataset(force = false) {
  if (!force && cachedDataset) {
    dataset.value = cachedDataset
    return
  }
  loading.value = true
  loadError.value = ''
  try {
    const res = await fetch('/rst-assets/restaurant.json')
    if (!res.ok)
      throw new Error(`HTTP ${res.status}`)
    const data = await res.json() as RestaurantDataset
    cachedDataset = data
    dataset.value = data
  }
  catch (err: any) {
    loadError.value = err?.message || '餐厅图鉴数据加载失败'
  }
  finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadDataset()
})

function assetUrl(rel?: string) {
  if (!rel)
    return ''
  return rel.startsWith('/') ? rel : `/${rel}`
}

function formatNum(value: number | null | undefined) {
  const n = Number(value)
  if (!Number.isFinite(n))
    return '—'
  return Math.trunc(n).toLocaleString('zh-CN')
}

function formatDurationSec(sec: number | null | undefined) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  if (s === 0)
    return '即时'
  if (s < 60)
    return `${s}秒`
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m < 60)
    return r ? `${m}分${r}秒` : `${m}分`
  const h = Math.floor(m / 60)
  const rm = m % 60
  return rm ? `${h}时${rm}分` : `${h}时`
}

const ingredientById = computed(() => {
  const map = new Map<number, RestaurantIngredient>()
  for (const row of dataset.value?.ingredients || [])
    map.set(row.id, row)
  return map
})

const skinById = computed(() => {
  const map = new Map<number, RestaurantSkin>()
  for (const row of dataset.value?.skins || [])
    map.set(row.id, row)
  return map
})

const ingredientUsageCount = computed(() => {
  const counts = new Map<number, number>()
  for (const dish of dataset.value?.dishes || []) {
    for (const id of dish.candidates || [])
      counts.set(id, (counts.get(id) || 0) + 1)
  }
  return counts
})

const activeCuisineInfo = computed(() =>
  selectedCuisine.value > 0
    ? (dataset.value?.cuisines || []).find(c => c.id === selectedCuisine.value) || null
    : null,
)

const filteredDishes = computed(() => {
  const list = dataset.value?.dishes || []
  const kw = dishKeyword.value.trim().toLowerCase()
  const matched = list.filter((dish) => {
    if (selectedCuisine.value > 0 && dish.cuisineId !== selectedCuisine.value)
      return false
    if (dishTypeFilter.value !== 'all' && dish.type !== dishTypeFilter.value)
      return false
    if (filterIngredientId.value !== null && !(dish.candidates || []).includes(filterIngredientId.value))
      return false
    if (kw) {
      const hitName = dish.name.toLowerCase().includes(kw) || dish.cuisineName.toLowerCase().includes(kw)
      const hitIng = (dish.candidates || []).some(id => ingredientById.value.get(id)?.name.toLowerCase().includes(kw))
      if (!hitName && !hitIng)
        return false
    }
    return true
  })
  if (dishSort.value === 'level')
    return [...matched].sort((a, b) => a.level - b.level || a.id - b.id)
  if (dishSort.value === 'sell')
    return [...matched].sort((a, b) => b.sell - a.sell || a.id - b.id)
  if (dishSort.value === 'exp')
    return [...matched].sort((a, b) => b.exp - a.exp || a.id - b.id)
  if (dishSort.value === 'cookSec')
    return [...matched].sort((a, b) => a.cookSec - b.cookSec || a.id - b.id)
  return matched
})

const visibleDishes = computed(() => filteredDishes.value.slice(0, dishLimit.value))

watch([selectedCuisine, dishTypeFilter, dishSort, dishKeyword, filterIngredientId], () => {
  dishLimit.value = 48
})

const ingredientTypes = computed(() => {
  const set = new Set<string>()
  for (const row of dataset.value?.ingredients || []) {
    if (row.typeName)
      set.add(row.typeName)
  }
  return ['all', ...set]
})

const filteredIngredients = computed(() => {
  const list = dataset.value?.ingredients || []
  const kw = ingredientKeyword.value.trim().toLowerCase()
  return list.filter((item) => {
    if (ingredientTypeFilter.value !== 'all' && item.typeName !== ingredientTypeFilter.value)
      return false
    if (kw && !item.name.toLowerCase().includes(kw) && !String(item.id).includes(kw))
      return false
    return true
  })
})

const decorTypes = computed(() => {
  const set = new Set<string>()
  for (const row of dataset.value?.furniture || []) {
    if (row.type)
      set.add(row.type)
  }
  return ['all', ...set]
})

const filteredFurniture = computed(() => {
  const list = dataset.value?.furniture || []
  const kw = decorKeyword.value.trim().toLowerCase()
  return list.filter((row) => {
    if (decorTypeFilter.value !== 'all' && row.type !== decorTypeFilter.value)
      return false
    if (kw && !row.name.toLowerCase().includes(kw) && !row.type.toLowerCase().includes(kw))
      return false
    return true
  })
})

const filteredSkins = computed(() => {
  const list = (dataset.value?.skins || []).filter(s => !s.isDisabled)
  const kw = decorKeyword.value.trim().toLowerCase()
  return list.filter((row) => {
    if (decorTypeFilter.value !== 'all' && row.type !== decorTypeFilter.value)
      return false
    if (kw && !row.name.toLowerCase().includes(kw) && !row.furnitureName.toLowerCase().includes(kw))
      return false
    return true
  })
})

const visibleSkins = computed(() => filteredSkins.value.slice(0, decorLimit.value))
watch([decorSub, decorTypeFilter, decorKeyword], () => {
  decorLimit.value = 48
})

const filteredLevels = computed(() => {
  const rows = dataset.value?.levels || []
  if (levelRange.value === 'all')
    return rows
  const [minStr, maxStr] = levelRange.value.split('-')
  const min = Number(minStr)
  const max = Number(maxStr)
  return rows.filter(row => row.level >= min && row.level <= max)
})

function jumpToIngredientDishes(ing: RestaurantIngredient) {
  filterIngredientId.value = ing.id
  selectedCuisine.value = 0
  dishTypeFilter.value = 'all'
  dishKeyword.value = ''
  section.value = 'dishes'
}

function clearIngredientFilter() {
  filterIngredientId.value = null
}

function markImageFailed(key: string) {
  failedImages.value = { ...failedImages.value, [key]: true }
}
</script>

<template>
  <div class="restaurant-atlas">
    <!-- 顶部总览条与二级分区 -->
    <section class="atlas-shell farm-card" aria-label="餐厅静态图鉴">
      <header class="atlas-head">
        <div class="atlas-head__left">
          <h2>餐厅图鉴</h2>
          <span v-if="dataset" class="atlas-head__meta">
            {{ dataset.overview.cuisineCount }} 菜系 · {{ dataset.overview.dishCount }} 菜谱 · {{ dataset.overview.ingredientCount }} 食材 · {{ dataset.overview.skinCount }} 皮肤
          </span>
        </div>
        <div class="atlas-head-right">
          <span class="atlas-status-pill">离线图鉴 · 8 菜系全量收录</span>
          <RefreshButton icon-only compact title="重新加载餐厅图鉴" :loading="loading" @click="loadDataset(true)" />
        </div>
      </header>

      <div v-if="loading && !dataset" class="atlas-state">
        正在加载餐厅图鉴数据...
      </div>
      <EmptyState
        v-else-if="loadError"
        bare
        title="餐厅图鉴加载失败"
        :description="loadError"
        icon="i-carbon-warning"
      />
      <template v-else-if="dataset">
        <div class="atlas-nav-row">
          <div v-liquid-pill="'999px'" class="segmented-pill atlas-segmented" role="tablist" aria-label="餐厅图鉴分类">
            <button type="button" role="tab" :aria-selected="section === 'dishes'" :class="{ 'is-active': section === 'dishes' }" @click="section = 'dishes'">
              <span>菜谱</span>
              <em class="atlas-tab-count">{{ dataset.overview.dishCount }}</em>
            </button>
            <button type="button" role="tab" :aria-selected="section === 'ingredients'" :class="{ 'is-active': section === 'ingredients' }" @click="section = 'ingredients'">
              <span>食材</span>
              <em class="atlas-tab-count">{{ dataset.overview.ingredientCount }}</em>
            </button>
            <button type="button" role="tab" :aria-selected="section === 'decor'" :class="{ 'is-active': section === 'decor' }" @click="section = 'decor'">
              <span>家具与皮肤</span>
              <em class="atlas-tab-count">{{ dataset.overview.skinCount }}</em>
            </button>
            <button type="button" role="tab" :aria-selected="section === 'staff'" :class="{ 'is-active': section === 'staff' }" @click="section = 'staff'">
              <span>员工与增益</span>
              <em class="atlas-tab-count">{{ dataset.overview.buffCount }}</em>
            </button>
            <button type="button" role="tab" :aria-selected="section === 'levels'" :class="{ 'is-active': section === 'levels' }" @click="section = 'levels'">
              <span>等级与规则</span>
              <em class="atlas-tab-count">Lv.{{ dataset.overview.levelMax }}</em>
            </button>
          </div>
        </div>

        <!-- 1. 菜谱图鉴 -->
        <div v-if="section === 'dishes'" class="atlas-body">
          <div class="cuisine-strip" role="group" aria-label="按菜系筛选">
            <button
              type="button"
              class="cuisine-chip"
              :class="{ 'is-active': selectedCuisine === 0 }"
              @click="selectedCuisine = 0"
            >
              <span class="cuisine-chip__name">全部菜系</span>
              <span class="cuisine-chip__count">{{ dataset.overview.dishCount }}</span>
            </button>
            <button
              v-for="c in dataset.cuisines"
              :key="c.id"
              type="button"
              class="cuisine-chip"
              :class="{ 'is-active': selectedCuisine === c.id }"
              @click="selectedCuisine = selectedCuisine === c.id ? 0 : c.id"
            >
              <img
                v-if="c.banner && !failedImages[`c-${c.id}`]"
                :src="assetUrl(c.banner)"
                :alt="c.name"
                class="cuisine-chip__thumb"
                loading="lazy"
                @error="markImageFailed(`c-${c.id}`)"
              >
              <span class="cuisine-chip__name">{{ c.name }}</span>
              <span class="cuisine-chip__count">{{ c.dishCount }}</span>
            </button>
          </div>

          <div v-if="activeCuisineInfo" class="cuisine-banner">
            <img
              v-if="activeCuisineInfo.banner && !failedImages[`cb-${activeCuisineInfo.id}`]"
              :src="assetUrl(activeCuisineInfo.banner)"
              :alt="activeCuisineInfo.name"
              class="cuisine-banner__img"
              @error="markImageFailed(`cb-${activeCuisineInfo.id}`)"
            >
            <div class="cuisine-banner__info">
              <div class="cuisine-banner__head">
                <strong>{{ activeCuisineInfo.name }}</strong>
                <span class="atlas-meta-tag">{{ activeCuisineInfo.dishCount }} 道菜谱</span>
              </div>
              <p>{{ activeCuisineInfo.desc }}</p>
              <p v-if="activeCuisineInfo.recommendNames?.length" class="cuisine-banner__names">
                推荐店名：{{ activeCuisineInfo.recommendNames.join(' · ') }}
              </p>
            </div>
          </div>

          <div class="atlas-toolbar">
            <div class="atlas-toolbar__search">
              <BaseInput v-model="dishKeyword" placeholder="搜索菜名、菜系或食材..." clearable />
            </div>
            <div class="atlas-toolbar__filters">
              <div class="mini-pill-group" role="group" aria-label="餐型筛选">
                <button
                  v-for="opt in ([{ k: 'all', l: '全部' }, { k: '主餐', l: '主餐' }, { k: '副餐', l: '副餐' }] as const)"
                  :key="opt.k"
                  type="button"
                  class="mini-pill"
                  :class="{ 'is-active': dishTypeFilter === opt.k }"
                  @click="dishTypeFilter = opt.k"
                >
                  {{ opt.l }}
                </button>
              </div>
              <div class="mini-pill-group" role="group" aria-label="排序方式">
                <button
                  v-for="opt in ([
                    { k: 'default', l: '默认' },
                    { k: 'level', l: '等级' },
                    { k: 'sell', l: '售价↓' },
                    { k: 'exp', l: '经验↓' },
                    { k: 'cookSec', l: '耗时↑' },
                  ] as const)"
                  :key="opt.k"
                  type="button"
                  class="mini-pill"
                  :class="{ 'is-active': dishSort === opt.k }"
                  @click="dishSort = opt.k"
                >
                  {{ opt.l }}
                </button>
              </div>
            </div>
          </div>

          <div v-if="filterIngredientId !== null" class="active-filter-bar">
            <span>已按食材筛选：<strong>{{ ingredientById.get(filterIngredientId)?.name || filterIngredientId }}</strong>（共 {{ filteredDishes.length }} 道菜）</span>
            <button type="button" class="link-btn" @click="clearIngredientFilter">
              清除筛选
            </button>
          </div>

          <EmptyState v-if="!filteredDishes.length" bare title="没有找到匹配的菜谱" icon="i-carbon-search" />
          <template v-else>
            <div class="dish-grid">
              <article v-for="dish in visibleDishes" :key="dish.id" class="dish-card">
                <div class="dish-card__top">
                  <div class="dish-card__thumb">
                    <img
                      v-if="dish.icon && !dish.missingImage && !failedImages[`d-${dish.id}`]"
                      :src="assetUrl(dish.icon)"
                      :alt="dish.name"
                      width="48"
                      height="48"
                      loading="lazy"
                      @error="markImageFailed(`d-${dish.id}`)"
                    >
                    <span v-else class="thumb-fallback">{{ dish.name.slice(0, 1) }}</span>
                  </div>
                  <div class="dish-card__head">
                    <div class="dish-card__title-row">
                      <strong :title="dish.name">{{ dish.name }}</strong>
                      <span class="atlas-lv-tag">Lv.{{ dish.level }}</span>
                    </div>
                    <div class="dish-card__badges">
                      <span class="atlas-meta-tag">{{ dish.cuisineName }}</span>
                      <span class="atlas-meta-tag" :class="{ 'is-side': dish.type === '副餐' }">{{ dish.type }}</span>
                      <span class="atlas-meta-tag">需 {{ dish.ingCount }} 食材</span>
                    </div>
                  </div>
                </div>

                <div class="dish-card__stats">
                  <div>
                    <small>售价</small>
                    <b class="tabular-nums">{{ formatNum(dish.sell) }}</b>
                  </div>
                  <div>
                    <small>经验</small>
                    <b class="tabular-nums">{{ formatNum(dish.exp) }}</b>
                  </div>
                  <div>
                    <small>烹饪</small>
                    <b class="tabular-nums">{{ formatDurationSec(dish.cookSec) }}</b>
                  </div>
                  <div>
                    <small>用餐</small>
                    <b class="tabular-nums">{{ formatDurationSec(dish.diningSec) }}</b>
                  </div>
                </div>

                <p v-if="dish.desc" class="dish-card__desc" :title="dish.desc">
                  {{ dish.desc }}
                </p>

                <div v-if="dish.candidates?.length" class="dish-card__ings">
                  <button
                    v-for="ingId in dish.candidates.slice(0, 6)"
                    :key="ingId"
                    type="button"
                    class="ing-tag"
                    :class="{ 'is-hit': filterIngredientId === ingId }"
                    :title="`按食材「${ingredientById.get(ingId)?.name || ingId}」筛选菜谱`"
                    @click="filterIngredientId = filterIngredientId === ingId ? null : ingId"
                  >
                    <img
                      v-if="ingredientById.get(ingId)?.icon && !ingredientById.get(ingId)?.missingImage && !failedImages[`i-${ingId}`]"
                      :src="assetUrl(ingredientById.get(ingId)?.icon)"
                      alt=""
                      width="14"
                      height="14"
                      loading="lazy"
                      @error="markImageFailed(`i-${ingId}`)"
                    >
                    <span>{{ ingredientById.get(ingId)?.name || ingId }}</span>
                  </button>
                  <span v-if="dish.candidates.length > 6" class="ing-more">+{{ dish.candidates.length - 6 }}</span>
                </div>
              </article>
            </div>

            <div v-if="filteredDishes.length > visibleDishes.length" class="atlas-load-more">
              <button type="button" class="load-more-btn" @click="dishLimit += 60">
                加载更多菜谱（已显示 {{ visibleDishes.length }} / {{ filteredDishes.length }}）
              </button>
            </div>
          </template>
        </div>

        <!-- 2. 食材图鉴 -->
        <div v-else-if="section === 'ingredients'" class="atlas-body">
          <div class="atlas-toolbar">
            <div class="atlas-toolbar__search">
              <BaseInput v-model="ingredientKeyword" placeholder="搜索食材名称..." clearable />
            </div>
            <div class="mini-pill-group" role="group" aria-label="食材来源筛选">
              <button
                v-for="t in ingredientTypes"
                :key="t"
                type="button"
                class="mini-pill"
                :class="{ 'is-active': ingredientTypeFilter === t }"
                @click="ingredientTypeFilter = t"
              >
                {{ t === 'all' ? '全部来源' : t }}
              </button>
            </div>
          </div>

          <EmptyState v-if="!filteredIngredients.length" bare title="没有找到匹配的食材" icon="i-carbon-search" />
          <div v-else class="ingredient-grid">
            <button
              v-for="ing in filteredIngredients"
              :key="ing.id"
              type="button"
              class="ingredient-card"
              :title="`点击查看包含「${ing.name}」的全部菜谱`"
              @click="jumpToIngredientDishes(ing)"
            >
              <div class="ingredient-card__thumb">
                <img
                  v-if="ing.icon && !ing.missingImage && !failedImages[`ig-${ing.id}`]"
                  :src="assetUrl(ing.icon)"
                  :alt="ing.name"
                  width="40"
                  height="40"
                  loading="lazy"
                  @error="markImageFailed(`ig-${ing.id}`)"
                >
                <span v-else class="thumb-fallback">{{ ing.name.slice(0, 1) }}</span>
              </div>
              <div class="ingredient-card__info">
                <strong>{{ ing.name }}</strong>
                <div class="ingredient-card__meta">
                  <span>{{ ing.typeName }}</span>
                  <span class="tabular-nums">{{ ingredientUsageCount.get(ing.id) || 0 }} 道菜</span>
                </div>
              </div>
            </button>
          </div>
        </div>

        <!-- 3. 家具与皮肤 -->
        <div v-else-if="section === 'decor'" class="atlas-body">
          <div class="atlas-toolbar">
            <div class="mini-pill-group" role="group" aria-label="装扮视图">
              <button type="button" class="mini-pill" :class="{ 'is-active': decorSub === 'sets' }" @click="decorSub = 'sets'">
                主题套装 ({{ dataset.skinSets.length }})
              </button>
              <button type="button" class="mini-pill" :class="{ 'is-active': decorSub === 'furniture' }" @click="decorSub = 'furniture'">
                家具 ({{ dataset.furniture.length }})
              </button>
              <button type="button" class="mini-pill" :class="{ 'is-active': decorSub === 'skins' }" @click="decorSub = 'skins'">
                全部皮肤 ({{ dataset.skins.filter(s => !s.isDisabled).length }})
              </button>
            </div>
            <div v-if="decorSub !== 'sets'" class="atlas-toolbar__search">
              <BaseInput v-model="decorKeyword" placeholder="搜索家具或皮肤名称..." clearable />
            </div>
          </div>

          <div v-if="decorSub !== 'sets'" class="mini-pill-group mini-pill-group--wrap" role="group" aria-label="家具部位筛选">
            <button
              v-for="t in decorTypes"
              :key="t"
              type="button"
              class="mini-pill"
              :class="{ 'is-active': decorTypeFilter === t }"
              @click="decorTypeFilter = t"
            >
              {{ t === 'all' ? '全部部位' : t }}
            </button>
          </div>

          <!-- 主题套装 -->
          <div v-if="decorSub === 'sets'" class="set-grid">
            <article v-for="set in dataset.skinSets" :key="set.id" class="set-card">
              <header class="set-card__head">
                <strong>{{ set.name }}</strong>
                <span class="atlas-meta-tag">{{ set.parts.length }} 件套</span>
              </header>
              <div class="set-card__parts">
                <div v-for="part in set.parts" :key="part.skinId" class="set-part">
                  <div class="set-part__thumb">
                    <img
                      v-if="skinById.get(part.skinId)?.icon && !failedImages[`sp-${part.skinId}`]"
                      :src="assetUrl(skinById.get(part.skinId)?.icon)"
                      :alt="part.skinName"
                      width="36"
                      height="36"
                      loading="lazy"
                      @error="markImageFailed(`sp-${part.skinId}`)"
                    >
                    <span v-else class="thumb-fallback">{{ part.skinName.slice(0, 1) }}</span>
                  </div>
                  <div class="set-part__text">
                    <span>{{ part.skinName }}</span>
                    <small>{{ part.furnitureName }}</small>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <!-- 家具列表 -->
          <div v-else-if="decorSub === 'furniture'" class="decor-grid">
            <article v-for="item in filteredFurniture" :key="item.id" class="decor-card">
              <div class="decor-card__thumb">
                <img
                  v-if="item.icon && !failedImages[`fn-${item.id}`]"
                  :src="assetUrl(item.icon)"
                  :alt="item.name"
                  width="52"
                  height="52"
                  loading="lazy"
                  @error="markImageFailed(`fn-${item.id}`)"
                >
                <span v-else class="thumb-fallback">{{ item.name.slice(0, 1) }}</span>
              </div>
              <div class="decor-card__info">
                <strong>{{ item.name }}</strong>
                <div class="dish-card__badges">
                  <span class="atlas-meta-tag">{{ item.type }}</span>
                  <span v-if="item.score" class="atlas-meta-tag">评分 {{ item.score }}</span>
                  <span v-if="item.level" class="atlas-meta-tag">Lv.{{ item.level }}</span>
                </div>
                <p class="decor-card__sub tabular-nums">
                  <template v-if="item.price">
                    {{ formatNum(item.price) }} {{ item.curName || '' }}
                  </template>
                  <template v-else>
                    基础 / 活动获取
                  </template>
                  <template v-if="item.w && item.h">
                    · {{ item.w }}×{{ item.h }} 格
                  </template>
                </p>
              </div>
            </article>
          </div>

          <!-- 全部皮肤 -->
          <template v-else>
            <div class="decor-grid">
              <article v-for="skin in visibleSkins" :key="skin.id" class="decor-card">
                <div class="decor-card__thumb">
                  <img
                    v-if="skin.icon && !failedImages[`sk-${skin.id}`]"
                    :src="assetUrl(skin.icon)"
                    :alt="skin.name"
                    width="52"
                    height="52"
                    loading="lazy"
                    @error="markImageFailed(`sk-${skin.id}`)"
                  >
                  <span v-else class="thumb-fallback">{{ skin.name.slice(0, 1) }}</span>
                </div>
                <div class="decor-card__info">
                  <strong>{{ skin.name }}</strong>
                  <div class="dish-card__badges">
                    <span class="atlas-meta-tag">{{ skin.type }}</span>
                    <span v-if="skin.score" class="atlas-meta-tag">评分 {{ skin.score }}</span>
                    <span v-if="skin.level" class="atlas-meta-tag">Lv.{{ skin.level }}</span>
                  </div>
                  <p class="decor-card__sub tabular-nums">
                    {{ skin.furnitureName }}
                    <template v-if="skin.price">
                      · {{ formatNum(skin.price) }} {{ skin.curName || '' }}
                    </template>
                  </p>
                </div>
              </article>
            </div>
            <div v-if="filteredSkins.length > visibleSkins.length" class="atlas-load-more">
              <button type="button" class="load-more-btn" @click="decorLimit += 60">
                加载更多皮肤（已显示 {{ visibleSkins.length }} / {{ filteredSkins.length }}）
              </button>
            </div>
          </template>

          <!-- 家具增益一览 -->
          <div v-if="dataset.furnitureBuffs?.length" class="sub-block">
            <h3 class="sub-block__title">
              家具与装修增益
            </h3>
            <div class="buff-grid">
              <div v-for="buff in dataset.furnitureBuffs" :key="buff.id" class="buff-item">
                <strong>{{ buff.name }}</strong>
                <small>{{ buff.attrType }} · {{ buff.desc || `+${(buff.value / 100).toFixed(0)}%` }}</small>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. 员工与每日增益 -->
        <div v-else-if="section === 'staff'" class="atlas-body">
          <div class="staff-job-grid">
            <article v-for="job in dataset.staff.jobs" :key="job.key" class="staff-card">
              <header class="set-card__head">
                <strong>{{ job.name }}</strong>
                <span class="atlas-meta-tag">{{ job.skins.length }} 位形象</span>
              </header>
              <div class="staff-names">
                <span v-for="s in job.skins" :key="s.id" class="staff-chip" :class="{ 'is-friend': s.staffType === '好友' }">
                  {{ s.name }}
                </span>
              </div>
            </article>
          </div>

          <div class="sub-block">
            <h3 class="sub-block__title">
              雇佣档位
            </h3>
            <div class="tier-strip">
              <div v-for="tier in dataset.staff.tiers" :key="tier.id" class="tier-pill">
                <strong>{{ tier.name }}</strong>
                <small class="tabular-nums">{{ formatDurationSec(tier.hireSec) }}</small>
              </div>
            </div>
          </div>

          <div class="sub-block">
            <h3 class="sub-block__title">
              每日随机增益（{{ dataset.staff.dailyBuffs.length }} 种）
            </h3>
            <div class="buff-grid">
              <div v-for="buff in dataset.staff.dailyBuffs" :key="buff.id" class="buff-item">
                <div class="buff-item__head">
                  <strong>{{ buff.name }}</strong>
                  <span class="atlas-meta-tag">{{ buff.attrType }}</span>
                </div>
                <small>{{ buff.desc || `数值 ${buff.value}` }}<template v-if="buff.extraWageRate"> · 额外薪资 +{{ buff.extraWageRate / 100 }}%</template></small>
              </div>
            </div>
          </div>
        </div>

        <!-- 5. 等级、货币、扩建与外卖规则 -->
        <div v-else class="atlas-body">
          <div class="currency-grid">
            <div v-for="cur in dataset.currencies" :key="cur.id" class="currency-card">
              <img
                v-if="cur.icon && !failedImages[`cur-${cur.id}`]"
                :src="assetUrl(cur.icon)"
                :alt="cur.name"
                width="36"
                height="36"
                @error="markImageFailed(`cur-${cur.id}`)"
              >
              <div>
                <strong>{{ cur.name }}</strong>
                <p>{{ cur.desc }}</p>
              </div>
            </div>
          </div>

          <div class="sub-block">
            <div class="sub-block__bar">
              <h3 class="sub-block__title">
                餐厅等级表（Lv.1 – Lv.{{ dataset.overview.levelMax }}）
              </h3>
              <div class="mini-pill-group" role="group" aria-label="等级段筛选">
                <button
                  v-for="r in (['1-25', '26-50', '51-75', '76-100', 'all'] as const)"
                  :key="r"
                  type="button"
                  class="mini-pill"
                  :class="{ 'is-active': levelRange === r }"
                  @click="levelRange = r"
                >
                  {{ r === 'all' ? '全部' : `Lv.${r}` }}
                </button>
              </div>
            </div>
            <div class="level-table-wrap">
              <table class="level-table">
                <thead>
                  <tr>
                    <th>等级</th>
                    <th>所需经验</th>
                    <th>员工上限</th>
                    <th>同时客容</th>
                    <th>外卖份数</th>
                    <th>基础时薪</th>
                    <th>入座耐心</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in filteredLevels" :key="row.level">
                    <td class="tabular-nums font-semibold">
                      Lv.{{ row.level }}
                    </td>
                    <td class="tabular-nums">
                      {{ formatNum(row.exp) }}
                    </td>
                    <td class="tabular-nums">
                      {{ row.employeeLimit }}
                    </td>
                    <td class="tabular-nums">
                      {{ row.totalLimit }}
                    </td>
                    <td class="tabular-nums">
                      {{ row.takeoutSales }}
                    </td>
                    <td class="tabular-nums">
                      {{ formatNum(row.baseWagePerHour) }}
                    </td>
                    <td class="tabular-nums">
                      {{ Math.round(row.seatPatienceMs / 1000) }}秒
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="rules-split">
            <div class="sub-block">
              <h3 class="sub-block__title">
                扩建条件（{{ dataset.expansion.length }} 档）
              </h3>
              <div class="level-table-wrap">
                <table class="level-table">
                  <thead>
                    <tr>
                      <th>次数</th>
                      <th>要求等级</th>
                      <th>装修等级</th>
                      <th>费用</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="ex in dataset.expansion" :key="ex.times">
                      <td class="tabular-nums">
                        第 {{ ex.times }} 次
                      </td>
                      <td class="tabular-nums">
                        Lv.{{ ex.level }}
                      </td>
                      <td class="tabular-nums">
                        Lv.{{ ex.decorLevel }}
                      </td>
                      <td class="tabular-nums">
                        {{ formatNum(ex.cost) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="sub-block">
              <h3 class="sub-block__title">
                外卖道具与垃圾掉落
              </h3>
              <div class="takeout-list">
                <div v-for="tk in dataset.takeout" :key="tk.id" class="takeout-item">
                  <img
                    v-if="tk.icon && !failedImages[`tk-${tk.id}`]"
                    :src="assetUrl(tk.icon)"
                    :alt="tk.name"
                    width="34"
                    height="34"
                    @error="markImageFailed(`tk-${tk.id}`)"
                  >
                  <div>
                    <strong>{{ tk.name }}</strong>
                    <small>{{ tk.desc }}（售卖加成 {{ tk.saleAdditions }}%）</small>
                  </div>
                </div>
              </div>
              <div v-if="dataset.trash?.drops?.length" class="trash-drops">
                <span v-for="drop in dataset.trash.drops" :key="drop.id" class="drop-chip">
                  <img
                    v-if="drop.icon && !failedImages[`dr-${drop.id}`]"
                    :src="assetUrl(drop.icon)"
                    alt=""
                    width="18"
                    height="18"
                    @error="markImageFailed(`dr-${drop.id}`)"
                  >
                  <span>{{ drop.name }}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.restaurant-atlas {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.atlas-shell {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border-radius: var(--ui-radius-card, 20px);
}

.atlas-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-border);
}

.atlas-head__left {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 12px;
  min-width: 0;
}

.atlas-head__left h2 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.atlas-head__meta {
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
  font-variant-numeric: tabular-nums;
}

.atlas-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.atlas-status-pill {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
}

.atlas-state {
  padding: 28px 0;
  text-align: center;
  color: var(--ui-muted);
  font-size: var(--text-body, 13.5px);
}

.atlas-nav-row {
  display: flex;
  align-items: center;
  overflow-x: auto;
  max-width: 100%;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.atlas-nav-row::-webkit-scrollbar {
  display: none;
}

.atlas-nav-row .atlas-segmented {
  display: inline-flex !important;
  flex-wrap: nowrap !important;
  width: max-content !important;
}

.atlas-nav-row .atlas-segmented button {
  white-space: nowrap;
  flex: none;
}

.atlas-tab-count {
  font-style: normal;
  font-size: 11px;
  opacity: 0.72;
  font-variant-numeric: tabular-nums;
}

.atlas-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cuisine-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.cuisine-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  font-size: var(--text-body, 13.5px);
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, transform 140ms ease;
}

.cuisine-chip:hover {
  border-color: color-mix(in srgb, var(--ui-primary) 42%, var(--ui-border));
}

.cuisine-chip.is-active {
  border-color: color-mix(in srgb, var(--ui-primary) 50%, var(--ui-border));
  background: var(--ui-selected-bg);
  color: var(--ui-primary);
  font-weight: var(--fw-600, 600);
}

.cuisine-chip__thumb {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  object-fit: cover;
}

.cuisine-chip__count {
  font-size: 12px;
  color: var(--ui-muted);
  font-variant-numeric: tabular-nums;
}

.cuisine-banner {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
}

.cuisine-banner__img {
  width: 96px;
  height: 54px;
  border-radius: 10px;
  object-fit: cover;
  flex: none;
}

.cuisine-banner__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cuisine-banner__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cuisine-banner__info p {
  margin: 0;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-muted);
}

.cuisine-banner__names {
  font-size: var(--text-caption, 12px) !important;
  color: var(--ui-subtle) !important;
}

.atlas-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.atlas-toolbar__search {
  width: min(300px, 100%);
  flex: 1 1 220px;
  max-width: 340px;
}

.atlas-toolbar__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.mini-pill-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 999px;
  background: var(--ui-bg-soft);
  border: 1px solid var(--ui-border);
}

.mini-pill-group--wrap {
  flex-wrap: wrap;
  border-radius: 14px;
}

.mini-pill {
  padding: 4px 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.mini-pill.is-active {
  background: var(--ui-selected-bg);
  color: var(--ui-ink);
  font-weight: var(--fw-600, 600);
}

.active-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--ui-primary) 30%, var(--ui-border));
  background: var(--ui-primary-soft);
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.link-btn {
  border: 0;
  background: transparent;
  color: var(--ui-primary);
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
  cursor: pointer;
}

.dish-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(272px, 100%), 1fr));
  gap: 12px;
}

.dish-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
}

.dish-card__top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dish-card__thumb,
.ingredient-card__thumb,
.decor-card__thumb,
.set-part__thumb {
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--ui-bg-soft);
  border: 1px solid var(--ui-border);
  overflow: hidden;
  flex: none;
}

.dish-card__thumb {
  width: 52px;
  height: 52px;
}

.ingredient-card__thumb {
  width: 44px;
  height: 44px;
}

.decor-card__thumb {
  width: 56px;
  height: 56px;
}

.set-part__thumb {
  width: 40px;
  height: 40px;
}

.thumb-fallback {
  font-size: 16px;
  font-weight: var(--fw-650, 650);
  color: var(--ui-primary);
}

.dish-card__head {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.dish-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.dish-card__title-row strong {
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.atlas-lv-tag {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
  font-size: 11px;
  font-weight: var(--fw-600, 600);
  font-variant-numeric: tabular-nums;
}

.dish-card__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.atlas-meta-tag {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface);
  color: var(--ui-muted);
  font-size: 11px;
}

.atlas-meta-tag.is-side {
  color: var(--ui-warning);
  border-color: color-mix(in srgb, var(--ui-warning) 30%, var(--ui-border));
}

.dish-card__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--ui-bg-soft);
}

.dish-card__stats > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dish-card__stats small {
  font-size: 11px;
  color: var(--ui-subtle);
}

.dish-card__stats b {
  font-size: 12.5px;
  color: var(--ui-ink);
  font-weight: var(--fw-600, 600);
}

.dish-card__desc {
  margin: 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dish-card__ings {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: auto;
}

.ing-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface);
  color: var(--ui-ink);
  font-size: 11.5px;
  cursor: pointer;
}

.ing-tag.is-hit {
  border-color: var(--ui-primary);
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
}

.ing-more {
  font-size: 11px;
  color: var(--ui-subtle);
}

.atlas-load-more {
  display: flex;
  justify-content: center;
  padding-top: 4px;
}

.load-more-btn {
  padding: 8px 18px;
  border-radius: 999px;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-surface-strong);
  color: var(--ui-ink);
  font-size: var(--text-body, 13.5px);
  cursor: pointer;
}

.ingredient-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(186px, 100%), 1fr));
  gap: 10px;
}

.ingredient-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, transform 140ms ease;
}

.ingredient-card:hover {
  border-color: color-mix(in srgb, var(--ui-primary) 42%, var(--ui-border));
}

.ingredient-card__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ingredient-card__info strong {
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.ingredient-card__meta {
  display: flex;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ui-muted);
}

.set-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
  gap: 12px;
}

.set-card,
.staff-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
}

.set-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.set-card__parts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  gap: 8px;
}

.set-part {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  background: var(--ui-bg-soft);
}

.set-part__text {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.set-part__text span {
  font-size: 12px;
  color: var(--ui-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.set-part__text small {
  font-size: 11px;
  color: var(--ui-subtle);
}

.decor-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(248px, 100%), 1fr));
  gap: 10px;
}

.decor-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
}

.decor-card__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.decor-card__sub {
  margin: 0;
  font-size: 12px;
  color: var(--ui-muted);
}

.sub-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
}

.sub-block__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sub-block__title {
  margin: 0;
  font-size: var(--text-heading, 15px);
  color: var(--ui-ink);
}

.buff-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr));
  gap: 8px;
}

.buff-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ui-bg-soft);
}

.buff-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.buff-item strong {
  font-size: 13px;
  color: var(--ui-ink);
}

.buff-item small {
  font-size: 12px;
  color: var(--ui-muted);
}

.staff-job-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
  gap: 12px;
}

.staff-names {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.staff-chip {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface);
  font-size: 12px;
  color: var(--ui-ink);
}

.staff-chip.is-friend {
  border-color: color-mix(in srgb, var(--ui-primary) 35%, var(--ui-border));
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
}

.tier-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tier-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 10px;
  background: var(--ui-bg-soft);
}

.tier-pill small {
  color: var(--ui-muted);
}

.currency-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  gap: 10px;
}

.currency-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface-soft);
}

.currency-card p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--ui-muted);
}

.level-table-wrap {
  overflow-x: auto;
  border-radius: 10px;
  border: 1px solid var(--ui-border);
}

.level-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}

.level-table th,
.level-table td {
  padding: 8px 12px;
  text-align: left;
  border-bottom: 1px solid var(--ui-border);
  white-space: nowrap;
}

.level-table th {
  background: var(--ui-bg-soft);
  color: var(--ui-muted);
  font-weight: var(--fw-600, 600);
}

.level-table tbody tr:last-child td {
  border-bottom: 0;
}

.rules-split {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: 12px;
}

.takeout-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.takeout-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--ui-bg-soft);
}

.takeout-item > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.takeout-item small {
  font-size: 12px;
  color: var(--ui-muted);
}

.trash-drops {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.drop-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--ui-border);
  background: var(--ui-surface);
  font-size: 12px;
}

@media (max-width: 640px) {
  .atlas-shell {
    padding: 14px;
  }
  .cuisine-banner {
    flex-direction: column;
    align-items: flex-start;
  }
  .cuisine-banner__img {
    width: 100%;
    height: 96px;
  }
}
</style>
