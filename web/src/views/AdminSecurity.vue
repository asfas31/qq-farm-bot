<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import api from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()

type TabKey = 'ips' | 'logs' | 'free'
const tab = ref<TabKey>('ips')

const overview = ref<any>({ security: {}, freeClaim: {} })

// ---------------- 账号掉线登录二维码（watchdog 自动弹码后在这里直接展示，手机 QQ 摄像头对着电脑屏幕扫） ----------------
// QQ 的登录二维码要求实时摄像头扫描（相册识别常常不被认可），所以在面板里直接画出来给手机扫。
const reloginQr = ref<any>({ available: false })
const reloginQrLeft = ref(0)
let qrPollTimer: any = null
let qrCountTimer: any = null

function refreshQrLeft() {
  reloginQrLeft.value = reloginQr.value?.available
    ? Math.max(0, Math.ceil((Number(reloginQr.value.expiresAt) - Date.now()) / 1000))
    : 0
  if (reloginQr.value?.available && reloginQrLeft.value <= 0)
    reloginQr.value = { available: false }
}

async function loadReloginQr() {
  try {
    const { data } = await api.get('/api/admin/relogin-qr/current', { skipErrorToast: true } as any)
    if (data?.ok) {
      reloginQr.value = data.data || { available: false }
      refreshQrLeft()
    }
  }
  catch {}
}
function startReloginQrPolling() {
  void loadReloginQr()
  qrPollTimer = setInterval(() => { void loadReloginQr() }, 3000)
  qrCountTimer = setInterval(refreshQrLeft, 1000)
}
function stopReloginQrPolling() {
  if (qrPollTimer) { clearInterval(qrPollTimer); qrPollTimer = null }
  if (qrCountTimer) { clearInterval(qrCountTimer); qrCountTimer = null }
}

function fmt(ts: number) {
  if (!ts)
    return '—'
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

async function loadOverview() {
  try {
    const { data } = await api.get('/api/admin/security/overview')
    if (data?.ok && data.data)
      overview.value = data.data
  }
  catch {}
}

// ---------------- IP 管理 ----------------
const ips = ref<any[]>([])
const ipStats = ref<any>({ total: 0, blocked: 0, todayNew: 0 })
const ipKeyword = ref('')
const ipStatus = ref<'' | 'blocked' | 'normal'>('')
const ipLoading = ref(false)
const manualIp = ref('')
const manualNote = ref('')

async function loadIps() {
  ipLoading.value = true
  try {
    const params: any = {}
    if (ipKeyword.value.trim()) params.keyword = ipKeyword.value.trim()
    if (ipStatus.value) params.status = ipStatus.value
    const { data } = await api.get('/api/admin/security/ips', { params })
    if (data?.ok && data.data) {
      ips.value = data.data.ips || []
      ipStats.value = data.data.stats || ipStats.value
    }
  }
  finally { ipLoading.value = false }
}

async function blockIp(ip: string, note?: string) {
  try {
    const { data } = await api.post('/api/admin/security/ips/block', { ip, note })
    if (!data?.ok)
      throw new Error(data?.error || '封禁失败')
    toast.success(`已封禁 ${ip}`)
    await Promise.all([loadIps(), loadOverview()])
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '封禁失败') }
}

async function submitManualBlock() {
  const ip = manualIp.value.trim()
  if (!ip) { toast.warning('请输入要封禁的 IP'); return }
  await blockIp(ip, manualNote.value.trim())
  manualIp.value = ''
  manualNote.value = ''
}

async function unblockIp(ip: string) {
  try {
    const { data } = await api.post('/api/admin/security/ips/unblock', { ip })
    if (!data?.ok)
      throw new Error(data?.error || '解封失败')
    toast.success(`已解封 ${ip}`)
    await Promise.all([loadIps(), loadOverview()])
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '解封失败') }
}

async function editNote(row: any) {
  const note = window.prompt(`为 ${row.ip} 设置备注`, row.note || '')
  if (note === null)
    return
  try {
    const { data } = await api.post('/api/admin/security/ips/note', { ip: row.ip, note })
    if (!data?.ok)
      throw new Error(data?.error || '保存失败')
    toast.success('备注已保存')
    await loadIps()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '保存失败') }
}

async function deleteIp(row: any) {
  if (!window.confirm(`确定删除 ${row.ip} 的记录？若该 IP 处于封禁状态将同时解除封禁。`))
    return
  try {
    const { data } = await api.post('/api/admin/security/ips/delete', { ip: row.ip })
    if (!data?.ok)
      throw new Error(data?.error || '删除失败')
    toast.success('已删除')
    await Promise.all([loadIps(), loadOverview()])
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '删除失败') }
}

// ---------------- 安全日志 ----------------
const logs = ref<any[]>([])
const logTotal = ref(0)
const logLoading = ref(false)
const logFilter = reactive({ level: '', type: '', keyword: '' })

const LOG_LEVEL: Record<string, { label: string, cls: string }> = {
  info: { label: '信息', cls: 'bg-sky-50 text-sky-700' },
  warn: { label: '警告', cls: 'bg-amber-50 text-amber-700' },
  danger: { label: '危险', cls: 'bg-red-50 text-red-600' },
}
const LOG_TYPES: Record<string, string> = {
  login_success: '登录成功',
  login_failed: '登录失败',
  logout: '退出登录',
  register: '卡密注册',
  register_failed: '注册失败',
  password_change: '修改密码',
  password_change_failed: '修改密码失败',
  cardkey_redeem: '卡密续期',
  cardkey_redeem_failed: '续期失败',
  cardkey_generate: '生成卡密',
  cardkey_status: '卡密启停',
  cardkey_delete: '删除卡密',
  user_extend: '用户续期',
  user_extend_failed: '用户续期失败',
  user_enabled: '用户启禁用',
  user_reset_password: '重置密码',
  user_delete: '删除用户',
  free_claim: '免费领取成功',
  free_claim_failed: '免费领取失败',
  free_claim_config: '活动配置',
  free_claim_reset: '活动重置',
  ip_block: '封禁 IP',
  ip_unblock: '解封 IP',
  ip_note: 'IP 备注',
  ip_delete: '删除 IP',
  ip_blocked: '封禁 IP 访问',
  security_logs_clear: '清空日志',
  notify_config: '机器人通知配置',
  notify_test: '机器人测试消息',
  notify_digest: '每日播报发送',
}

async function loadLogs() {
  logLoading.value = true
  try {
    const params: any = { limit: 200 }
    if (logFilter.level) params.level = logFilter.level
    if (logFilter.type) params.type = logFilter.type
    if (logFilter.keyword.trim()) params.keyword = logFilter.keyword.trim()
    const { data } = await api.get('/api/admin/security/logs', { params })
    if (data?.ok && data.data) {
      logs.value = data.data.logs || []
      logTotal.value = data.data.total || 0
    }
  }
  finally { logLoading.value = false }
}

async function clearLogs() {
  if (!window.confirm('确定清空全部安全日志？清空后只保留本次操作记录。'))
    return
  try {
    const { data } = await api.post('/api/admin/security/logs/clear', {})
    if (!data?.ok)
      throw new Error(data?.error || '清空失败')
    toast.success(`已清空 ${data.data?.cleared ?? 0} 条日志`)
    await Promise.all([loadLogs(), loadOverview()])
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '清空失败') }
}

// ---------------- 免费领取活动 ----------------
const freeRecords = ref<any[]>([])
const freePool = ref<any[]>([])
const freeStats = ref<any>({ claimed: 0, remaining: 0, todayClaimed: 0, status: 'disabled', poolCount: 0 })
const freeLoading = ref(false)
const freeSaving = ref(false)
const freeForm = reactive({
  enabled: false,
  title: '免费领取体验卡密',
  desc: '',
  days: 1,
  totalQuota: 100,
  perIpLimit: 1,
  perUserLimit: 1,
  requireLogin: false,
  startAt: '',
  endAt: '',
})

function toLocalInput(ts: number) {
  if (!ts)
    return ''
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
function fromLocalInput(v: string) {
  if (!v)
    return 0
  const t = new Date(v).getTime()
  return Number.isFinite(t) ? t : 0
}

// 表单是否被用户改过（未保存）。切到页签时 GET 还没回来用户就开始勾选/修改的情况下，
// 迟到的响应不能把用户刚改的内容（含「开启活动」开关）冲回服务端旧值，否则看起来就是「开关自己关了」。
const freeDirty = ref(false)
let applyingFree = false
watch(freeForm, () => {
  if (!applyingFree)
    freeDirty.value = true
}, { deep: true, flush: 'sync' })

function applyFreeOverview(d: any, opts: { keepForm?: boolean } = {}) {
  if (!d)
    return
  freeStats.value = d.stats || freeStats.value
  freeRecords.value = d.records || []
  freePool.value = Array.isArray(d.pool) ? d.pool : []
  const c = d.config
  if (c && !opts.keepForm) {
    applyingFree = true
    try {
      freeForm.enabled = c.enabled === true
      freeForm.title = c.title || ''
      freeForm.desc = c.desc || ''
      freeForm.days = Number(c.days) || 1
      freeForm.totalQuota = Number(c.totalQuota) || 100
      freeForm.perIpLimit = Number(c.perIpLimit) || 1
      freeForm.perUserLimit = Number(c.perUserLimit) || 1
      freeForm.requireLogin = c.requireLogin === true
      freeForm.startAt = toLocalInput(Number(c.startAt) || 0)
      freeForm.endAt = toLocalInput(Number(c.endAt) || 0)
    }
    finally { applyingFree = false }
    freeDirty.value = false
  }
}

async function loadFree() {
  freeLoading.value = true
  try {
    const { data } = await api.get('/api/admin/free-claim')
    // 请求期间用户已改过表单：只刷新统计/记录，保留用户正在编辑的配置
    if (data?.ok)
      applyFreeOverview(data.data, { keepForm: freeDirty.value })
  }
  finally { freeLoading.value = false }
}

async function saveFree() {
  freeSaving.value = true
  try {
    const { data } = await api.post('/api/admin/free-claim/config', {
      enabled: freeForm.enabled,
      title: freeForm.title,
      desc: freeForm.desc,
      days: Number(freeForm.days),
      totalQuota: Number(freeForm.totalQuota),
      perIpLimit: Number(freeForm.perIpLimit),
      perUserLimit: Number(freeForm.perUserLimit),
      requireLogin: freeForm.requireLogin,
      startAt: fromLocalInput(freeForm.startAt),
      endAt: fromLocalInput(freeForm.endAt),
    })
    if (!data?.ok)
      throw new Error(data?.error || '保存失败')
    applyFreeOverview(data.data)
    toast.success('活动配置已保存')
    await loadOverview()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '保存失败') }
  finally { freeSaving.value = false }
}

async function resetFree() {
  if (!window.confirm('确定重置活动？将清空全部领取记录（已发出的卡密仍然有效），总配额重新计算。'))
    return
  try {
    const { data } = await api.post('/api/admin/free-claim/reset', {})
    if (!data?.ok)
      throw new Error(data?.error || '重置失败')
    applyFreeOverview(data.data)
    toast.success('活动已重置')
    await loadOverview()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '重置失败') }
}

// 领取池操作（只刷新统计/记录/池，不动正在编辑的配置表单）
function applyPoolResult(d: any) {
  applyFreeOverview(d, { keepForm: freeDirty.value })
}

async function removeFromPool(item: any) {
  try {
    const { data } = await api.post('/api/admin/free-claim/pool/remove', { keyId: item.keyId })
    if (!data?.ok)
      throw new Error(data?.error || '移出失败')
    applyPoolResult(data.data)
    toast.success('已移出领取池')
    await loadOverview()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '移出领取池失败') }
}

async function recycleRecord(r: any) {
  const tip = `把这条领取记录对应的卡密放回领取池？\n\n卡密：${r.code}\n领取人：${r.username || '游客'}（${r.ip || '—'}）\n\n该次领取会被撤销（释放配额和限领次数），卡密回到领取池等待下一位领取者；如果卡密已被注册/续期使用则不能放回。`
  if (!window.confirm(tip))
    return
  try {
    const { data } = await api.post('/api/admin/free-claim/pool/recycle', { recordId: r.id })
    if (!data?.ok)
      throw new Error(data?.error || '操作失败')
    applyPoolResult(data.data)
    toast.success('已重新加入领取池')
    await loadOverview()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '重新加入领取池失败') }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('已复制卡密')
  }
  catch { toast.error('复制失败，请手动复制') }
}

function switchTab(next: TabKey) {
  tab.value = next
  if (next === 'ips') { void loadIps(); void loadOverview() }
  else if (next === 'logs') { void loadLogs(); void loadOverview() }
  else { freeDirty.value = false; void loadFree(); void loadOverview() }
}

const FREE_STATUS: Record<string, string> = {
  disabled: '未开启',
  not_started: '未开始',
  active: '进行中',
  ended: '已结束',
  sold_out: '已领完',
}

onMounted(() => { void loadOverview(); void loadIps(); startReloginQrPolling() })
onBeforeUnmount(() => { stopReloginQrPolling() })
</script>

<template>
  <div class="space-y-4 pt-1">
    <!-- 账号掉线登录二维码：只有掉线守护刚生成了有效二维码时才显示 -->
    <div v-if="reloginQr.available" class="ui-card rounded-lg border-2 border-amber-300 p-4 dark:border-amber-600">
      <div class="flex flex-wrap items-start gap-4">
        <img
          :src="`${reloginQr.url}?v=${reloginQr.token}`"
          alt="账号登录二维码"
          class="mx-auto h-56 w-56 rounded-lg border border-gray-200 bg-white object-contain p-1 dark:border-gray-600 sm:mx-0"
        >
        <div class="min-w-0 flex-1">
          <div class="text-base font-semibold">账号掉线了，请扫码恢复登录</div>
          <ul class="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
            <li>用<b>手机 QQ「扫一扫」的摄像头直接对着这块电脑屏幕</b>扫上面的二维码，然后在手机 QQ 里点确认登录（从相册选图识别这种登录码经常不被 QQ 认可，所以请用摄像头对着屏幕扫）。</li>
            <li>扫完会自动写回新 Code 并重启账号，账号恢复上线后本卡片会自动消失。</li>
            <li>二维码约 2 分钟有效：过期后掉线守护会自动生成新码，本卡片也会自动刷新，无需操作。</li>
          </ul>
          <p class="mt-2 text-sm font-medium text-amber-600">剩余有效时间：{{ reloginQrLeft }} 秒</p>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex max-w-full shrink-0 overflow-x-auto rounded-lg bg-[var(--bg-subtle,#f3f4f6)] p-1">
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium"
          :class="tab === 'ips' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
          @click="switchTab('ips')"
        >
          IP 管理
        </button>
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium"
          :class="tab === 'logs' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
          @click="switchTab('logs')"
        >
          安全日志
        </button>
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium"
          :class="tab === 'free' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
          @click="switchTab('free')"
        >
          免费领取活动
        </button>
      </div>
      <div class="flex gap-2">
        <BaseButton v-if="tab === 'ips'" variant="secondary" size="sm" :loading="ipLoading" @click="loadIps(); loadOverview()">刷新</BaseButton>
        <BaseButton v-else-if="tab === 'logs'" variant="secondary" size="sm" :loading="logLoading" @click="loadLogs()">刷新</BaseButton>
        <BaseButton v-else variant="secondary" size="sm" :loading="freeLoading" @click="loadFree()">刷新</BaseButton>
      </div>
    </div>

    <!-- IP 管理 -->
    <template v-if="tab === 'ips'">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">记录 IP 总数</div>
          <div class="text-xl font-semibold">{{ overview.security.ipsTotal ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">已封禁</div>
          <div class="text-xl font-semibold text-red-600">{{ overview.security.ipsBlocked ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">今日登录成功</div>
          <div class="text-xl font-semibold text-emerald-600">{{ overview.security.loginSuccessToday ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">24h 登录失败</div>
          <div class="text-xl font-semibold text-amber-600">{{ overview.security.loginFailed24h ?? 0 }}</div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-4">
        <h3 class="mb-3 text-sm font-semibold">查询 / 手动封禁</h3>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            搜索（IP / 备注 / 用户名）
            <input v-model="ipKeyword" type="text" placeholder="输入后点查询" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600" @keyup.enter="loadIps">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            状态
            <select v-model="ipStatus" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600" @change="loadIps">
              <option value="">全部</option>
              <option value="blocked">已封禁</option>
              <option value="normal">正常</option>
            </select>
          </label>
          <div class="flex items-end">
            <BaseButton variant="secondary" size="sm" :loading="ipLoading" @click="loadIps">查询</BaseButton>
          </div>
        </div>
        <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-4">
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            手动封禁 IP
            <input v-model="manualIp" type="text" placeholder="如 1.2.3.4" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            封禁备注（可选）
            <input v-model="manualNote" type="text" placeholder="如：恶意刷登录" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <div class="flex items-end">
            <BaseButton variant="primary" size="sm" @click="submitManualBlock">封禁该 IP</BaseButton>
          </div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-0">
        <p class="px-3 pt-2 text-[11px] text-gray-400 sm:hidden">← 左右滑动查看完整表格 →</p>
        <div class="overflow-x-auto">
        <table class="w-full min-w-[1000px] text-sm">
          <thead class="bg-gray-50 text-left text-xs text-gray-500 dark:bg-gray-800">
            <tr>
              <th class="px-3 py-2">IP</th>
              <th class="px-3 py-2">关联用户</th>
              <th class="px-3 py-2">登录 / 失败 / 领取</th>
              <th class="px-3 py-2">请求数</th>
              <th class="px-3 py-2">首次访问 / 最近活跃</th>
              <th class="px-3 py-2">状态</th>
              <th class="px-3 py-2">备注</th>
              <th class="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in ips" :key="r.ip" class="border-t border-gray-100 dark:border-gray-700">
              <td class="px-3 py-2 font-mono text-xs">{{ r.ip }}</td>
              <td class="px-3 py-2 text-xs">
                <span v-for="u in r.users" :key="u" class="mr-1 inline-block rounded bg-gray-100 px-1.5 py-0.5 dark:bg-gray-700">{{ u }}</span>
                <span v-if="!r.users.length" class="text-gray-400">—</span>
              </td>
              <td class="px-3 py-2 text-xs">{{ r.logins }} / <span :class="r.loginFails ? 'text-amber-600' : ''">{{ r.loginFails }}</span> / {{ r.claims }}</td>
              <td class="px-3 py-2 text-xs">{{ r.hits }}</td>
              <td class="px-3 py-2 text-xs text-gray-500">
                {{ fmt(r.firstSeen) }}<br>{{ fmt(r.lastSeen) }}
              </td>
              <td class="px-3 py-2">
                <span v-if="r.blocked" class="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-600" :title="`封禁于 ${fmt(r.blockedAt)}`">已封禁<template v-if="r.blockedHits"> · 拦截{{ r.blockedHits }}次</template></span>
                <span v-else class="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">正常</span>
              </td>
              <td class="px-3 py-2 text-xs text-gray-500">{{ r.note || '—' }}</td>
              <td class="px-3 py-2">
                <div class="flex flex-wrap gap-2 text-xs">
                  <button v-if="!r.blocked" type="button" class="text-red-600 hover:underline" @click="blockIp(r.ip, r.note)">封禁</button>
                  <button v-else type="button" class="text-emerald-600 hover:underline" @click="unblockIp(r.ip)">解封</button>
                  <button type="button" class="text-blue-600 hover:underline" @click="editNote(r)">备注</button>
                  <button type="button" class="text-gray-500 hover:underline" @click="deleteIp(r)">删除</button>
                </div>
              </td>
            </tr>
            <tr v-if="!ips.length">
              <td colspan="8" class="px-3 py-8 text-center text-gray-400">暂无 IP 记录（用户登录、注册、访问面板后会自动记录）</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>
    </template>

    <!-- 安全日志 -->
    <template v-else-if="tab === 'logs'">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">日志总数</div>
          <div class="text-xl font-semibold">{{ overview.security.logsTotal ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">今日日志</div>
          <div class="text-xl font-semibold">{{ overview.security.logsToday ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">24h 危险事件</div>
          <div class="text-xl font-semibold text-red-600">{{ overview.security.danger24h ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">24h 登录失败</div>
          <div class="text-xl font-semibold text-amber-600">{{ overview.security.loginFailed24h ?? 0 }}</div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-4">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-5">
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            级别
            <select v-model="logFilter.level" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600" @change="loadLogs">
              <option value="">全部</option>
              <option value="info">信息</option>
              <option value="warn">警告</option>
              <option value="danger">危险</option>
            </select>
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            类型
            <select v-model="logFilter.type" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600" @change="loadLogs">
              <option value="">全部</option>
              <option v-for="(label, key) in LOG_TYPES" :key="key" :value="key">{{ label }}</option>
            </select>
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            关键词（详情 / 用户名 / IP）
            <input v-model="logFilter.keyword" type="text" placeholder="输入后回车查询" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600" @keyup.enter="loadLogs">
          </label>
          <div class="flex items-end gap-2">
            <BaseButton variant="secondary" size="sm" :loading="logLoading" @click="loadLogs">查询</BaseButton>
            <BaseButton variant="secondary" size="sm" @click="clearLogs">清空日志</BaseButton>
          </div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-0">
        <p class="px-3 pt-2 text-[11px] text-gray-400 sm:hidden">← 左右滑动查看完整表格 →</p>
        <div class="overflow-x-auto">
        <table class="w-full min-w-[980px] text-sm">
          <thead class="bg-gray-50 text-left text-xs text-gray-500 dark:bg-gray-800">
            <tr>
              <th class="px-3 py-2">时间</th>
              <th class="px-3 py-2">级别</th>
              <th class="px-3 py-2">类型</th>
              <th class="px-3 py-2">用户</th>
              <th class="px-3 py-2">IP</th>
              <th class="px-3 py-2">详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in logs" :key="l.id" class="border-t border-gray-100 dark:border-gray-700">
              <td class="px-3 py-2 text-xs whitespace-nowrap text-gray-500">{{ fmt(l.at) }}</td>
              <td class="px-3 py-2">
                <span class="rounded px-1.5 py-0.5 text-xs" :class="(LOG_LEVEL[l.level] || LOG_LEVEL.info).cls">{{ (LOG_LEVEL[l.level] || LOG_LEVEL.info).label }}</span>
              </td>
              <td class="px-3 py-2 text-xs">{{ LOG_TYPES[l.type] || l.type }}</td>
              <td class="px-3 py-2 text-xs">
                {{ l.username || '—' }}<span v-if="l.role" class="text-gray-400">（{{ l.role === 'admin' ? '管理员' : '用户' }}）</span>
              </td>
              <td class="px-3 py-2 font-mono text-xs">{{ l.ip || '—' }}</td>
              <td class="px-3 py-2 text-xs break-all">{{ l.detail || '—' }}</td>
            </tr>
            <tr v-if="!logs.length">
              <td colspan="6" class="px-3 py-8 text-center text-gray-400">{{ logLoading ? '加载中…' : '暂无安全日志' }}</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>
      <p class="text-xs text-gray-400">共 {{ logTotal }} 条，当前显示最新 {{ logs.length }} 条</p>
    </template>

    <!-- 免费领取活动 -->
    <template v-else>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">活动状态</div>
          <div class="text-xl font-semibold" :class="freeStats.status === 'active' ? 'text-emerald-600' : 'text-gray-500'">{{ FREE_STATUS[freeStats.status] || freeStats.status }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">已领取</div>
          <div class="text-xl font-semibold">{{ freeStats.claimed ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">剩余配额</div>
          <div class="text-xl font-semibold text-emerald-600">{{ freeStats.remaining ?? 0 }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">今日领取</div>
          <div class="text-xl font-semibold">{{ freeStats.todayClaimed ?? 0 }}</div>
        </div>
        <div class="ui-card col-span-2 rounded-lg p-3 lg:col-span-1">
          <div class="text-xs text-gray-500">领取池（待领取）</div>
          <div class="text-xl font-semibold text-sky-600">{{ freeStats.poolCount ?? freePool.length }}</div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-4">
        <h3 class="mb-1 text-sm font-semibold">活动配置</h3>
        <p class="mb-3 text-xs text-gray-500">开启后，登录页会出现「免费领取」入口：访客 / 用户领取后立即得到一张真实可用的卡密（可用于卡密注册或续期）。卡密与「卡密管理」共用同一份库存：优先发领取池里的，池空则从卡密管理里未使用且可用的卡密按生成先后发放。默认按 IP 限领，防止刷取。</p>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label class="flex items-center gap-2 text-sm sm:col-span-1">
            <input v-model="freeForm.enabled" type="checkbox">
            <span>开启活动</span>
          </label>
          <label class="flex items-center gap-2 text-sm sm:col-span-1">
            <input v-model="freeForm.requireLogin" type="checkbox">
            <span>仅登录用户可领取</span>
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            活动标题
            <input v-model="freeForm.title" type="text" maxlength="40" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-4">
            活动说明
            <input v-model="freeForm.desc" type="text" maxlength="200" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            每张卡密天数（1~365）
            <input v-model.number="freeForm.days" type="number" min="1" max="365" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            活动总配额（张）
            <input v-model.number="freeForm.totalQuota" type="number" min="1" max="100000" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            每 IP 限领（张）
            <input v-model.number="freeForm.perIpLimit" type="number" min="1" max="100" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            每用户限领（张）
            <input v-model.number="freeForm.perUserLimit" type="number" min="1" max="100" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            开始时间（留空 = 立即开始）
            <input v-model="freeForm.startAt" type="datetime-local" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            结束时间（留空 = 不自动结束）
            <input v-model="freeForm.endAt" type="datetime-local" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          <BaseButton variant="primary" size="sm" :loading="freeSaving" class="w-full sm:w-auto" @click="saveFree">保存配置</BaseButton>
          <BaseButton variant="secondary" size="sm" class="w-full sm:w-auto" @click="resetFree">重置活动（清空领取记录）</BaseButton>
          <span v-if="freeDirty" class="self-center text-xs text-amber-600">有未保存的修改，请点「保存配置」</span>
        </div>
      </div>

      <!-- 领取池：优先发放这里面的卡密；池里没有时直接从「卡密管理」未使用的可用卡密按生成顺序发放（共用同一份卡密） -->
      <div class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <h3 class="text-sm font-semibold">领取池（优先发放，与卡密管理共用同一份卡密）</h3>
        <p class="mt-1 mb-3 text-xs text-gray-500">
          卡密和「卡密管理」共用同一份：领取者会优先领到领取池里的卡密（按加入顺序，已停用/过期/用完的会自动跳过）；池里没有时，会直接从「卡密管理」里未使用且可用的卡密按生成先后发放，不再另外生成新卡密——卡密管理里的卡密就是本活动的库存，活动发出去的卡密也会出现在卡密管理列表里。
          可在「卡密管理」把某张未使用卡密点「加入领取池」让它优先被领到；也可以点下方领取记录里的「重新加入领取池」，把已领取但还没被用掉的卡密放回池里。
        </p>
        <div v-if="freePool.length" class="flex flex-col gap-1 text-xs">
          <div v-for="p in freePool" :key="p.keyId" class="flex flex-wrap items-center gap-2 rounded border border-gray-200 px-2 py-1.5 dark:border-gray-700">
            <button type="button" class="font-mono hover:text-blue-600" title="点击复制" @click="copyText(p.code)">{{ p.code }}</button>
            <span class="text-gray-500">{{ p.days }} 天</span>
            <span class="rounded px-1.5 py-0.5" :class="p.usable ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'">{{ p.usable ? '可领取' : '已失效（领取时自动跳过）' }}</span>
            <span class="text-gray-400">加入于 {{ fmt(p.addedAt) }}</span>
            <button type="button" class="ml-auto text-red-600 hover:underline" @click="removeFromPool(p)">移出领取池</button>
          </div>
        </div>
        <p v-else class="text-xs text-gray-400">领取池为空（领取时会自动从「卡密管理」里未使用的可用卡密按生成先后发放）</p>
      </div>

      <div class="ui-card rounded-lg p-0">
        <p class="px-3 pt-2 text-[11px] text-gray-400 sm:hidden">← 左右滑动查看完整表格 →</p>
        <div class="overflow-x-auto">
        <table class="w-full min-w-[920px] text-sm">
          <thead class="bg-gray-50 text-left text-xs text-gray-500 dark:bg-gray-800">
            <tr>
              <th class="px-3 py-2">领取时间</th>
              <th class="px-3 py-2">领取人</th>
              <th class="px-3 py-2">IP</th>
              <th class="px-3 py-2">天数</th>
              <th class="px-3 py-2">卡密（点击复制）</th>
              <th class="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in freeRecords" :key="r.id" class="border-t border-gray-100 dark:border-gray-700">
              <td class="px-3 py-2 text-xs whitespace-nowrap text-gray-500">{{ fmt(r.at) }}</td>
              <td class="px-3 py-2 text-xs">{{ r.username || '游客' }}<span v-if="r.role === 'admin'" class="text-gray-400">（管理员）</span></td>
              <td class="px-3 py-2 font-mono text-xs">{{ r.ip || '—' }}</td>
              <td class="px-3 py-2 text-xs">{{ r.days }} 天</td>
              <td class="px-3 py-2 font-mono text-xs">
                <button type="button" class="text-left hover:text-blue-600" title="点击复制" @click="copyText(r.code)">{{ r.code }}</button>
              </td>
              <td class="px-3 py-2 text-xs">
                <button type="button" class="whitespace-nowrap text-sky-600 hover:underline" title="撤销这次领取，并把这张卡密放回领取池（卡密需未使用）" @click="recycleRecord(r)">重新加入领取池</button>
              </td>
            </tr>
            <tr v-if="!freeRecords.length">
              <td colspan="6" class="px-3 py-8 text-center text-gray-400">暂无领取记录</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>
    </template>
  </div>
</template>
