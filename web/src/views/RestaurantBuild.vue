<script setup lang="ts">
import NTab from '@/components/ui/NTab.vue'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTabs from '@/components/PageTabs.vue'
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

const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const statusStore = useStatusStore()
const restaurantStore = useRestaurantStore()
const toast = useToastStore()

const { currentAccountId } = storeToRefs(accountStore)
const { currentAccountConnected: isOnline } = storeToRefs(statusStore)

type TabKey = 'upgrade' | 'layouts' | 'inventory'
const activeTab = computed<TabKey>({
  get() {
    const q = String(route.query.tab || '')
    return q === 'layouts' || q === 'inventory' ? q : 'upgrade'
  },
  set(tab) {
    if (tab !== activeTab.value)
      void router.replace({ query: { ...route.query, tab } })
  },
})

const data = computed(() => restaurantStore.pages.build || null)
const loading = computed(() => Boolean(restaurantStore.loadingPages.build))
const busy = computed(() => restaurantStore.busy)

const furnitureTypeFilter = ref('all')
const furnitureKeyword = ref('')
const renameTarget = ref<{ layoutId: number, name: string } | null>(null)
const renameDraft = ref('')

async function refresh(silent = false) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  await restaurantStore.loadPage(id, 'build', { silent })
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void refresh(false)
}, { immediate: true })

const expansion = computed(() => data.value?.expansion || null)
const expansionText = computed(() => {
  const exp = expansion.value
  if (!exp)
    return '初始规模'
  const x = Number(exp.x ?? exp.x_size ?? 0)
  const y = Number(exp.y ?? exp.y_size ?? 0)
  return x && y ? `${x} × ${y}` : `已扩建 ${Number(exp.count || 0)} 次`
})

const expansions = computed<any[]>(() => data.value?.expansions || [])
const nextExpansion = computed(() => {
  const nextTimes = Number(expansion.value?.count || 0) + 1
  return expansions.value.find(e => Number(e.times) === nextTimes) || null
})

const score = computed(() => data.value?.score || null)
const scorePercent = computed(() => {
  const total = Number(score.value?.total_score || 0)
  const next = Number(score.value?.next_decor_level_score || 0)
  if (next <= 0)
    return 100
  return Math.min(100, Math.max(0, (total / next) * 100))
})

const furnitureConfigMap = computed(() => new Map<number, any>((data.value?.furniture || []).map((f: any) => [Number(f.id), f])))
const levelNeeds = computed<any[]>(() => data.value?.furnitureLevelNeeds || [])
const placedFurnitures = computed<any[]>(() => data.value?.layout?.layout?.furnitures || data.value?.layout?.furnitures || [])

const layoutSet = computed(() => data.value?.layoutSet?.layout_set || null)
const layoutBriefs = computed<any[]>(() => layoutSet.value?.briefs || [])
const layoutProducts = computed<any[]>(() => data.value?.layoutSet?.products || [])
const layoutSlots = computed<any[]>(() => data.value?.layoutSlots || [])
const presetSchemes = computed<any[]>(() => data.value?.schemes || [])
const decorRewardLevels = computed<any[]>(() => data.value?.decorRewards?.levels || [])
const activeLayoutId = computed(() => Number(layoutSet.value?.active_layout_id || data.value?.layout?.layout?.layout_id || 0))

const FURNITURE_TYPE_NAMES_FALLBACK: Record<number, string> = {
  1: '桌椅',
  2: '灶台',
  3: '出餐台',
  4: '地板',
  5: '墙纸',
  6: '门',
  7: '学艺台',
  8: '地毯',
  9: '摆件',
  10: '墙饰',
  11: '招牌',
}

const inventoryFurnitures = computed<any[]>(() => data.value?.inventory?.furnitures || data.value?.inventory?.items || [])
const inventorySkinCount = computed(() => (data.value?.inventory?.skin_ids || []).length)
const furnitureLimitRows = computed(() => {
  const owned = data.value?.inventory?.owned_by_furniture_type || {}
  const limit = data.value?.inventory?.limit_by_furniture_type || {}
  const typeNames: Record<string, string> = { ...FURNITURE_TYPE_NAMES_FALLBACK, ...(data.value?.furnitureTypeNames || {}) }
  const keys = [...new Set([...Object.keys(owned), ...Object.keys(limit)])]
    .sort((a, b) => Number(a) - Number(b))
  return keys.map(k => ({
    key: k,
    type: typeNames[k] || FURNITURE_TYPE_NAMES_FALLBACK[Number(k)] || `家具品类 #${k}`,
    owned: Number(owned[k] || 0),
    limit: Number(limit[k] || 0),
  }))
})

const groupedInventoryFurnitures = computed(() => {
  const map = new Map<number, { itemId: number, name: string, type: string, count: number }>()
  for (const inv of inventoryFurnitures.value) {
    const itemId = Number(inv.item_id || inv.id || 0)
    if (!itemId)
      continue
    const qty = Math.max(1, Number(inv.count || 1))
    const prev = map.get(itemId)
    if (prev) {
      prev.count += qty
    }
    else {
      map.set(itemId, {
        itemId,
        name: furnitureLabel(itemId),
        type: furnitureType(itemId),
        count: qty,
      })
    }
  }
  return [...map.values()]
})

const idleTableCount = computed(() =>
  groupedInventoryFurnitures.value.filter(item => item.type === '桌椅').reduce((sum, item) => sum + item.count, 0),
)

const unifiedLayoutCards = computed(() => {
  const briefMap = new Map(layoutBriefs.value.map((b: any) => [Number(b.layout_id), b]))
  const prodMap = new Map(layoutProducts.value.map((p: any) => [Number(p.layout_id), p]))
  const slotMap = new Map(layoutSlots.value.map((s: any) => [Number(s.slot_id), s]))
  const allIds = [...new Set([
    ...briefMap.keys(),
    ...prodMap.keys(),
    ...slotMap.keys(),
  ])].filter(n => n > 0).sort((a, b) => a - b)

  return allIds.map((layoutId) => {
    const brief = briefMap.get(layoutId) || null
    const product = prodMap.get(layoutId) || null
    const slotRule = slotMap.get(layoutId) || null
    const isActive = Boolean(brief && (Number(brief.layout_id) === activeLayoutId.value || brief.active))
    const owned = Boolean(brief || product?.unlocked)
    return {
      layoutId,
      name: brief?.name || `布局方案 ${layoutId}`,
      owned,
      isActive,
      version: Number(brief?.version || 1),
      brief,
      product,
      condText: slotRule?.cond || (layoutId === 1 ? '初始自带' : '满足条件解锁'),
      costText: product?.buy_costs?.length
        ? formatCostItems(product.buy_costs)
        : formatCostText(slotRule?.buy_costs),
    }
  })
})

function furnitureLabel(itemId: number) {
  const catalogName = restaurantStore.catalog?.furniture.get(Number(itemId))?.name
  if (catalogName)
    return catalogName
  return furnitureConfigMap.value.get(Number(itemId))?.furniture_type || `家具 #${itemId}`
}

function furnitureType(itemId: number) {
  return furnitureConfigMap.value.get(Number(itemId))?.furniture_type || '摆件'
}

function formatCostText(raw?: string) {
  if (!raw)
    return '无'
  return String(raw)
    .split(';')
    .map((seg) => {
      const [idStr, cntStr] = seg.split(':')
      const id = Number(idStr)
      const cnt = Number(cntStr)
      if (!id || !cnt)
        return seg
      const name = id === 1034 ? '美食金币' : id === 1001 ? '金币' : id === 1002 ? '点券' : id === 1004 ? '钻石' : id === 1005 ? '金豆豆' : `道具 #${id}`
      return `${name} ×${cnt.toLocaleString('zh-CN')}`
    })
    .join('、')
}

function formatCostItems(items?: any[]) {
  if (!Array.isArray(items) || !items.length)
    return '免费 / 满足条件解锁'
  return items.map((c) => {
    const id = Number(c.id)
    const name = id === 1034 ? '美食金币' : id === 1001 ? '金币' : id === 1002 ? '点券' : id === 1005 ? '金豆豆' : `道具 #${id}`
    return `${name} ×${Number(c.count || 0).toLocaleString('zh-CN')}`
  }).join('、')
}

function nextUpgradeNeed(item: any) {
  const fType = furnitureType(Number(item.item_id))
  const nextLv = (Number(item.level) || 1) + 1
  return levelNeeds.value.find(row => row.furniture_type === fType && Number(row.level) === nextLv) || null
}

const furnitureTypeOptions = computed(() => {
  const set = new Set<string>()
  for (const item of placedFurnitures.value)
    set.add(furnitureType(Number(item.item_id)))
  return [
    { label: '全部品类', value: 'all' },
    ...[...set].map(t => ({ label: t, value: t })),
  ]
})

const filteredFurnitures = computed(() => {
  const kw = furnitureKeyword.value.trim().toLowerCase()
  return placedFurnitures.value
    .filter((item) => {
      const fType = furnitureType(Number(item.item_id))
      const fName = furnitureLabel(Number(item.item_id))
      if (furnitureTypeFilter.value !== 'all' && fType !== furnitureTypeFilter.value)
        return false
      if (kw && !fName.toLowerCase().includes(kw) && !fType.toLowerCase().includes(kw))
        return false
      return true
    })
    .sort((a, b) => {
      const aUp = nextUpgradeNeed(a) ? 0 : 1
      const bUp = nextUpgradeNeed(b) ? 0 : 1
      if (aUp !== bUp)
        return aUp - bUp
      return (Number(b.level) || 1) - (Number(a.level) || 1)
    })
})

function schemeFurnitureCount(scheme: any) {
  const raw = String(scheme?.layout || '').trim()
  if (!raw)
    return 0
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed))
      return parsed.length
    if (Array.isArray(parsed?.furnitures))
      return parsed.furnitures.length
  }
  catch {}
  return raw.split(';').filter(Boolean).length
}

function formatBuffs(buffs?: any[]) {
  if (!Array.isArray(buffs) || !buffs.length)
    return '基础档位'
  return buffs.map((b) => {
    const pct = (Number(b.effect_value || 0) / 100).toFixed(1).replace(/\.0$/, '')
    const label = Number(b.type) === 1 ? '美食金币收益' : Number(b.type) === 2 ? '餐厅经验收益' : `增益 #${b.type}`
    return `${label} +${pct}%`
  }).join(' · ')
}

async function expand(axis: 'x' | 'y') {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const size = Math.max(1, Number(nextExpansion.value?.size || 1))
  const input = axis === 'x' ? { xCells: size, yCells: 0 } : { xCells: 0, yCells: size }
  const res = await restaurantStore.runAction(id, 'expandLayout', input, ['build', 'overview'])
  if (res.ok)
    toast.success(`已向 ${axis === 'x' ? '横向' : '纵向'} 扩建 ${size} 格`)
  else
    toast.error(res.error || '扩建失败')
}

async function upgradeFurniture(item: any) {
  const id = String(currentAccountId.value || '')
  if (!id || !item.instance_id)
    return
  const res = await restaurantStore.runAction(id, 'upgradeFurniture', { instanceId: Number(item.instance_id) }, ['build', 'overview'])
  if (res.ok)
    toast.success(`已升级「${furnitureLabel(Number(item.item_id))}」`)
  else
    toast.error(res.error || '升级家具失败')
}

async function equipBestSkins() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'autoEquipBestSkins', {}, ['build', 'overview'])
  if (res.ok) {
    const count = Number(res.data?.updatedCount || 0)
    const gain = Number(res.data?.scoreGain || 0)
    toast.success(count > 0 ? `已为 ${count} 件家具换上最高分皮肤（+${gain} 装修分）` : '当前已摆放家具均已装备最高分皮肤')
  }
  else {
    toast.error(res.error || '自动更换皮肤失败')
  }
}

async function placeIdleTables() {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'autoPlaceTables', {}, ['build', 'overview'])
  if (res.ok) {
    const count = Number(res.data?.placedCount || 0)
    if (count > 0)
      toast.success(`已自动摆放 ${count} 套空闲桌椅`)
    else
      toast.info(res.data?.message || '当前没有可自动摆放的空闲桌椅')
  }
  else {
    toast.error(res.error || '摆放空闲桌椅失败')
  }
}

async function switchLayout(layoutId: number) {
  const id = String(currentAccountId.value || '')
  if (!id || !layoutId)
    return
  const res = await restaurantStore.runAction(id, 'switchLayout', { layoutId }, ['build', 'overview'])
  if (res.ok)
    toast.success('已切换餐厅布局方案')
  else
    toast.error(res.error || '切换方案失败')
}

async function buyLayout(product: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const expectedCosts = (product.buy_costs || []).map((r: any) => ({ id: Number(r.id), count: Number(r.count) }))
  const res = await restaurantStore.runAction(id, 'buyLayout', {
    layoutId: Number(product.layout_id || product.slot_id),
    expectedCosts,
  }, ['build'])
  if (res.ok)
    toast.success('已购买新布局方案位')
  else
    toast.error(res.error || '购买布局方案失败')
}

function openRename(brief: any) {
  renameTarget.value = { layoutId: Number(brief.layout_id), name: String(brief.name || '') }
  renameDraft.value = String(brief.name || '')
}

async function confirmRename() {
  const id = String(currentAccountId.value || '')
  const target = renameTarget.value
  const name = renameDraft.value.trim()
  if (!id || !target || !name)
    return
  const res = await restaurantStore.runAction(id, 'renameLayout', { layoutId: target.layoutId, name }, ['build'])
  if (res.ok) {
    toast.success(`方案已更名为「${name}」`)
    renameTarget.value = null
  }
  else {
    toast.error(res.error || '改名失败')
  }
}
</script>

<template>
  <div class="rst-page">
    <PageTabs v-model:value="activeTab">
      <NTab name="upgrade">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-paint-brush" />扩建与家具 ({{ placedFurnitures.length }})</span>
      </NTab>
      <NTab name="layouts">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-grid" />布局方案 ({{ unifiedLayoutCards.length || layoutBriefs.length }})</span>
      </NTab>
      <NTab name="inventory">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-box" />家具与皮肤库存</span>
      </NTab>
      <template #suffix>
        <RefreshButton :loading="loading" title="刷新装修与布局" @click="refresh(false)" />
      </template>
    </PageTabs>

    <RestaurantGate page="build" subject="餐厅装修与布局" @retry="refresh(false)" @created="refresh(false)">
      <template v-if="activeTab === 'upgrade'">
        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>餐厅规模与装修评分</h3>
              <p class="rst-muted">
                当前规模 {{ expansionText }}（已扩建 {{ expansion?.count || 0 }} 次）
                <template v-if="nextExpansion">
                  · 下次扩建：{{ nextExpansion.conds || '无特殊条件' }} · 消耗 {{ formatCostText(nextExpansion.items) }}
                </template>
              </p>
            </div>
            <div class="rst-actions">
              <BaseButton variant="secondary" size="sm" :disabled="busy || inventorySkinCount === 0" @click="equipBestSkins">
                一键换最高分皮肤
              </BaseButton>
              <template v-if="nextExpansion">
                <BaseButton variant="secondary" size="sm" :disabled="busy" @click="expand('x')">
                  横向扩建 (+{{ nextExpansion.size || 1 }})
                </BaseButton>
                <BaseButton variant="primary" size="sm" :disabled="busy" @click="expand('y')">
                  纵向扩建 (+{{ nextExpansion.size || 1 }})
                </BaseButton>
              </template>
            </div>
          </header>

          <div v-if="score" class="rst-score-grid">
            <div class="rst-metric">
              <span class="rst-muted">装修等级</span>
              <strong class="rst-kpi">Lv.{{ score.decor_level || 1 }}</strong>
            </div>
            <div class="rst-metric">
              <span class="rst-muted">总装修分</span>
              <strong class="rst-kpi">{{ Number(score.total_score || 0).toLocaleString('zh-CN') }}</strong>
            </div>
            <div class="rst-metric">
              <span class="rst-muted">家具分 / 皮肤分</span>
              <strong class="rst-kpi">{{ Number(score.furniture_score || 0).toLocaleString('zh-CN') }} / {{ Number(score.skin_score || 0).toLocaleString('zh-CN') }}</strong>
            </div>
            <div class="rst-metric">
              <span class="rst-muted">下级所需评分</span>
              <strong class="rst-kpi">{{ score.next_decor_level_score ? Number(score.next_decor_level_score).toLocaleString('zh-CN') : '已满级' }}</strong>
            </div>
          </div>
          <div v-if="score" class="rst-bar">
            <div class="rst-bar__fill" :style="{ width: `${scorePercent}%` }" />
          </div>
        </section>

        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>已摆放家具</h3>
              <p class="rst-muted">
                共 {{ placedFurnitures.length }} 件，升级家具可提升装修评分与经营加成
              </p>
            </div>
            <div class="rst-filter-inputs">
              <BaseSelect v-model="furnitureTypeFilter" :options="furnitureTypeOptions" class="rst-select" />
              <BaseInput v-model="furnitureKeyword" placeholder="搜索家具名称或品类" clearable class="rst-search" />
            </div>
          </header>

          <EmptyState v-if="!filteredFurnitures.length" title="暂无匹配家具" description="调整筛选条件或刷新装修数据" icon="i-carbon-paint-brush" />
          <div v-else class="rst-card-grid">
            <article v-for="item in filteredFurnitures" :key="item.instance_id || item.item_id" class="rst-sub-card">
              <div class="rst-sub-card__top">
                <div class="rst-furn-info">
                  <img
                    v-if="restaurantStore.furnitureIcon(Number(item.item_id))"
                    :src="restaurantStore.furnitureIcon(Number(item.item_id))"
                    alt=""
                    width="36"
                    height="36"
                    class="rst-furn-icon"
                  >
                  <div class="min-w-0">
                    <strong class="block truncate">{{ furnitureLabel(Number(item.item_id)) }}</strong>
                    <span class="rst-muted">{{ furnitureType(Number(item.item_id)) }} · Lv.{{ item.level || 1 }}</span>
                  </div>
                </div>
                <BaseButton v-if="nextUpgradeNeed(item)" variant="secondary" size="sm" :disabled="busy || !item.instance_id" @click="upgradeFurniture(item)">
                  升级
                </BaseButton>
                <span v-else class="rst-pill">不可升级</span>
              </div>
              <p v-if="nextUpgradeNeed(item)" class="rst-muted">
                升级要求：{{ nextUpgradeNeed(item)?.cond || '无' }} · {{ formatCostText(nextUpgradeNeed(item)?.items_need) }}
              </p>
            </article>
          </div>
        </section>
      </template>

      <template v-else-if="activeTab === 'layouts'">
        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>我的布局方案与方案位</h3>
              <p class="rst-muted">
                管理当前生效布局、切换已保存方案或查看方案位解锁规则
              </p>
            </div>
            <span class="rst-muted">当前生效：方案 #{{ activeLayoutId || 1 }} · 共 {{ unifiedLayoutCards.length }} 个方案位</span>
          </header>

          <div class="rst-card-grid">
            <article
              v-for="card in unifiedLayoutCards"
              :key="card.layoutId"
              class="rst-sub-card"
              :class="{ 'is-active': card.isActive }"
            >
              <div class="rst-sub-card__top">
                <strong>{{ card.name }}</strong>
                <span class="rst-pill" :class="{ 'is-ready': card.isActive }">
                  {{ card.isActive ? '使用中' : (card.owned ? '已拥有' : '待解锁') }}
                </span>
              </div>
              <p v-if="card.owned" class="rst-muted">
                方案 ID #{{ card.layoutId }} · 保存版本 v{{ card.version }} · {{ card.isActive ? `已摆家具 ${placedFurnitures.length} 件` : '随时可切换生效' }}
              </p>
              <p v-else class="rst-muted">
                条件：{{ card.condText }} · 费用：{{ card.costText }}
              </p>
              <div class="rst-actions">
                <template v-if="card.owned && card.brief">
                  <BaseButton
                    v-if="!card.isActive"
                    variant="primary"
                    size="sm"
                    :disabled="busy"
                    @click="switchLayout(card.layoutId)"
                  >
                    启用方案
                  </BaseButton>
                  <BaseButton variant="secondary" size="sm" :disabled="busy" @click="openRename(card.brief)">
                    重命名
                  </BaseButton>
                </template>
                <BaseButton
                  v-else-if="card.product && !card.product.unlocked"
                  variant="secondary"
                  size="sm"
                  :disabled="busy"
                  @click="buyLayout(card.product)"
                >
                  购买解锁
                </BaseButton>
                <span v-else class="rst-muted">达到条件后可在游戏内或此处解锁</span>
              </div>
            </article>
          </div>
        </section>

        <section v-if="presetSchemes.length" class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>官方预设布局</h3>
              <p class="rst-muted">
                游戏内置标准布局模板一览
              </p>
            </div>
            <span class="rst-muted">{{ presetSchemes.length }} 套模板</span>
          </header>
          <div class="rst-card-grid">
            <article v-for="scheme in presetSchemes" :key="scheme.id" class="rst-sub-card">
              <div class="rst-sub-card__top">
                <strong>{{ scheme.name || `预设方案 #${scheme.id}` }}</strong>
                <span class="rst-pill">槽位 {{ scheme.slot }}</span>
              </div>
              <p class="rst-muted">
                包含 {{ schemeFurnitureCount(scheme) }} 项摆件配置 · 地图 #{{ scheme.mapId || 1 }}
              </p>
            </article>
          </div>
        </section>

        <section v-if="decorRewardLevels.length" class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>装修等级加成</h3>
              <p class="rst-muted">
                提升总装修分可解锁更高金币与经验收益加成
              </p>
            </div>
            <span class="rst-muted">当前 Lv.{{ score?.decor_level || 1 }}</span>
          </header>
          <div class="rst-card-grid">
            <article
              v-for="lv in decorRewardLevels.slice(0, 12)"
              :key="lv.level"
              class="rst-sub-card"
              :class="{ 'is-active': Number(lv.level) === Number(score?.decor_level || 1) }"
            >
              <div class="rst-sub-card__top">
                <strong>装修 Lv.{{ lv.level }}</strong>
                <span class="rst-num">{{ Number(lv.required_score || 0).toLocaleString('zh-CN') }} 分</span>
              </div>
              <p class="rst-muted">
                {{ formatBuffs(lv.buffs) }}
              </p>
            </article>
          </div>
        </section>
      </template>

      <template v-else>
        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>家具品类持有与上限</h3>
              <p class="rst-muted">
                已收集家具皮肤 {{ inventorySkinCount }} 款 · 仓库未摆放家具 {{ inventoryFurnitures.length }} 件
              </p>
            </div>
            <div class="rst-actions">
              <BaseButton variant="secondary" size="sm" :disabled="busy || inventorySkinCount === 0" @click="equipBestSkins">
                一键换最高分皮肤
              </BaseButton>
              <BaseButton v-if="idleTableCount > 0" variant="primary" size="sm" :disabled="busy" @click="placeIdleTables">
                一键摆空闲桌椅 ({{ idleTableCount }})
              </BaseButton>
            </div>
          </header>

          <EmptyState v-if="!furnitureLimitRows.length && !groupedInventoryFurnitures.length" title="暂无库存家具数据" description="进入餐厅获得或收起家具后会显示在这里" icon="i-carbon-box" />
          <div v-else class="rst-card-grid">
            <article v-for="row in furnitureLimitRows" :key="row.key" class="rst-sub-card">
              <div class="rst-sub-card__top">
                <strong>{{ row.type }}</strong>
                <span class="rst-num">{{ row.owned }} / {{ row.limit || '∞' }}</span>
              </div>
              <div v-if="row.limit > 0" class="rst-bar">
                <div class="rst-bar__fill" :style="{ width: `${Math.min(100, (row.owned / row.limit) * 100)}%` }" />
              </div>
            </article>
          </div>

          <div v-if="groupedInventoryFurnitures.length" class="rst-inv-chips">
            <span v-for="inv in groupedInventoryFurnitures.slice(0, 60)" :key="inv.itemId" class="rst-inv-chip">
              <img
                v-if="restaurantStore.furnitureIcon(inv.itemId)"
                :src="restaurantStore.furnitureIcon(inv.itemId)"
                alt=""
                width="18"
                height="18"
                class="rst-inv-chip__icon"
              >
              <span>{{ inv.name }} ×{{ inv.count }}</span>
            </span>
          </div>
        </section>
      </template>
    </RestaurantGate>

    <BaseModal :show="!!renameTarget" title="重命名布局方案" @close="renameTarget = null">
      <div class="space-y-4">
        <BaseInput v-model="renameDraft" label="方案名称" placeholder="输入新的方案名" maxlength="16" />
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" size="sm" @click="renameTarget = null">
            取消
          </BaseButton>
          <BaseButton variant="primary" size="sm" :loading="busy" @click="confirmRename">
            确认修改
          </BaseButton>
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

.rst-score-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.rst-metric {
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

.rst-filter-inputs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rst-select {
  width: 140px;
}

.rst-search {
  width: 190px;
}

.rst-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-sub-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-sub-card.is-active {
  border-color: var(--ui-selected-border);
  background: var(--ui-selected-bg);
}

.rst-sub-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-furn-info {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.rst-furn-icon {
  border-radius: 10px;
  object-fit: contain;
  background: var(--ui-bg-soft);
  flex-shrink: 0;
}

.rst-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-inv-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-inv-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
}

.rst-inv-chip__icon {
  border-radius: 4px;
  object-fit: contain;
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

.rst-note {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--ui-warning-soft);
  color: var(--ui-warning);
  font-size: var(--text-caption, 12px);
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

@media (max-width: 1199px) {
  .rst-score-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .rst-card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-card-grid,
  .rst-score-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .rst-select,
  .rst-search {
    width: 100%;
  }
}
</style>
