<script setup lang="ts">
import NTab from '@/components/ui/NTab.vue'
import { storeToRefs } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConfirmModal from '@/components/ConfirmModal.vue'
import PageTabs from '@/components/PageTabs.vue'
import RestaurantGate from '@/components/restaurant/RestaurantGate.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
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

type TabKey = 'staffs' | 'market' | 'jobs'
const activeTab = computed<TabKey>({
  get() {
    const q = String(route.query.tab || '')
    return q === 'market' || q === 'jobs' ? q : 'staffs'
  },
  set(tab) {
    if (tab !== activeTab.value)
      void router.replace({ query: { ...route.query, tab } })
  },
})

const data = computed(() => restaurantStore.pages.staff || null)
const loading = computed(() => Boolean(restaurantStore.loadingPages.staff))
const busy = computed(() => restaurantStore.busy)

async function refresh(silent = false) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  await restaurantStore.loadPage(id, 'staff', { silent })
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void refresh(false)
}, { immediate: true })

const employerState = computed(() => data.value?.overview?.employer_state || {})
const employeeState = computed(() => data.value?.overview?.employee_state || {})
const staffs = computed<any[]>(() => employerState.value.staffs || [])
const quotas = computed<any[]>(() => employerState.value.quotas || [])
const maxStaffs = computed(() => Number(employerState.value.max_staffs || 0))
const candidates = computed<any[]>(() => data.value?.candidates || [])
const candidatesError = computed(() => String(data.value?.candidatesError || ''))
const todayBuffs = computed<any[]>(() => employeeState.value.today_buffs || [])
const pendingRewards = computed<any[]>(() => data.value?.records?.pending_rewards || [])
const activeJobs = computed<any[]>(() => employeeState.value.active || [])
const historyJobs = computed<any[]>(() => employeeState.value.history || [])
const tiers = computed<any[]>(() => data.value?.tiers || [])

const JOB_LABELS: Record<number, string> = { 1: '厨师', 2: '服务员', 3: '保安' }
const JOB_OPTIONS = [
  { label: '厨师', value: 1 },
  { label: '服务员', value: 2 },
  { label: '保安', value: 3 },
]

const jobChoices = reactive<Record<string, number>>({})
const tierChoices = reactive<Record<string, number>>({})
const dismissTarget = ref<any>(null)
const resignTarget = ref<any>(null)

function jobName(job: unknown) {
  return JOB_LABELS[Number(job)] || '员工'
}

function sourceName(source: unknown) {
  return Number(source) === 2 ? '餐厅 NPC' : '好友'
}

function empStatusLabel(status: unknown) {
  const s = Number(status)
  if (s === 1)
    return '工作中'
  if (s === 2)
    return '待领工资'
  if (s === 3)
    return '已领取'
  return '已结束'
}

function candidateKey(c: any) {
  return `${c.target?.source || 1}:${c.target?.gid || c.cfg_id || 0}`
}

function getJobChoice(c: any) {
  const k = candidateKey(c)
  return jobChoices[k] || Number(c.working_job) || 1
}

function getTierChoice(c: any) {
  const k = candidateKey(c)
  return tierChoices[k] || Number(c.hire_costs?.[0]?.tier_id || tiers.value[0]?.id || 1)
}

function tierName(tierId: number) {
  const found = tiers.value.find(t => Number(t.id) === Number(tierId))
  if (!found)
    return `档位 #${tierId}`
  const hours = Math.round(Number(found.hire_sec || 0) / 3600)
  return found.name || (hours ? `${hours} 小时` : `档位 #${tierId}`)
}

async function changeJob(staff: any, job: number) {
  const id = String(currentAccountId.value || '')
  if (!id || !staff.employment_id)
    return
  const res = await restaurantStore.runAction(id, 'changeStaffJob', { employmentId: Number(staff.employment_id), job }, ['staff', 'overview'])
  if (res.ok)
    toast.success(`已调整为 ${jobName(job)}`)
  else
    toast.error(res.error || '换岗失败')
}

async function confirmDismiss() {
  const id = String(currentAccountId.value || '')
  const target = dismissTarget.value
  if (!id || !target)
    return
  const res = await restaurantStore.runAction(id, 'dismissStaff', { employmentId: Number(target.employment_id) }, ['staff', 'overview'])
  if (res.ok) {
    toast.success('已解雇该员工')
    dismissTarget.value = null
  }
  else {
    toast.error(res.error || '解雇失败')
  }
}

async function hireCandidate(c: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'hireStaff', {
    source: Number(c.target?.source) || 1,
    targetId: Number(c.target?.gid),
    tierId: getTierChoice(c),
    job: getJobChoice(c),
    cfgId: Number(c.cfg_id),
  }, ['staff', 'overview'])
  if (res.ok)
    toast.success(`已雇佣 ${c.target?.name || '员工'}`)
  else
    toast.error(res.error || '雇佣失败')
}

async function claimWage(employmentIds: number[]) {
  const id = String(currentAccountId.value || '')
  if (!id || !employmentIds.length)
    return
  const res = await restaurantStore.runAction(id, 'claimWage', { employmentIds }, ['staff', 'overview'])
  if (res.ok)
    toast.success('已领取兼职工资')
  else
    toast.error(res.error || '领取工资失败')
}

async function claimEmploymentRewards() {
  const id = String(currentAccountId.value || '')
  const ids = pendingRewards.value.map(r => Number(r.employment_id)).filter(Boolean)
  if (!id || !ids.length)
    return
  const res = await restaurantStore.runAction(id, 'claimEmploymentReward', { employmentIds: ids }, ['staff', 'overview'])
  if (res.ok)
    toast.success('已领取待领雇佣奖励')
  else
    toast.error(res.error || '领取雇佣奖励失败')
}

async function confirmResign() {
  const id = String(currentAccountId.value || '')
  const target = resignTarget.value
  if (!id || !target)
    return
  const res = await restaurantStore.runAction(id, 'resignEmployment', { employmentId: Number(target.employment_id) }, ['staff', 'overview'])
  if (res.ok) {
    toast.success('已提交辞职')
    resignTarget.value = null
  }
  else {
    toast.error(res.error || '辞职失败')
  }
}

const claimableWageIds = computed(() =>
  activeJobs.value.filter(r => Number(r.status) === 2 && Number(r.employment_id) > 0).map(r => Number(r.employment_id)),
)
</script>

<template>
  <div class="rst-page">
    <PageTabs v-model:value="activeTab">
      <NTab name="staffs">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-events" />店铺员工 ({{ staffs.length }}/{{ maxStaffs || 0 }})</span>
      </NTab>
      <NTab name="market">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-user-follow" />人才市场 ({{ candidates.length }})</span>
      </NTab>
      <NTab name="jobs">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-portfolio" />我的兼职 ({{ activeJobs.length }})</span>
      </NTab>
      <template #suffix>
        <RefreshButton :loading="loading" title="刷新员工与兼职" @click="refresh(false)" />
      </template>
    </PageTabs>

    <RestaurantGate page="staff" subject="员工与兼职信息" @retry="refresh(false)" @created="refresh(false)">
      <section v-if="todayBuffs.length || pendingRewards.length" class="farm-card rst-panel">
        <div class="rst-panel__head">
          <div>
            <h3>今日员工增益</h3>
            <p class="rst-muted">
              <template v-if="todayBuffs.length">
                {{ todayBuffs.map(b => b.name || `增益 #${b.cfg_id}`).join(' · ') }}
              </template>
              <template v-else>
                有 {{ pendingRewards.length }} 项待领雇佣结算奖励
              </template>
            </p>
          </div>
          <BaseButton v-if="pendingRewards.length" variant="primary" size="sm" :disabled="busy" @click="claimEmploymentRewards">
            领取雇佣奖励 ({{ pendingRewards.length }})
          </BaseButton>
        </div>
      </section>

      <section v-if="activeTab === 'staffs'" class="farm-card rst-panel">
        <header class="rst-panel__head">
          <div>
            <h3>在职员工</h3>
            <p class="rst-muted">
              <template v-if="quotas.length">
                <span v-for="(q, idx) in quotas" :key="q.job">
                  {{ idx > 0 ? ' · ' : '' }}{{ jobName(q.job) }}上限 {{ q.max }}
                </span>
              </template>
              <template v-else>
                员工上限 {{ maxStaffs }} 人
              </template>
            </p>
          </div>
          <BaseButton variant="secondary" size="sm" @click="activeTab = 'market'">
            前往人才市场雇佣
          </BaseButton>
        </header>

        <EmptyState v-if="!staffs.length" title="暂无在职员工" description="前往人才市场雇佣好友或 NPC 协助打理餐厅" icon="i-carbon-events" />
        <div v-else class="rst-card-grid">
          <article v-for="staff in staffs" :key="staff.employment_id || staff.staff_id" class="rst-sub-card">
            <div class="rst-sub-card__top">
              <strong>{{ staff.profile?.name || `员工 #${staff.staff_id}` }}</strong>
              <span class="rst-pill">{{ jobName(staff.job) }}</span>
            </div>
            <p class="rst-muted">
              {{ staff.employment_id ? `雇佣编号 #${staff.employment_id}` : '常驻员工' }}
            </p>
            <div v-if="staff.employment_id" class="rst-actions">
              <BaseButton
                v-for="opt in JOB_OPTIONS.filter(o => o.value !== Number(staff.job))"
                :key="opt.value"
                variant="secondary"
                size="sm"
                :disabled="busy || staff.can_change_job === false"
                @click="changeJob(staff, opt.value)"
              >
                转{{ opt.label }}
              </BaseButton>
              <BaseButton variant="text" size="sm" :disabled="busy" @click="dismissTarget = staff">
                解雇
              </BaseButton>
            </div>
          </article>
        </div>
      </section>

      <section v-else-if="activeTab === 'market'" class="farm-card rst-panel">
        <header class="rst-panel__head">
          <div>
            <h3>可雇佣候选</h3>
            <p class="rst-muted">
              可选择目标岗位与雇佣时长档位后一键雇佣
            </p>
          </div>
          <span class="rst-muted">共 {{ candidates.length }} 人</span>
        </header>

        <EmptyState
          v-if="!candidates.length"
          :title="candidatesError ? candidatesError : '暂无可雇佣人选'"
          :description="candidatesError ? '达到餐厅解锁条件后即可在人才市场雇佣好友或 NPC' : '稍后刷新或添加更多开启餐厅的好友'"
          icon="i-carbon-user-multiple"
        />
        <div v-else class="rst-card-grid">
          <article v-for="c in candidates" :key="candidateKey(c)" class="rst-sub-card">
            <div class="rst-sub-card__top">
              <strong>{{ c.target?.name || `候选 #${c.target?.gid || c.cfg_id}` }}</strong>
              <span class="rst-pill">{{ Number(c.state) === 1 ? '可雇佣' : '忙碌中' }}</span>
            </div>
            <p class="rst-muted">
              {{ sourceName(c.target?.source) }} · {{ c.shop?.name || '暂无餐厅名' }}
            </p>
            <div class="rst-select-pair">
              <BaseSelect
                :model-value="getJobChoice(c)"
                :options="JOB_OPTIONS"
                @update:model-value="v => jobChoices[candidateKey(c)] = Number(v)"
              />
              <BaseSelect
                v-if="(c.hire_costs || []).length"
                :model-value="getTierChoice(c)"
                :options="(c.hire_costs || []).map((hc: any) => ({ label: tierName(hc.tier_id), value: Number(hc.tier_id) }))"
                @update:model-value="v => tierChoices[candidateKey(c)] = Number(v)"
              />
            </div>
            <div class="rst-actions">
              <BaseButton
                variant="primary"
                size="sm"
                :disabled="busy || Number(c.state) !== 1"
                @click="hireCandidate(c)"
              >
                雇佣上岗
              </BaseButton>
            </div>
          </article>
        </div>
      </section>

      <section v-else class="farm-card rst-panel">
        <header class="rst-panel__head">
          <div>
            <h3>我的兼职记录</h3>
            <p class="rst-muted">
              在职 {{ activeJobs.length }} 份 · 历史 {{ historyJobs.length }} 份
            </p>
          </div>
          <BaseButton
            variant="primary"
            size="sm"
            :disabled="busy || !claimableWageIds.length"
            @click="claimWage(claimableWageIds)"
          >
            {{ claimableWageIds.length ? `一键领工资 (${claimableWageIds.length})` : '暂无待领工资' }}
          </BaseButton>
        </header>

        <EmptyState v-if="!activeJobs.length && !historyJobs.length" title="暂无兼职记录" description="在好友餐厅打工后将在此展示收益与状态" icon="i-carbon-portfolio" />
        <div v-else class="rst-job-list">
          <article v-for="row in [...activeJobs, ...historyJobs].slice(0, 30)" :key="row.employment_id" class="rst-job-row">
            <div class="min-w-0 flex-1">
              <div class="rst-sub-card__top">
                <strong>{{ row.shop?.name || '好友餐厅' }}</strong>
                <span class="rst-pill">{{ empStatusLabel(row.status) }}</span>
              </div>
              <p class="rst-muted mt-1">
                {{ jobName(row.job) }} · 预计薪资 {{ Number(row.expect_wage || 0).toLocaleString('zh-CN') }}
              </p>
            </div>
            <div class="rst-actions">
              <BaseButton v-if="Number(row.status) === 2" variant="primary" size="sm" :disabled="busy" @click="claimWage([Number(row.employment_id)])">
                领工资
              </BaseButton>
              <BaseButton v-if="Number(row.status) === 1" variant="secondary" size="sm" :disabled="busy" @click="resignTarget = row">
                辞职
              </BaseButton>
            </div>
          </article>
        </div>
      </section>
    </RestaurantGate>

    <ConfirmModal
      :show="!!dismissTarget"
      title="确认解雇员工"
      :message="`确定解雇「${dismissTarget?.profile?.name || '该员工'}」吗？`"
      confirm-text="确认解雇"
      type="danger"
      :loading="busy"
      @cancel="dismissTarget = null"
      @confirm="confirmDismiss"
    />

    <ConfirmModal
      :show="!!resignTarget"
      title="确认辞职"
      :message="`确定辞去「${resignTarget?.shop?.name || '该餐厅'}」的兼职工作吗？`"
      confirm-text="确认辞职"
      type="danger"
      :loading="busy"
      @cancel="resignTarget = null"
      @confirm="confirmResign"
    />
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

.rst-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-sub-card,
.rst-job-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-job-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-job-row {
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 10px;
}

.rst-sub-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-select-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.rst-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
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

.rst-muted {
  margin: 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

@media (max-width: 1199px) {
  .rst-card-grid,
  .rst-job-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-card-grid,
  .rst-job-list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
