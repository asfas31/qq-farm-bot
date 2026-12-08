import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import api from '@/api'
import { useAccountStore } from '@/stores/account'
import { useToastStore } from '@/stores/toast'
import { csvCell, downloadText, timestampedName } from '@/utils/admin-format'

export type LeaderboardTab = 'accounts' | 'friends' | 'crops' | 'ranch'

export interface RankMetric {
  key: string
  label: string
  unit?: string
}

export interface RankRow {
  rank: number
  id: string
  name: string
  sub?: string
  avatar?: string
  online?: boolean
  level?: number
  gold?: number
  metrics: Record<string, number | string>
}

interface TabConfig {
  key: LeaderboardTab
  label: string
  icon: string
  metrics: RankMetric[]
  defaultMetric: string
}

export const LEADERBOARD_TABS: TabConfig[] = [
  {
    key: 'accounts',
    label: '我的账号',
    icon: 'i-carbon-user-multiple',
    defaultMetric: 'level',
    metrics: [
      { key: 'level', label: '等级', unit: 'Lv' },
      { key: 'gold', label: '金币' },
      { key: 'expPerHour', label: '经验效率', unit: 'EXP/h' },
      { key: 'coupon', label: '点券' },
      { key: 'goldBean', label: '金豆' },
    ],
  },
  {
    key: 'friends',
    label: '好友榜',
    icon: 'i-carbon-group',
    defaultMetric: 'level',
    metrics: [
      { key: 'level', label: '等级', unit: 'Lv' },
      { key: 'gold', label: '金币' },
      { key: 'lands', label: '土地数', unit: '块' },
    ],
  },
  {
    key: 'crops',
    label: '作物收益',
    icon: 'i-carbon-sprout',
    defaultMetric: 'expPerHour',
    metrics: [
      { key: 'expPerHour', label: '经验/时', unit: 'EXP' },
      { key: 'profitPerHour', label: '利润/时', unit: '金币' },
      { key: 'normalFertilizerExpPerHour', label: '普肥经验/时', unit: 'EXP' },
      { key: 'normalFertilizerProfitPerHour', label: '普肥利润/时', unit: '金币' },
      { key: 'level', label: '等级', unit: 'Lv' },
    ],
  },
  {
    key: 'ranch',
    label: '牧场动物',
    icon: 'i-carbon-cattle',
    defaultMetric: 'expPerHour',
    metrics: [
      { key: 'expPerHour', label: '经验/时', unit: 'EXP' },
      { key: 'netGoldPerHour', label: '净金币/时', unit: '金币' },
      { key: 'cycleSec', label: '生长周期', unit: '秒' },
    ],
  },
]

function toNumber(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function formatNumber(value: unknown): string {
  const n = toNumber(value)
  return n >= 10000 ? n.toLocaleString('zh-CN') : String(n)
}

/**
 * 排行榜数据源统一收口：四个 tab 共用搜索/排序/分页/导出，
 * 每行只保留展示需要的字段，避免把整份好友/账号原始数据塞进组件。
 */
export function useLeaderboard() {
  const toast = useToastStore()
  const accountStore = useAccountStore()
  const { accounts, currentAccountId } = storeToRefs(accountStore)

  const activeTab = ref<LeaderboardTab>('accounts')
  const metric = ref<Record<LeaderboardTab, string>>({
    accounts: 'level',
    friends: 'level',
    crops: 'expPerHour',
    ranch: 'expPerHour',
  })
  const keyword = ref('')
  const sortDesc = ref(true)
  const onlyOnline = ref(false)
  const pageSize = ref(20)
  const page = ref(1)
  const loading = ref(false)
  const autoRefresh = ref(false)
  const lastUpdated = ref(0)
  const error = ref('')

  const rawRows = ref<Record<LeaderboardTab, RankRow[]>>({
    accounts: [],
    friends: [],
    crops: [],
    ranch: [],
  })

  const currentConfig = computed<TabConfig>(() =>
    LEADERBOARD_TABS.find(tab => tab.key === activeTab.value)
    ?? {
      key: 'accounts',
      label: '我的账号',
      icon: 'i-carbon-user-multiple',
      defaultMetric: 'level',
      metrics: [],
    },
  )
  const currentMetric = computed(() => metric.value[activeTab.value])

  const rows = computed(() => {
    const kw = keyword.value.trim().toLowerCase()
    let list = rawRows.value[activeTab.value].filter((row) => {
      if (onlyOnline.value && !row.online)
        return false
      if (!kw)
        return true
      return row.name.toLowerCase().includes(kw)
        || String(row.sub || '').toLowerCase().includes(kw)
        || String(row.id).toLowerCase().includes(kw)
    })
    list = list.slice().sort((a, b) => {
      const av = toNumber(a.metrics[currentMetric.value])
      const bv = toNumber(b.metrics[currentMetric.value])
      const diff = sortDesc.value ? bv - av : av - bv
      return diff || a.name.localeCompare(b.name)
    })
    return list.map((row, index) => ({ ...row, rank: index + 1 }))
  })

  const totalPages = computed(() => Math.max(1, Math.ceil(rows.value.length / pageSize.value)))
  const pagedRows = computed(() => {
    const start = (page.value - 1) * pageSize.value
    return rows.value.slice(start, start + pageSize.value)
  })
  const total = computed(() => rows.value.length)

  async function loadAccounts(): Promise<RankRow[]> {
    const list = accounts.value || []
    const statuses = await Promise.allSettled(list.map(account =>
      api.get('/api/status', { headers: { 'x-account-id': account.id } }),
    ))
    return list.map((account, index) => {
      const result = statuses[index]
      const payload = result && result.status === 'fulfilled'
        ? (result as PromiseFulfilledResult<any>).value?.data?.data
        : null
      const status = payload?.status || payload || {}
      const level = toNumber(status.level ?? status.levelInfo?.level)
      const gold = toNumber(status.gold ?? status.coins ?? status.money)
      const expPerHour = toNumber(status.expPerHour ?? status.efficiency)
      return {
        rank: 0,
        id: String(account.id),
        name: account.nick || account.name || String(account.id),
        sub: account.platform || '',
        avatar: account.avatar,
        online: !!account.running || !!status.connection?.connected,
        level,
        gold,
        metrics: {
          level,
          gold,
          expPerHour,
          coupon: toNumber(status.coupon ?? status.point),
          goldBean: toNumber(status.goldBean ?? status.bean),
        },
      }
    })
  }

  async function loadFriends(): Promise<RankRow[]> {
    if (!currentAccountId.value)
      return []
    const { data } = await api.get('/api/friends', {
      headers: { 'x-account-id': currentAccountId.value },
      skipErrorToast: true,
    } as any)
    if (!data?.ok)
      return []
    return (data.data || []).map((friend: any) => {
      const level = toNumber(friend.level)
      const gold = toNumber(friend.gold)
      return {
        rank: 0,
        id: String(friend.gid ?? ''),
        name: String(friend.name || friend.nick || friend.gid || ''),
        sub: String(friend.gid || ''),
        avatar: friend.avatarUrl,
        online: friend.online === true,
        level,
        gold,
        metrics: {
          level,
          gold,
          lands: toNumber(friend.lands ?? friend.landCount),
        },
      }
    })
  }

  async function loadCrops(): Promise<RankRow[]> {
    if (!currentAccountId.value)
      return []
    const { data } = await api.get('/api/analytics', {
      params: { sort: currentMetric.value },
      headers: { 'x-account-id': currentAccountId.value },
      skipErrorToast: true,
    } as any)
    if (!Array.isArray(data?.data))
      return []
    return data.data.map((item: any) => ({
      rank: 0,
      id: String(item.seedId ?? item.id ?? ''),
      name: String(item.name || item.seedId || ''),
      sub: item.growTimeStr ? String(item.growTimeStr) : '',
      level: toNumber(item.level),
      metrics: {
        expPerHour: toNumber(item.expPerHour),
        profitPerHour: toNumber(item.profitPerHour),
        normalFertilizerExpPerHour: toNumber(item.normalFertilizerExpPerHour),
        normalFertilizerProfitPerHour: toNumber(item.normalFertilizerProfitPerHour),
        level: toNumber(item.level),
      },
    }))
  }

  async function loadRanch(): Promise<RankRow[]> {
    const { data } = await api.get('/api/ranch/animal-rankings', {
      params: { sortBy: currentMetric.value },
      skipErrorToast: true,
    } as any)
    if (!data?.ok || !Array.isArray(data.data))
      return []
    return data.data.map((item: any) => ({
      rank: 0,
      id: String(item.animalId ?? item.id ?? ''),
      name: String(item.name || item.animalId || ''),
      sub: String(item.kind || ''),
      metrics: {
        expPerHour: toNumber(item.expPerHour),
        netGoldPerHour: toNumber(item.netGoldPerHour),
        cycleSec: toNumber(item.cycleSec),
      },
    }))
  }

  async function load(): Promise<void> {
    loading.value = true
    error.value = ''
    try {
      const loaders: Record<LeaderboardTab, () => Promise<RankRow[]>> = {
        accounts: loadAccounts,
        friends: loadFriends,
        crops: loadCrops,
        ranch: loadRanch,
      }
      const target = activeTab.value
      rawRows.value = {
        ...rawRows.value,
        [target]: await loaders[target](),
      }
      if (page.value > totalPages.value)
        page.value = 1
      lastUpdated.value = Date.now()
    }
    catch (e: any) {
      error.value = String(e?.message || e || '加载排行榜失败')
      toast.error(error.value)
    }
    finally {
      loading.value = false
    }
  }

  async function loadAll(): Promise<void> {
    for (const tab of LEADERBOARD_TABS) {
      activeTab.value = tab.key
      await load()
    }
  }

  function setTab(tab: LeaderboardTab): void {
    if (activeTab.value === tab)
      return
    activeTab.value = tab
    keyword.value = ''
    page.value = 1
    sortDesc.value = true
    void load()
  }

  function setMetric(key: string): void {
    metric.value[activeTab.value] = key
    page.value = 1
    if (activeTab.value === 'crops' || activeTab.value === 'ranch')
      void load()
  }

  function exportCsvFile(): void {
    if (!rows.value.length) {
      toast.error('当前没有可导出的数据')
      return
    }
    const header = ['排名', '名称', '标识', ...currentConfig.value.metrics.map(m => m.label)]
    const dataRows = rows.value.map(row => [
      String(row.rank),
      row.name,
      row.sub || row.id,
      ...currentConfig.value.metrics.map(m => formatNumber(row.metrics[m.key])),
    ])
    const csv = [header, ...dataRows].map(row => row.map(csvCell).join(',')).join('\r\n')
    downloadText(timestampedName(`leaderboard-${activeTab.value}`, 'csv'), csv, 'text/csv;charset=utf-8')
    toast.success(`已导出 ${rows.value.length} 条排行`)
  }

  function formatValue(value: unknown): string {
    return formatNumber(value)
  }

  return {
    tabs: LEADERBOARD_TABS,
    activeTab,
    currentConfig,
    currentMetric,
    metric,
    keyword,
    sortDesc,
    onlyOnline,
    pageSize,
    page,
    loading,
    autoRefresh,
    lastUpdated,
    error,
    rows,
    pagedRows,
    total,
    totalPages,
    load,
    loadAll,
    setTab,
    setMetric,
    exportCsvFile,
    formatValue,
  }
}
