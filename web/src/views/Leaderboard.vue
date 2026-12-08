<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseSwitch from '@/components/ui/BaseSwitch.vue'
import { useLeaderboard } from '@/composables/useLeaderboard'
import { formatTime } from '@/utils/admin-format'

const board = useLeaderboard()

const {
  tabs,
  activeTab,
  currentConfig,
  currentMetric,
  keyword,
  sortDesc,
  onlyOnline,
  pageSize,
  page,
  loading,
  autoRefresh,
  lastUpdated,
  error,
  pagedRows,
  total,
  totalPages,
  load,
  setTab,
  setMetric,
  exportCsvFile,
  formatValue,
} = board

const refreshTimer = ref<number | null>(null)
const AUTO_REFRESH_MS = 60_000

function stopAutoRefresh(): void {
  if (refreshTimer.value !== null) {
    window.clearInterval(refreshTimer.value)
    refreshTimer.value = null
  }
}

function startAutoRefresh(): void {
  stopAutoRefresh()
  if (autoRefresh.value)
    refreshTimer.value = window.setInterval(() => void load(), AUTO_REFRESH_MS)
}

watch(autoRefresh, startAutoRefresh)
watch(() => [activeTab.value, pageSize.value, onlyOnline.value], () => {
  page.value = 1
})

onMounted(() => {
  void load()
  startAutoRefresh()
})

onBeforeUnmount(stopAutoRefresh)

const showing = computed(() => {
  if (!total.value)
    return '0'
  const start = (page.value - 1) * pageSize.value + 1
  const end = Math.min(start + pagedRows.value.length - 1, total.value)
  return `${start}-${end} / ${total.value}`
})

// v-model 直接读写当前 tab 的指标，改动时由 setMetric 触发对应数据源重新加载。
const currentMetricValues = computed({
  get: () => currentMetric.value,
  set: (value: string) => setMetric(value),
})
</script>

<template>
  <div class="leaderboard-page">
    <header class="lb-header">
      <div>
        <h1 class="lb-title"><span class="i-carbon-trophy" />排行榜</h1>
        <p class="lb-subtitle">按等级、金币与收益效率横向比较账号、好友、作物和牧场动物。</p>
      </div>
      <div class="lb-header-actions">
        <BaseSwitch v-model="autoRefresh" label="自动刷新" />
        <BaseButton variant="secondary" size="sm" :loading="loading" @click="load">
          <span class="i-carbon-renew mr-1" />刷新
        </BaseButton>
        <BaseButton variant="primary" size="sm" @click="exportCsvFile">
          <span class="i-carbon-download mr-1" />导出 CSV
        </BaseButton>
      </div>
    </header>

    <div class="lb-meta">
      <span v-if="lastUpdated">最后更新 {{ formatTime(lastUpdated) }}</span>
      <span>每 {{ AUTO_REFRESH_MS / 1000 }} 秒自动刷新</span>
      <span v-if="error" class="lb-error">{{ error }}</span>
    </div>

    <nav class="lb-tabs" aria-label="排行榜分类">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="lb-tab"
        :class="{ 'is-active': activeTab === tab.key }"
        :aria-current="activeTab === tab.key ? 'page' : undefined"
        @click="setTab(tab.key)"
      >
        <span :class="tab.icon" aria-hidden="true" />
        {{ tab.label }}
      </button>
    </nav>

    <section class="lb-panel">
      <div class="lb-toolbar">
        <BaseInput v-model="keyword" type="text" placeholder="搜索名称 / 标识" class="lb-search" />
        <label v-if="activeTab === 'accounts'" class="lb-field">
          <span>仅在线</span>
          <BaseSwitch v-model="onlyOnline" label="" />
        </label>
        <label class="lb-field">
          <span>排行指标</span>
          <select v-model="currentMetricValues" class="lb-select" @change="setMetric(currentMetricValues)">
            <option v-for="item in currentConfig.metrics" :key="item.key" :value="item.key">{{ item.label }}</option>
          </select>
        </label>
        <label class="lb-field">
          <span>每页</span>
          <select v-model.number="pageSize" class="lb-select lb-page-size">
            <option :value="10">10</option>
            <option :value="20">20</option>
            <option :value="50">50</option>
          </select>
        </label>
        <BaseButton variant="ghost" size="sm" @click="sortDesc = !sortDesc">
          {{ sortDesc ? '降序 ↓' : '升序 ↑' }}
        </BaseButton>
      </div>

      <div v-if="loading && !pagedRows.length" class="lb-state">
        <span class="i-svg-spinners-90-ring-with-bg inline-block text-2xl" />
        <p>加载中...</p>
      </div>
      <div v-else-if="!pagedRows.length" class="lb-state">
        <span class="i-carbon-chart-line text-3xl text-gray-400" />
        <p>暂无排行数据</p>
        <p class="lb-hint">{{ activeTab === 'friends' || activeTab === 'crops' ? '请先选择账号并确认连接后刷新。' : '点击右上角刷新重试。' }}</p>
      </div>
      <div v-else class="lb-table-wrap">
        <table class="lb-table">
          <thead>
            <tr>
              <th class="lb-rank-col">#</th>
              <th>名称</th>
              <th v-for="item in currentConfig.metrics" :key="item.key" class="lb-num-col">
                {{ item.label }}<small v-if="item.unit">（{{ item.unit }}）</small>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in pagedRows" :key="`${activeTab}-${row.id}`">
              <td class="lb-rank-col">
                <span class="lb-rank" :class="`rank-${row.rank}`">{{ row.rank }}</span>
              </td>
              <td>
                <div class="lb-name-cell">
                  <img v-if="row.avatar" :src="row.avatar" alt="" class="lb-avatar" loading="lazy">
                  <span class="lb-name">{{ row.name }}</span>
                  <span v-if="row.sub" class="lb-sub">{{ row.sub }}</span>
                  <span v-if="row.online !== undefined" class="lb-online" :class="row.online ? 'is-on' : 'is-off'">
                    {{ row.online ? '在线' : '离线' }}
                  </span>
                </div>
              </td>
              <td v-for="item in currentConfig.metrics" :key="item.key" class="lb-num-col">
                <strong v-if="item.key === currentMetric" class="lb-highlight">{{ formatValue(row.metrics[item.key]) }}</strong>
                <span v-else>{{ formatValue(row.metrics[item.key]) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <footer class="lb-footer">
        <span>显示 {{ showing }}</span>
        <div class="lb-pager">
          <BaseButton variant="ghost" size="sm" :disabled="page <= 1" @click="page -= 1">上一页</BaseButton>
          <span class="lb-page-info">{{ page }} / {{ totalPages }}</span>
          <BaseButton variant="ghost" size="sm" :disabled="page >= totalPages" @click="page += 1">下一页</BaseButton>
        </div>
      </footer>
    </section>

    <p class="lb-note">指标口径：账号榜取当前账号状态；好友榜取好友列表；作物榜取收益分析；牧场榜取动物收益排行。点击「导出 CSV」导出当前筛选结果。</p>
  </div>
</template>

<style scoped>
.leaderboard-page { min-width: 0; color: var(--theme-text); }
.lb-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.lb-title { display: flex; align-items: center; gap: 8px; font-size: 1.35rem; font-weight: 700; }
.lb-subtitle { margin-top: 4px; font-size: 0.85rem; color: var(--theme-muted); }
.lb-header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.lb-meta { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 10px; font-size: 0.78rem; color: var(--theme-muted); }
.lb-error { color: #dc2626; }
.lb-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; border-bottom: 1px solid var(--surface-border); }
.lb-tab { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--theme-muted); font-size: 0.9rem; cursor: pointer; }
.lb-tab:hover { color: var(--theme-text); }
.lb-tab.is-active { color: var(--theme-primary, #16a34a); border-bottom-color: currentColor; font-weight: 600; }
.lb-panel { padding: 14px; border: 1px solid var(--surface-border); border-radius: var(--radius-card, 10px); background: var(--surface-1); }
.lb-toolbar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin-bottom: 12px; }
.lb-search { min-width: 220px; flex: 1 1 240px; }
.lb-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; color: var(--theme-muted); }
.lb-select, .lb-page-size { min-width: 140px; padding: 7px 9px; border: 1px solid var(--surface-border-strong, var(--surface-border)); border-radius: 6px; background: var(--surface-2, transparent); color: var(--theme-text); font-size: 0.85rem; }
.lb-page-size { min-width: 72px; }
.lb-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 220px; color: var(--theme-muted); }
.lb-hint { font-size: 0.8rem; opacity: 0.8; }
.lb-table-wrap { overflow-x: auto; }
.lb-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
.lb-table th, .lb-table td { padding: 9px 10px; border-bottom: 1px solid var(--surface-border); text-align: left; white-space: nowrap; }
.lb-table th { font-size: 0.78rem; font-weight: 600; color: var(--theme-muted); background: var(--surface-2, transparent); }
.lb-table th small { font-weight: 400; opacity: 0.7; }
.lb-table tbody tr:hover { background: var(--surface-hover, rgba(0,0,0,0.03)); }
.lb-rank-col { width: 56px; text-align: center; }
.lb-num-col { text-align: right; font-variant-numeric: tabular-nums; }
.lb-rank { display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--surface-3, rgba(0,0,0,0.05)); font-weight: 700; font-size: 0.8rem; }
.lb-rank.rank-1 { background: #f59e0b; color: #fff; }
.lb-rank.rank-2 { background: #94a3b8; color: #fff; }
.lb-rank.rank-3 { background: #b45309; color: #fff; }
.lb-name-cell { display: flex; align-items: center; gap: 8px; }
.lb-avatar { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; }
.lb-name { font-weight: 600; }
.lb-sub { font-size: 0.75rem; color: var(--theme-muted); }
.lb-online { margin-left: auto; padding: 2px 7px; border-radius: 10px; font-size: 0.72rem; }
.lb-online.is-on { background: #dcfce7; color: #166534; }
.lb-online.is-off { background: var(--surface-3, rgba(0,0,0,0.05)); color: var(--theme-muted); }
.lb-highlight { color: var(--theme-primary, #16a34a); }
.lb-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; font-size: 0.8rem; color: var(--theme-muted); }
.lb-pager { display: flex; align-items: center; gap: 10px; }
.lb-page-info { font-variant-numeric: tabular-nums; }
.lb-note { margin-top: 10px; font-size: 0.78rem; color: var(--theme-muted); }
@media (max-width: 640px) {
  .lb-header-actions { width: 100%; }
  .lb-search { min-width: 100%; }
  .lb-field { flex: 1 1 120px; }
}
</style>
