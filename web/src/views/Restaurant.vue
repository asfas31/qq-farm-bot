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
  { key: 'restaurant_auto_speed_research', label: '自动加速研发（每次最多 1 个加速道具）' },
  { key: 'restaurant_auto_study', label: '自动派遣学艺 / 偷师' },
  { key: 'restaurant_auto_staff_claim', label: '自动领取员工工资' },
  { key: 'restaurant_auto_hire', label: '自动雇佣员工' },
  { key: 'restaurant_auto_trust_check', label: '自动应答信任检查（最优收益选项）' },
  { key: 'restaurant_auto_buy_takeout', label: '自动购买外卖（钻石优先大份无人机，厨神券买小份；每日限额）' },
  { key: 'restaurant_auto_use_takeout', label: '自动使用外卖道具（大份→中份→小份，每种每次1个）' },
  { key: 'restaurant_auto_clean_social', label: '自动清理餐厅社交物品' },
  { key: 'restaurant_auto_friend_interact', label: '自动好友餐厅互动（进入好友餐厅蹭饭 / 帮清垃圾）' },
  { key: 'restaurant_event_claim', label: '自动领取餐厅活动奖励（开业大吉 / 餐厅相聚等）' },
  { key: 'restaurant_auto_tasks', label: '自动领取餐厅任务奖励' },
  { key: 'restaurant_auto_daily_gift', label: '自动领取餐厅每日礼包' },
  { key: 'restaurant_auto_share', label: '自动领取每日分享礼包' },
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
  <section class="rst-page">
    <header class="rst-page-head">
      <span class="rst-page-head__icon"><span class="i-carbon-restaurant" /></span>
      <div class="min-w-0">
        <h1>餐厅活动</h1>
        <p>餐厅经营自动化开关 + 餐厅活动插件（餐厅相聚、开业大吉、爆单计划）。经营页面见左侧「餐厅」分组。</p>
      </div>
    </header>

    <div class="farm-card rst-panel rst-auto-card">
      <header class="rst-panel__head">
        <h3>餐厅经营自动化</h3>
        <span class="rst-pill">{{ SWITCHES.length }} 项 · 默认全开</span>
      </header>
      <p class="rst-plugin-note" style="margin-bottom: 0">
        按账号保存，开关修改后立即生效；首轮约 45 秒后运行，之后按检查间隔执行。全自动默认全部开启，不想执行的项目可以单独关闭。
      </p>
      <div v-if="!accountId" class="rst-warn-box">请先选择一个账号。</div>
      <div v-else class="rst-auto-grid">
        <label v-for="sw in SWITCHES" :key="sw.key" class="rst-auto-row">
          <span class="text-sm">{{ sw.label }}</span>
          <input type="checkbox" class="rst-switch" :checked="valueOf(sw.key)" :disabled="loading || savingKey === sw.key" @change="toggle(sw.key, ($event.target as HTMLInputElement).checked)">
        </label>
      </div>
    </div>

    <PluginPanelHost domain="restaurant" />
  </section>
</template>
