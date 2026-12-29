<script setup lang="ts">
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseSelect from '@/components/ui/BaseSelect.vue'
import { onUnmounted, ref } from 'vue'
import api from '@/api'

interface OfflineReminderConfig {
  channel: string
  reloginUrlMode: string
  endpoint: string
  token: string
  secret: string
  title: string
  msg: string
  offlineDeleteSec: number
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPass: string
  senderName: string
  recipientEmail: string
  emailContent: string
}

defineProps<{
  channelOptions: { label: string, value: string | number }[]
  currentChannelDocUrl: string
  saving: boolean
  testing: boolean
  showSave?: boolean
}>()

const emit = defineEmits<{
  openDocs: []
  test: []
  save: []
}>()

const config = defineModel<OfflineReminderConfig>('config', { required: true })

const qqBindState = ref<{
  phase: string
  qrImage?: string
  qrUrl?: string
  error?: string
  credentials?: { appId: string, appSecret: string, userOpenid?: string }
}>({ phase: 'idle' })
const qqBindLoading = ref(false)
let qqBindTimer: any = null

function stopQqBindTimer() {
  if (qqBindTimer) {
    clearInterval(qqBindTimer)
    qqBindTimer = null
  }
}

async function pollQqBind() {
  try {
    const { data } = await api.get('/api/settings/qqbot/qr/state')
    const st = data?.data || {}
    qqBindState.value = st
    if (st.phase === 'success' && st.credentials?.appId) {
      stopQqBindTimer()
      qqBindLoading.value = false
      const openid = st.credentials.userOpenid || ''
      if (openid)
        config.value.endpoint = `c2c:${openid}`
      config.value.token = st.credentials.appId || ''
      config.value.secret = st.credentials.appSecret || ''
    }
    else if (st.phase === 'failed') {
      stopQqBindTimer()
      qqBindLoading.value = false
    }
  }
  catch {}
}

async function startQqBind() {
  stopQqBindTimer()
  qqBindLoading.value = true
  qqBindState.value = { phase: 'waiting' }
  try {
    const { data } = await api.post('/api/settings/qqbot/qr/start')
    if (!data?.ok)
      throw new Error(data?.error || '发起扫码失败')
    qqBindState.value = data.data || { phase: 'waiting' }
    qqBindTimer = setInterval(() => { void pollQqBind() }, 1500)
  }
  catch (e: any) {
    qqBindLoading.value = false
    qqBindState.value = { phase: 'failed', error: e?.response?.data?.error || e?.message || '发起扫码失败' }
  }
}

async function cancelQqBind() {
  stopQqBindTimer()
  qqBindLoading.value = false
  await api.post('/api/settings/qqbot/qr/cancel').catch(() => {})
  qqBindState.value = { phase: 'idle' }
}

onUnmounted(() => {
  stopQqBindTimer()
  if (qqBindState.value.phase === 'waiting')
    void api.post('/api/settings/qqbot/qr/cancel').catch(() => {})
})

</script>

<template>
  <div class="border border-gray-200 rounded-lg bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
    <h4 class="mb-3 flex items-center gap-2 text-base text-gray-900 font-bold dark:text-gray-100">
      <div class="i-carbon-notification" />
      下线提醒
    </h4>

    <div class="space-y-3">
      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between">
            <span class="text-sm text-gray-700 font-medium dark:text-gray-300">推送渠道</span>
            <BaseButton
              variant="text"
              size="sm"
              :disabled="!currentChannelDocUrl"
              @click="emit('openDocs')"
            >
              官网
            </BaseButton>
          </div>
          <BaseSelect
            v-model="config.channel"
            :options="channelOptions"
          />
        </div>
        <BaseInput
          v-if="config.channel !== 'smtp'"
          v-model.number="config.offlineDeleteSec"
          label="离线删除账号 (秒，0=不删，最少按 60 秒生效)"
          type="number"
          min="0"
          placeholder="0 表示不删除；非 0 最少按 60 秒生效"
        />
        <BaseInput
          v-else
          v-model.number="config.smtpPort"
          label="SMTP 端口"
          type="number"
          min="1"
          max="65535"
          placeholder="465"
        />
      </div>

      <template v-if="config.channel === 'smtp'">
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <BaseInput
            v-model="config.smtpHost"
            label="SMTP 服务器地址"
            type="text"
            placeholder="如 smtp.qq.com"
          />
          <BaseInput
            v-model="config.smtpUser"
            label="邮箱账号"
            type="text"
            placeholder="发件人邮箱地址"
          />
        </div>

        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <BaseInput
            v-model="config.smtpPass"
            label="授权码"
            type="password"
            placeholder="SMTP 授权码"
          />
          <BaseInput
            v-model="config.recipientEmail"
            label="收件人邮箱"
            type="text"
            placeholder="接收通知的邮箱地址"
          />
        </div>

        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <BaseInput
            v-model="config.senderName"
            label="发件人名称"
            type="text"
            placeholder="发件人显示名称"
          />
          <BaseInput
            v-model="config.emailContent"
            label="发信内容"
            type="text"
            placeholder="掉线提醒的自定义内容"
          />
        </div>
      </template>

      <template v-else>
        <BaseInput
          v-model="config.endpoint"
          :label="config.channel === 'qqbot' ? '推送目标（c2c:OpenID / group:群OpenID）' : '接口地址'"
          type="text"
          :disabled="config.channel !== 'webhook' && config.channel !== 'qqbot'"
          :placeholder="config.channel === 'qqbot' ? 'c2c:OPENID（扫码绑定后自动填入）' : 'Webhook 渠道填写接口地址'"
        />

        <BaseInput
          v-model="config.token"
          :label="config.channel === 'qqbot' ? 'AppID' : 'Token'"
          type="text"
          :placeholder="config.channel === 'qqbot' ? 'QQ 机器人 AppID 或扫码获取' : '接收端 token'"
        />

        <template v-if="config.channel === 'qqbot'">
          <BaseInput
            v-model="config.secret"
            label="AppSecret"
            type="password"
            placeholder="QQ 机器人 AppSecret"
          />
          <div class="flex flex-col gap-2 rounded-lg border border-dashed border-gray-300 p-3 dark:border-gray-600">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm text-gray-700 font-medium dark:text-gray-300">QQ 官方机器人（扫码添加）</span>
              <BaseButton
                variant="primary"
                size="sm"
                :loading="qqBindLoading"
                @click="startQqBind"
              >
                扫码获取 AppID / AppSecret
              </BaseButton>
              <BaseButton
                v-if="qqBindState.phase === 'waiting'"
                variant="text"
                size="sm"
                @click="cancelQqBind"
              >
                取消
              </BaseButton>
            </div>
            <p v-if="qqBindState.phase === 'waiting'" class="text-xs text-gray-500 dark:text-gray-400">
              请用手机 QQ 扫描下方二维码并按提示添加机器人；成功后会自动填入 AppID、AppSecret 和推送目标。
            </p>
            <img
              v-if="qqBindState.phase === 'waiting' && qqBindState.qrImage"
              :src="qqBindState.qrImage"
              alt="QQ 机器人绑定二维码"
              class="h-56 w-56 rounded bg-white object-contain p-1"
            >
            <p v-if="qqBindState.phase === 'failed'" class="text-xs text-red-500">
              {{ qqBindState.error || '扫码绑定失败，请重试' }}
            </p>
            <p v-if="qqBindState.phase === 'success'" class="text-xs text-green-600">
              已获取机器人凭据并填入下方，请点「保存下线提醒设置」。
            </p>
          </div>
        </template>

        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <BaseInput
            v-model="config.title"
            label="标题"
            type="text"
            placeholder="提醒标题"
          />
        </div>

        <BaseInput
          v-model="config.msg"
          label="内容"
          type="text"
          placeholder="提醒内容"
        />
      </template>
    </div>

    <div class="mt-4 flex justify-end gap-2 border-t pt-3 dark:border-gray-700">
      <BaseButton
        variant="secondary"
        size="sm"
        :loading="testing"
        :disabled="saving"
        @click="emit('test')"
      >
        测试通知
      </BaseButton>
      <BaseButton
        v-if="showSave !== false"
        variant="primary"
        size="sm"
        :loading="saving"
        :disabled="testing"
        @click="emit('save')"
      >
        保存下线提醒设置
      </BaseButton>
    </div>
  </div>
</template>
