<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import api from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useToastStore } from '@/stores/toast'
import { useUserStore } from '@/stores/user'

const toast = useToastStore()
const userStore = useUserStore()
const isAdmin = computed(() => userStore.isAdmin)
// 普通用户可选的自己账号相关事件（上级通知里没有「新用户/免费领取/安全告警/每日播报」这些管理类事件）
const USER_EVENT_KEYS = ['online', 'codeInvalid', 'ledger', 'expire']

const loading = ref(false)
const saving = ref(false)
const testing = ref(false)
const digesting = ref(false)
const channel = ref<any>({ configured: false })
// 最近一次「测试消息 / 播报预览」的结果，常驻显示在按钮下方（toast 一闪而过，失败原因要能一直看到）
const notifyResult = ref<{ ok: boolean, title: string, message: string } | null>(null)

// 消息样式预览（同一条消息的 HTML 卡片 / Markdown 卡片源码）
const preview = ref<{ html: string, markdown: string, text: string } | null>(null)
const previewKind = ref<'digest' | 'event'>('digest')
const previewMode = ref<'html' | 'markdown'>('html')
const previewing = ref(false)
async function loadPreview(kind: 'digest' | 'event' = previewKind.value) {
  // 普通用户只能看事件样例（每日播报里的账号/用户统计是管理员数据）
  const safeKind: 'digest' | 'event' = isAdmin.value ? kind : 'event'
  previewing.value = true
  previewKind.value = safeKind
  try {
    const { data } = await api.get('/api/admin/notify/preview', { params: { kind: safeKind }, skipErrorToast: true } as any)
    if (data?.ok && data.data)
      preview.value = data.data
    else
      toast.error('预览加载失败')
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '预览加载失败') }
  finally { previewing.value = false }
}

const form = reactive({
  enabled: true,
  events: {
    online: true,
    codeInvalid: true,
    register: true,
    freeClaim: true,
    security: true,
    expire: true,
    ledger: true,
    digest: false,
  } as Record<string, boolean>,
  digestTime: '21:00',
  expireHours: 24,
})

const ALL_EVENT_OPTIONS = [
  { key: 'online', label: '账号上线通知', desc: '账号连接成功、或掉线后重连成功时提醒' },
  { key: 'codeInvalid', label: '登录失效提醒', desc: '登录 Code 过期（WS 400），需要更新 Code 或重新扫码时提醒' },
  { key: 'register', label: '新用户注册通知', desc: '有新用户用卡密注册成功时提醒' },
  { key: 'freeClaim', label: '免费领取卡密通知', desc: '有人在免费活动中领取卡密时提醒' },
  { key: 'security', label: '安全告警', desc: 'IP 被管理员封禁、被封禁 IP 尝试访问面板、同一 IP 10 分钟内登录失败 5 次以上时提醒' },
  { key: 'expire', label: '用户到期提醒', desc: '用户即将到期时提醒（提前小时数可调，同一用户不重复刷屏）' },
  { key: 'ledger', label: '流水推送', desc: '名下所有账号的金币/点券/钻石/金豆新收支，每 5 分钟最多合并成一张汇总卡片（同一原因只记次数与净额，不逐笔刷屏；登录校准、余额刷新等对账噪音不推）' },
  { key: 'digest', label: '每日定时播报', desc: '每天定时推送一份运行简报：账号在线状态、登录/安全、用户、卡密、免费领取' },
] as const

// 管理员看到全部事件；普通用户只看到自己账号相关的（上线 / 登录失效 / 流水 / 到期）
const eventOptions = computed(() => isAdmin.value
  ? ALL_EVENT_OPTIONS
  : ALL_EVENT_OPTIONS.filter(opt => USER_EVENT_KEYS.includes(opt.key)))

function apply(d: any) {
  const c = d?.config || {}
  form.enabled = c.enabled !== false
  for (const opt of ALL_EVENT_OPTIONS) {
    if (c.events && typeof c.events[opt.key] === 'boolean')
      form.events[opt.key] = c.events[opt.key]
  }
  form.digestTime = c.digestTime || '21:00'
  form.expireHours = Number(c.expireHours) || 24
  channel.value = d?.channel || { configured: false }
}

async function load() {
  loading.value = true
  try {
    const { data } = await api.get('/api/admin/notify/settings')
    if (data?.ok && data.data)
      apply(data.data)
  }
  catch {}
  finally { loading.value = false }
}

async function save() {
  saving.value = true
  try {
    const { data } = await api.post('/api/admin/notify/settings', {
      enabled: form.enabled,
      events: { ...form.events },
      digestTime: form.digestTime,
      expireHours: Number(form.expireHours),
    })
    if (!data?.ok)
      throw new Error(data?.error || '保存失败')
    apply(data.data)
    toast.success('通知设置已保存')
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '保存失败') }
  finally { saving.value = false }
}

async function sendTest() {
  testing.value = true
  try {
    const { data } = await api.post('/api/admin/notify/test', {}, { skipErrorToast: true } as any)
    if (data?.data?.sent) {
      notifyResult.value = { ok: true, title: '测试消息', message: data.data.message || '发送成功，请查看 QQ' }
      toast.success(data.data.message || '测试消息已发送')
    }
    else {
      notifyResult.value = { ok: false, title: '测试消息', message: data?.data?.message || '发送失败：未配置 QQ 官方机器人渠道' }
      toast.error(data?.data?.message || '发送失败：未配置 QQ 官方机器人渠道')
    }
  }
  catch (e: any) {
    const msg = e?.response?.data?.error || e?.message || '发送失败'
    notifyResult.value = { ok: false, title: '测试消息', message: msg }
    toast.error(msg)
  }
  finally { testing.value = false }
}

async function sendDigest() {
  digesting.value = true
  try {
    const { data } = await api.post('/api/admin/notify/digest', {}, { skipErrorToast: true } as any)
    if (data?.data?.sent) {
      notifyResult.value = { ok: true, title: '播报预览', message: data.data.message || '发送成功，请查看 QQ' }
      toast.success(data.data.message || '播报已发送')
    }
    else {
      notifyResult.value = { ok: false, title: '播报预览', message: data?.data?.message || '发送失败：未配置 QQ 官方机器人渠道' }
      toast.error(data?.data?.message || '发送失败：未配置 QQ 官方机器人渠道')
    }
  }
  catch (e: any) {
    const msg = e?.response?.data?.error || e?.message || '发送失败'
    notifyResult.value = { ok: false, title: '播报预览', message: msg }
    toast.error(msg)
  }
  finally { digesting.value = false }
}

onMounted(() => { void load() })
</script>

<template>
  <div class="ui-card rounded-xl p-4">
    <div class="mb-1 flex flex-wrap items-center gap-2">
      <h4 class="flex items-center gap-2 text-base font-bold">
        <div class="i-carbon-send-alt" />
        QQ 机器人消息通知
      </h4>
      <span v-if="channel.configured" class="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">已复用「离线提醒」里的 QQ 官方机器人渠道<template v-if="channel.appIdTail">（AppID 尾号 {{ channel.appIdTail }}）</template></span>
      <span v-else class="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">未配置 QQ 官方机器人渠道</span>
    </div>
    <p v-if="isAdmin" class="mb-3 text-xs text-gray-500">
      除了「下线提醒」，同一个 QQ 机器人还能推送这些事件（全部发到管理员的 QQ）。推送凭据沿用上方「离线提醒 → 推送渠道 → QQ 官方机器人」里保存的 AppID / AppSecret / 目标，不需要重复填写。
    </p>
    <p v-else class="mb-3 text-xs text-gray-500">
      把你名下账号的这些通知推送到你自己的 QQ：推送凭据沿用上方「离线提醒 → 推送渠道 → QQ 官方机器人」里你自己绑定的 AppID / AppSecret / 目标，不需要重复填写；只发给你自己，不影响管理员和其他用户。
    </p>

    <p v-if="!channel.configured" class="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
      <template v-if="isAdmin">
        还没有可用的 QQ 机器人渠道：请先在上面「离线提醒」的推送渠道里选择「QQ 官方机器人」，扫码获取 AppID / AppSecret 并保存启用，再回来开启事件通知。
      </template>
      <template v-else>
        你还没有可用的 QQ 机器人渠道：请先在上面「离线提醒」的推送渠道里选择「QQ 官方机器人」，用你自己的 QQ 扫码获取 AppID / AppSecret 并点「保存离线提醒设置」，再回来开启事件通知。
      </template>
    </p>

    <div class="mb-3 flex flex-wrap items-center gap-4 text-sm">
      <label class="flex items-center gap-2">
        <input v-model="form.enabled" type="checkbox" :disabled="loading">
        <span class="font-medium">开启事件通知总开关</span>
      </label>
    </div>

    <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label
        v-for="opt in eventOptions"
        :key="opt.key"
        class="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
      >
        <input v-model="form.events[opt.key]" type="checkbox" class="mt-1" :disabled="loading">
        <span class="min-w-0">
          <span class="block font-medium">{{ opt.label }}</span>
          <span class="block text-xs text-gray-500">{{ opt.desc }}</span>
        </span>
      </label>
    </div>

    <div v-if="isAdmin" class="mt-3 flex flex-wrap items-end gap-4 text-xs text-gray-500">
      <label class="flex flex-col gap-1">
        每日播报时间
        <input v-model="form.digestTime" type="time" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
      </label>
      <label class="flex flex-col gap-1">
        到期提前提醒（小时）
        <input v-model.number="form.expireHours" type="number" min="1" max="168" class="w-28 rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
      </label>
    </div>

    <div class="mt-3 flex flex-wrap gap-2">
      <BaseButton variant="primary" size="sm" :loading="saving" class="w-full sm:w-auto" @click="save">保存通知设置</BaseButton>
      <BaseButton variant="secondary" size="sm" :loading="testing" class="w-full sm:w-auto" @click="sendTest">发送测试消息</BaseButton>
      <BaseButton v-if="isAdmin" variant="secondary" size="sm" :loading="digesting" class="w-full sm:w-auto" @click="sendDigest">立即发送播报预览</BaseButton>
    </div>

    <!-- 发送结果常驻显示：成功看 QQ；失败会给出腾讯接口的原始原因与处理建议 -->
    <div
      v-if="notifyResult"
      role="status"
      class="mt-3 rounded-lg px-3 py-2 text-xs"
      :class="notifyResult.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'"
    >
      <div class="font-medium">
        {{ notifyResult.title }}：{{ notifyResult.ok ? '发送成功，请查看 QQ' : '发送失败' }}
      </div>
      <div class="mt-0.5 break-all">
        {{ notifyResult.message }}
      </div>
      <div v-if="!notifyResult.ok" class="mt-1 leading-relaxed">
        常见原因：上方「离线提醒 → QQ 官方机器人」里保存的凭据被腾讯拒绝（如 invalid appid or secret），或凭据已失效/被重置。
        请在上方重新点「扫码获取 AppID / AppSecret」（或核对 AppID、AppSecret、推送目标），点「保存离线提醒设置」成功后再回来测试。
        <template v-if="channel.appIdTail">当前使用的 AppID 尾号：{{ channel.appIdTail }}（重新扫码保存后尾号会变，可据此确认已更新）。</template>
      </div>
    </div>

    <!-- 精美卡片样式预览：同一条消息的 HTML 卡片 / Markdown 卡片 -->
    <div class="mt-4 border-t border-gray-100 pt-3 dark:border-gray-700">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
        <span class="font-medium text-[var(--text-2)]">消息样式预览</span>
        <button
          v-if="isAdmin"
          type="button"
          class="rounded-md border px-2 py-1"
          :class="previewKind === 'digest' && preview ? 'border-blue-500 text-blue-600' : 'border-gray-300 text-gray-500 dark:border-gray-600'"
          :disabled="previewing"
          @click="loadPreview('digest')"
        >
          每日播报卡片
        </button>
        <button
          type="button"
          class="rounded-md border px-2 py-1"
          :class="previewKind === 'event' && preview ? 'border-blue-500 text-blue-600' : 'border-gray-300 text-gray-500 dark:border-gray-600'"
          :disabled="previewing"
          @click="loadPreview('event')"
        >
          事件告警卡片
        </button>
        <span class="mx-1 text-gray-300">|</span>
        <button type="button" :class="previewMode === 'html' ? 'font-medium text-blue-600' : 'text-gray-500'" @click="previewMode = 'html'">
          HTML 渲染
        </button>
        <button type="button" :class="previewMode === 'markdown' ? 'font-medium text-blue-600' : 'text-gray-500'" @click="previewMode = 'markdown'">
          Markdown 源码
        </button>
      </div>
      <p class="mt-1 text-xs text-gray-400">
        QQ 官方机器人收到的就是同内容的 Markdown 精美卡片（标题 + 加粗小节 + 列表 + 页脚，QQ 拒绝 markdown 时会自动回退纯文本）；HTML 卡片用于这里预览以及支持 HTML 的推送场景。
      </p>
      <div v-if="preview" class="mt-2 max-h-96 overflow-auto rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700">
        <!-- eslint-disable-next-line vue/no-v-html -- 服务端 push-format 已对所有字段做 HTML 转义 -->
        <div v-if="previewMode === 'html'" v-html="preview.html" />
        <pre v-else class="whitespace-pre-wrap break-all text-xs text-gray-700">{{ preview.markdown }}</pre>
      </div>
      <p v-else class="mt-2 text-xs text-gray-400">
        {{ previewing ? '加载中…' : '点上面的按钮加载一条示例消息看看卡片效果' }}
      </p>
    </div>
  </div>
</template>
