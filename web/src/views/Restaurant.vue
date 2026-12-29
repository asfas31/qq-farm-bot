<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import api from '@/api'
import { useToastStore } from '@/stores/toast'
import PluginPanelHost from '@/components/PluginPanelHost.vue'

const toast = useToastStore()
const accountId = useStorage('current_account_id', '')
const automation = ref<Record<string, any>>({})
const savingKey = ref('')
const loading = ref(false)

const SWITCHES = [
  { key: 'restaurant_auto_orders', label: '自动上菜 / 结账（处理订单）' },
  { key: 'restaurant_auto_restock', label: '自动补货（库存低于阈值时补菜）' },
  { key: 'restaurant_auto_research', label: '自动研发菜谱（消耗资源）' },
  { key: 'restaurant_auto_study', label: '自动派遣学艺 / 偷师' },
  { key: 'restaurant_auto_staff_claim', label: '自动领取员工工资' },
  { key: 'restaurant_auto_hire', label: '自动雇佣员工' },
  { key: 'restaurant_auto_use_takeout', label: '自动使用外卖道具' },
  { key: 'restaurant_auto_clean_social', label: '自动清理餐厅社交物品' },
  { key: 'restaurant_auto_friend_interact', label: '自动好友餐厅互动（偷菜/清垃圾）' },
  { key: 'restaurant_event_claim', label: '自动领取餐厅活动奖励（开业大吉 / 餐厅相聚等）' },
  { key: 'restaurant_auto_tasks', label: '自动领取餐厅任务奖励' },
  { key: 'restaurant_auto_daily_gift', label: '自动领取餐厅每日礼包' },
  { key: 'restaurant_auto_build', label: '自动装修 / 摆放家具（桌椅/灶台/出餐台/学艺台）/ 升级' },
  { key: 'restaurant_auto_skin', label: '自动装备家具皮肤' },
]

function valueOf(key: string): boolean {
  return automation.value?.[key] !== false
}

async function fetchAutomation() {
  if (!accountId.value) { automation.value = {}; return }
  loading.value = true
  try {
    const { data } = await api.get('/api/settings', { skipErrorToast: true } as any)
    automation.value = data?.data?.automation || {}
  } catch { automation.value = {} } finally { loading.value = false }
}

async function toggle(key: string, next: boolean) {
  if (!accountId.value || savingKey.value) return
  savingKey.value = key
  try {
    await api.post('/api/automation', { [key]: next }, { headers: { 'x-account-id': accountId.value } })
    automation.value = { ...automation.value, [key]: next }
    toast.success(`${next ? '已开启' : '已关闭'}：${SWITCHES.find(s => s.key === key)?.label || key}`)
  } catch (error: any) {
    toast.error(error?.response?.data?.error || error?.message || '保存餐厅自动化开关失败')
  } finally { savingKey.value = '' }
}

watch(accountId, () => { void fetchAutomation() })
onMounted(() => { void fetchAutomation() })
</script>

<template>
  <section class="space-y-4">
    <header class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 class="flex items-center gap-2 text-xl font-bold text-gray-900">
          <span class="i-carbon-restaurant h-5 w-5 text-sky-600" />
          餐厅活动
        </h1>
        <p class="mt-1 text-sm text-gray-500">
          餐厅经营自动化开关 + 餐厅活动插件（餐厅相聚、开业大吉、爆单计划）。经营页面见左侧「餐厅」分组。
        </p>
      </div>
    </header>

    <div class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <h2 class="text-base font-semibold text-gray-900">餐厅经营自动化</h2>
      <p class="mt-1 text-xs text-gray-500">按账号保存；开关立即生效，首轮约 45 秒后运行（之后按检查间隔）。涉及消耗资源/雇佣的开关默认关闭，请按需开启。</p>
      <div v-if="!accountId" class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">请先选择一个账号。</div>
      <div v-else class="mt-3 grid gap-2 sm:grid-cols-2">
        <label v-for="sw in SWITCHES" :key="sw.key" class="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2">
          <span class="text-sm text-gray-700">{{ sw.label }}</span>
          <input type="checkbox" class="h-4 w-4 shrink-0 accent-sky-600" :checked="valueOf(sw.key)" :disabled="loading || savingKey === sw.key" @change="toggle(sw.key, ($event.target as HTMLInputElement).checked)">
        </label>
      </div>
    </div>

    <PluginPanelHost domain="restaurant" />
  </section>
</template>
