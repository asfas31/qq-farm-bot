<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import api, { getApiErrorMessage } from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseSwitch from '@/components/ui/BaseSwitch.vue'
import BaseTextarea from '@/components/ui/BaseTextarea.vue'
import { useUserStore } from '@/stores/user'

/**
 * 安全审计页：把原来塞在「设置 → 系统设置」里的登录日志与安全策略独立出来。
 * 只有超级管理员能进（路由 meta.adminOnly + 侧栏按角色追加）。
 */

const userStore = useUserStore()

// ==================== 安全策略 ====================
const policyLoading = ref(false)
const policySaving = ref(false)
const policyError = ref('')
const policyNotice = ref('')
const currentIp = ref('')
const currentIpAllowed = ref(true)
const form = ref({
  allowlistText: '',
  adminIpBinding: true,
  flagNewAdminIp: true,
  trustedProxiesText: '127.0.0.1\n::1',
})

// ==================== 在线会话 ====================
const sessions = ref<any[]>([])
const sessionBusy = ref(false)

// ==================== 登录日志 ====================
const audits = ref<any[]>([])
const auditLoading = ref(false)
const auditError = ref('')
const autoRefresh = ref(true)
const filters = ref({
  username: '',
  ip: '',
  region: '',
  action: '',
  result: '',
  limit: 100,
})

const actionOptions = [
  { value: '', label: '全部动作' },
  { value: 'login', label: '登录' },
  { value: 'logout', label: '退出' },
  { value: 'restart', label: '重启服务' },
  { value: 'session', label: '会话操作' },
  { value: 'policy', label: '安全策略' },
]

const resultOptions = [
  { value: '', label: '全部结果' },
  { value: 'success', label: '成功' },
  { value: 'failure', label: '失败' },
]

const allowedCount = computed(() => sessions.value.filter(item => item.role === 'admin').length)

function splitRules(text: string) {
  return String(text || '')
    .split(/[\s,;]+/)
    .map(item => item.trim())
    .filter(Boolean)
}

function formatTime(value: any) {
  const ms = Number(value)
  if (!ms)
    return '—'
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN', { hour12: false })
}

function formatAuditAction(action: string) {
  return {
    login: '登录',
    logout: '退出',
    restart: '重启服务',
    session: '会话操作',
    policy: '安全策略',
  }[action] || action || '—'
}

async function loadSecurity() {
  if (!userStore.isAdmin)
    return
  policyLoading.value = true
  policyError.value = ''
  try {
    const { data } = await api.get('/api/admin/security')
    if (!data?.ok)
      throw new Error(getApiErrorMessage(data, '加载安全设置失败'))
    const info = data.data || {}
    const policy = info.policy || {}
    form.value = {
      allowlistText: Array.isArray(policy.adminIpAllowlist) ? policy.adminIpAllowlist.join('\n') : '',
      adminIpBinding: policy.adminIpBinding !== false,
      flagNewAdminIp: policy.flagNewAdminIp !== false,
      trustedProxiesText: Array.isArray(policy.trustedProxies) ? policy.trustedProxies.join('\n') : '',
    }
    sessions.value = Array.isArray(info.sessions) ? info.sessions : []
    currentIp.value = String(info.currentIp || '')
    currentIpAllowed.value = info.currentIpAllowed !== false
  }
  catch (e: any) {
    policyError.value = getApiErrorMessage(e, '加载安全设置失败')
  }
  finally {
    policyLoading.value = false
  }
}

async function savePolicy() {
  policySaving.value = true
  policyError.value = ''
  policyNotice.value = ''
  try {
    const { data } = await api.put('/api/admin/security', {
      adminIpAllowlist: splitRules(form.value.allowlistText),
      adminIpBinding: form.value.adminIpBinding,
      flagNewAdminIp: form.value.flagNewAdminIp,
      trustedProxies: splitRules(form.value.trustedProxiesText),
    })
    if (!data?.ok)
      throw new Error(getApiErrorMessage(data, '保存安全设置失败'))
    currentIpAllowed.value = data.data?.currentIpAllowed !== false
    policyNotice.value = currentIpAllowed.value
      ? '安全设置已保存'
      : '已保存，但当前 IP 不在白名单内：刷新页面后将无法再用该网络登录管理员'
    await loadAudits()
  }
  catch (e: any) {
    policyError.value = getApiErrorMessage(e, '保存安全设置失败')
  }
  finally {
    policySaving.value = false
  }
}

async function revokeSessions(payload: { token?: string, role?: string, all?: boolean }) {
  const confirmText = payload.all
    ? '确定把面板全部会话踢下线？包括当前这个会话。'
    : '确定让该会话立即失效？'
  if (!window.confirm(confirmText))
    return
  sessionBusy.value = true
  policyError.value = ''
  policyNotice.value = ''
  try {
    const { data } = await api.post('/api/admin/sessions/revoke', payload)
    if (!data?.ok)
      throw new Error(getApiErrorMessage(data, '作废会话失败'))
    policyNotice.value = `已作废 ${data.data?.revoked ?? 0} 个会话`
    if (data.data?.selfRevoked) {
      userStore.logout()
      return
    }
    await loadSecurity()
    await loadAudits()
  }
  catch (e: any) {
    policyError.value = getApiErrorMessage(e, '作废会话失败')
  }
  finally {
    sessionBusy.value = false
  }
}

async function loadAudits() {
  if (!userStore.isAdmin)
    return
  auditLoading.value = true
  auditError.value = ''
  try {
    const { data } = await api.get('/api/admin/login-audits', {
      params: {
        limit: filters.value.limit,
        username: filters.value.username || undefined,
        ip: filters.value.ip || undefined,
        region: filters.value.region || undefined,
        action: filters.value.action || undefined,
        result: filters.value.result || undefined,
      },
    })
    if (!data?.ok)
      throw new Error(getApiErrorMessage(data, '加载登录日志失败'))
    audits.value = Array.isArray(data.data) ? data.data : []
  }
  catch (e: any) {
    auditError.value = getApiErrorMessage(e, '加载登录日志失败')
  }
  finally {
    auditLoading.value = false
  }
}

function resetFilters() {
  filters.value = { username: '', ip: '', region: '', action: '', result: '', limit: 100 }
  void loadAudits()
}

// 审计页开着时每 15 秒自动刷新，归属地解析是异步的，刷新后新 IP 就有省市信息
let refreshTimer: any = null
function toggleAutoRefresh(value: boolean) {
  autoRefresh.value = value
  if (refreshTimer) {
    clearInterval(refreshTimer)
    refreshTimer = null
  }
  if (value) {
    refreshTimer = setInterval(() => {
      if (!auditLoading.value)
        void loadAudits()
    }, 15000)
  }
}

onMounted(async () => {
  if (!userStore.isAdmin)
    return
  await Promise.all([loadSecurity(), loadAudits()])
  toggleAutoRefresh(true)
})

onBeforeUnmount(() => {
  if (refreshTimer) {
    clearInterval(refreshTimer)
    refreshTimer = null
  }
})
</script>

<template>
  <div class="page-stack space-y-4">
    <div v-if="!userStore.isAdmin" class="farm-card rounded-lg p-6 text-sm text-gray-500">
      仅超级管理员可访问该页面
    </div>

    <template v-else>
      <!-- 安全策略 -->
      <section class="farm-card rounded-lg p-4">
        <div class="mb-4 flex items-start gap-3">
          <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-900/25 dark:text-amber-400">
            <span class="i-carbon-security text-xl" />
          </div>
          <div class="min-w-0 flex-1">
            <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
              安全策略
            </h4>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              限制管理员登录来源、把会话绑定到登录 IP；密码泄漏时非白名单来源也进不来
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <BaseButton variant="secondary" size="sm" :loading="policyLoading" @click="loadSecurity">
              刷新
            </BaseButton>
            <BaseButton variant="primary" size="sm" :loading="policySaving" @click="savePolicy">
              保存
            </BaseButton>
          </div>
        </div>

        <div class="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <span class="text-gray-500 dark:text-gray-400">当前 IP</span>
          <span class="rounded bg-gray-100 px-2 py-0.5 font-mono dark:bg-gray-800">{{ currentIp || '—' }}</span>
          <span v-if="!currentIpAllowed" class="text-amber-600 dark:text-amber-400">
            不在白名单内，保存后需换网络才能登录管理员
          </span>
          <span class="text-gray-400">·</span>
          <span class="text-gray-500 dark:text-gray-400">管理员在线会话 {{ allowedCount }} 个</span>
        </div>

        <div v-if="policyError" class="mb-2 text-xs text-red-600 dark:text-red-400">
          {{ policyError }}
        </div>
        <div v-if="policyNotice" class="mb-2 text-xs text-emerald-600 dark:text-emerald-400">
          {{ policyNotice }}
        </div>

        <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <BaseTextarea
            v-model="form.allowlistText"
            label="管理员登录 IP 白名单"
            :rows="5"
            placeholder="每行一条，支持 1.2.3.4 / 223.157.0.0/16 / 223.157.*.*；留空表示不限制"
          />
          <div class="flex flex-col gap-3">
            <div class="border border-gray-200 rounded-lg bg-gray-50/70 p-3 dark:border-gray-700 dark:bg-gray-800/40">
              <BaseSwitch v-model="form.adminIpBinding" label="管理员会话绑定登录 IP（换 IP 即失效）" />
            </div>
            <div class="border border-gray-200 rounded-lg bg-gray-50/70 p-3 dark:border-gray-700 dark:bg-gray-800/40">
              <BaseSwitch v-model="form.flagNewAdminIp" label="新 IP 首次登录写入告警日志" />
            </div>
            <details class="text-xs text-gray-500 dark:text-gray-400">
              <summary class="cursor-pointer select-none">
                反向代理信任列表（只有这里列出的地址才能通过 X-Forwarded-For 传真实 IP）
              </summary>
              <div class="mt-2">
                <BaseTextarea v-model="form.trustedProxiesText" :rows="2" placeholder="127.0.0.1&#10;::1" />
              </div>
            </details>
          </div>
        </div>
      </section>

      <!-- 在线会话 -->
      <section class="farm-card rounded-lg p-4">
        <div class="mb-3 flex items-center justify-between">
          <div>
            <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
              在线会话
              <span class="ml-1 text-xs text-gray-400 font-normal">{{ sessions.length }} 个</span>
            </h4>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              发现陌生 IP 的会话时，直接踢下线；作废后对方需要重新登录
            </p>
          </div>
          <BaseButton
            variant="secondary"
            size="sm"
            :disabled="!sessions.length || sessionBusy"
            :loading="sessionBusy"
            @click="revokeSessions({ all: true })"
          >
            全部下线
          </BaseButton>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full min-w-[620px] text-left text-xs">
            <thead class="text-gray-500 dark:text-gray-400">
              <tr>
                <th class="py-1.5 pr-3 font-medium">用户</th>
                <th class="py-1.5 pr-3 font-medium">角色</th>
                <th class="py-1.5 pr-3 font-medium">IP</th>
                <th class="py-1.5 pr-3 font-medium">登录时间</th>
                <th class="py-1.5 pr-3 font-medium">到期时间</th>
                <th class="py-1.5 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in sessions"
                :key="row.token"
                class="border-t border-gray-100 dark:border-gray-700/60"
              >
                <td class="py-1.5 pr-3">
                  {{ row.username }}
                  <span v-if="row.current" class="ml-1 rounded bg-emerald-100 px-1 text-[10px] text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">当前</span>
                </td>
                <td class="py-1.5 pr-3">{{ row.role === 'admin' ? '管理员' : '用户' }}</td>
                <td class="py-1.5 pr-3">
                  <div class="font-mono">
                    {{ row.ip || '—' }}
                  </div>
                  <div v-if="row.geoText" class="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                    {{ row.geoText }}
                  </div>
                </td>
                <td class="whitespace-nowrap py-1.5 pr-3">{{ formatTime(row.createdAt) }}</td>
                <td class="whitespace-nowrap py-1.5 pr-3">{{ formatTime(row.expiresAt) }}</td>
                <td class="py-1.5">
                  <button
                    type="button"
                    class="text-red-600 hover:underline dark:text-red-400"
                    @click="revokeSessions({ token: row.token })"
                  >
                    下线
                  </button>
                </td>
              </tr>
              <tr v-if="!policyLoading && !sessions.length">
                <td colspan="6" class="py-4 text-center text-gray-400">暂无在线会话</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 登录日志 -->
      <section class="farm-card rounded-lg p-4">
        <div class="mb-4 flex items-start gap-3">
          <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-900/25 dark:text-emerald-400">
            <span class="i-carbon-login text-xl" />
          </div>
          <div class="min-w-0 flex-1">
            <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
              登录日志
            </h4>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              登录、退出、重启服务、会话操作与策略变更全部留痕：时间 / 用户 / IP / 归属地 / 设备
            </p>
          </div>
        </div>

        <div class="mb-3 grid grid-cols-1 gap-2 md:grid-cols-3 xl:grid-cols-7">
          <BaseInput v-model="filters.username" placeholder="用户名" />
          <BaseInput v-model="filters.ip" placeholder="IP 包含" />
          <BaseInput v-model="filters.region" placeholder="归属地（省/市/运营商）" />
          <BaseSelect v-model="filters.action" :options="actionOptions" placeholder="动作" />
          <BaseSelect v-model="filters.result" :options="resultOptions" placeholder="结果" />
          <BaseInput v-model.number="filters.limit" type="number" placeholder="条数" />
          <div class="flex items-center gap-2">
            <BaseButton variant="primary" size="sm" :loading="auditLoading" @click="loadAudits">
              查询
            </BaseButton>
            <BaseButton variant="secondary" size="sm" @click="resetFilters">
              重置
            </BaseButton>
          </div>
        </div>

        <div class="mb-2 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>归属地按 IP 离线缓存解析，新 IP 首次出现约 1-2 秒后补全</span>
          <label class="inline-flex cursor-pointer items-center gap-1.5">
            <input v-model="autoRefresh" type="checkbox" @change="toggleAutoRefresh(autoRefresh)">
            自动刷新 15s
          </label>
        </div>

        <div v-if="auditError" class="text-xs text-red-600 dark:text-red-400">
          {{ auditError }}
        </div>
        <div v-else class="overflow-x-auto">
          <table class="w-full min-w-[780px] text-left text-xs">
            <thead class="text-gray-500 dark:text-gray-400">
              <tr>
                <th class="py-1.5 pr-3 font-medium">时间</th>
                <th class="py-1.5 pr-3 font-medium">用户</th>
                <th class="py-1.5 pr-3 font-medium">动作</th>
                <th class="py-1.5 pr-3 font-medium">结果</th>
                <th class="py-1.5 pr-3 font-medium">IP</th>
                <th class="py-1.5 pr-3 font-medium">归属地</th>
                <th class="py-1.5 font-medium">设备</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, idx) in audits"
                :key="`${row.ts}-${idx}`"
                class="border-t border-gray-100 dark:border-gray-700/60"
              >
                <td class="whitespace-nowrap py-1.5 pr-3 text-gray-600 dark:text-gray-300">
                  {{ formatTime(new Date(row.ts).getTime()) }}
                </td>
                <td class="py-1.5 pr-3">
                  {{ row.username }}
                  <span class="ml-1 text-[10px] text-gray-400">{{ row.role === 'admin' ? '管理员' : '用户' }}</span>
                </td>
                <td class="py-1.5 pr-3">{{ formatAuditAction(row.action) }}</td>
                <td
                  class="py-1.5 pr-3"
                  :class="row.result === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'"
                >
                  {{ row.result === 'success' ? '成功' : '失败' }}
                  <span v-if="row.reason" class="ml-1 text-[10px] text-gray-400">{{ row.reason }}</span>
                </td>
                <td class="whitespace-nowrap py-1.5 pr-3 font-mono">{{ row.ip }}</td>
                <td class="py-1.5 pr-3 text-gray-600 dark:text-gray-300">
                  <template v-if="row.geoText">
                    {{ row.geoText }}
                  </template>
                  <span v-else class="text-gray-400">解析中…</span>
                </td>
                <td class="max-w-[240px] truncate py-1.5 text-gray-500 dark:text-gray-400" :title="row.userAgent">
                  {{ row.device || row.userAgent || '—' }}
                </td>
              </tr>
              <tr v-if="!auditLoading && !audits.length">
                <td colspan="7" class="py-4 text-center text-gray-400">暂无记录</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
