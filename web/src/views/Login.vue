<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import api from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import { useAppStore } from '@/stores/app'
import { useUserStore } from '@/stores/user'
import { passwordStrength } from '@/utils/password-strength'

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const userStore = useUserStore()

// 登录相关状态
const username = ref('')
const password = ref('')
const submitting = ref(false)
const errorMessage = ref('')
// 后端在 423/429 时返回 remainingMs；用它把解锁倒计时显示出来，倒计时结束前禁止再次提交。
const blockedUntil = ref(0)
const now = ref(Date.now())
// 倒计时在组件建立时就开始跑，卸载时清掉，避免锁定状态下的剩余时间显示停在旧值。
const countdown = setInterval(() => now.value = Date.now(), 1000)

// 卡密注册相关状态
const mode = ref<'login' | 'register'>('login')
const regCardKey = ref('')
const regUsername = ref('')
const regPassword = ref('')
const regPassword2 = ref('')
const regSubmitting = ref(false)
const regError = ref('')

const brandTitle = computed(() => appStore.loginPageConfig.title || 'QQ农场智能助手')
const blockedRemaining = computed(() => Math.max(0, blockedUntil.value - now.value))
const blockedText = computed(() => {
  const seconds = Math.ceil(blockedRemaining.value / 1000)
  if (seconds <= 0)
    return ''
  if (seconds >= 60)
    return `${Math.ceil(seconds / 60)} 分钟`
  return `${seconds} 秒`
})
const canSubmit = computed(() => !submitting.value && blockedRemaining.value <= 0 && !!username.value.trim() && !!password.value)
const canSubmitRegister = computed(() => !regSubmitting.value && !!regCardKey.value.trim() && !!regUsername.value.trim() && regPassword.value.length >= 6 && regPassword.value === regPassword2.value)
// 密码强度只做提示（不强制大小写/符号），长度 ≥ 6 位即可提交
const regPwdStrength = computed(() => passwordStrength(regPassword.value))
const noticeMessage = computed(() => route.query.passwordChanged === '1'
  ? '密码已修改，请使用新密码重新登录'
  : route.query.registered === '1'
    ? '注册成功，请使用新账号登录'
    : '')

function failureMessage(error: any) {
  const payload = error?.response?.data
  const remainingMs = Number(payload?.remainingMs) || 0
  if (payload?.errorType === 'locked')
    return `连续登录失败次数过多，账号已锁定，请在 ${Math.max(1, Math.ceil(remainingMs / 60000))} 分钟后重试`
  if (payload?.errorType === 'rate_limit')
    return `登录尝试过于频繁，请在 ${Math.max(1, Math.ceil(remainingMs / 1000))} 秒后重试`
  return String(payload?.error || error?.message || '登录失败，请稍后重试')
}

async function submit() {
  if (!canSubmit.value)
    return
  submitting.value = true
  errorMessage.value = ''
  try {
    const { data } = await api.post('/api/login', { username: username.value.trim(), password: password.value }, { skipErrorToast: true } as any)
    if (!data?.ok || !data?.data?.token)
      throw Object.assign(new Error(String(data?.error || '登录失败')), { response: { data } })
    userStore.applyLogin(data.data)
    if (data.data.mustChangePassword === true) {
      await router.replace({ path: '/settings', query: { tab: 'system' } })
      return
    }
    await goHome()
  }
  catch (error: any) {
    const payload = error?.response?.data
    const remainingMs = Number(payload?.remainingMs) || 0
    if (payload?.errorType === 'locked' || payload?.errorType === 'rate_limit')
      blockedUntil.value = Date.now() + remainingMs
    errorMessage.value = failureMessage(error)
  }
  finally {
    submitting.value = false
  }
}

async function submitRegister() {
  if (!canSubmitRegister.value) {
    if (regPassword.value.length < 6)
      regError.value = '密码至少 6 位'
    else if (regPassword.value !== regPassword2.value)
      regError.value = '两次输入的密码不一致'
    return
  }
  regSubmitting.value = true
  regError.value = ''
  try {
    const { data } = await api.post('/api/register', {
      username: regUsername.value.trim(),
      password: regPassword.value,
      cardKey: regCardKey.value.trim(),
    }, { skipErrorToast: true } as any)
    if (!data?.ok || !data?.data?.token)
      throw new Error(String(data?.error || '注册失败'))
    userStore.applyLogin(data.data)
    await goHome()
  }
  catch (error: any) {
    regError.value = String(error?.response?.data?.error || error?.message || '注册失败，请稍后重试')
  }
  finally {
    regSubmitting.value = false
  }
}

function switchMode(next: 'login' | 'register') {
  mode.value = next
  errorMessage.value = ''
  regError.value = ''
}

async function goHome() {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
  await router.replace(redirect.startsWith('/') ? redirect : '/')
}

// ---------------- 免费领取卡密活动 ----------------
const freeInfo = ref<any>(null)
const freeClaiming = ref(false)
const freeClaimedCode = ref('')
const freeClaimError = ref('')
const freeClaimRemaining = ref(0)
const showFreeBlock = computed(() => !!freeInfo.value?.enabled)

function fmtTime(ts: number) {
  return ts ? new Date(ts).toLocaleString() : '不限'
}

async function loadFreeInfo() {
  try {
    const { data } = await api.get('/api/free-claim/info', { skipErrorToast: true } as any)
    if (data?.ok && data.data)
      freeInfo.value = data.data
  }
  catch {
    // 活动接口失败不影响正常登录
  }
}

async function claimFree() {
  if (freeClaiming.value)
    return
  freeClaiming.value = true
  freeClaimError.value = ''
  try {
    const { data } = await api.post('/api/free-claim/claim', {}, { skipErrorToast: true } as any)
    if (!data?.ok || !data?.data?.code)
      throw new Error(String(data?.error || '领取失败'))
    freeClaimedCode.value = data.data.code
    freeClaimRemaining.value = Number(data.data.remaining ?? 0)
    regCardKey.value = data.data.code
    regError.value = ''
    mode.value = 'register'
    void loadFreeInfo()
  }
  catch (error: any) {
    freeClaimError.value = String(error?.response?.data?.error || error?.message || '领取失败，请稍后重试')
  }
  finally {
    freeClaiming.value = false
  }
}

async function copyFreeCode() {
  try {
    await navigator.clipboard.writeText(freeClaimedCode.value)
  }
  catch {
    // 剪贴板不可用时卡密已展示在页面上，可手动复制
  }
}

onMounted(() => { void loadFreeInfo() })
onBeforeUnmount(() => clearInterval(countdown))
</script>

<template>
  <div class="login-root h-full w-full overflow-auto">
    <div class="login-halo" aria-hidden="true" />

    <div class="relative mx-auto max-w-sm min-h-full flex flex-col justify-center gap-7 px-5 py-10">
      <header class="flex flex-col items-center gap-3 text-center">
        <div class="login-mark">
          <img src="/icon.png" :alt="`${brandTitle}图标`" class="h-full w-full object-cover">
        </div>
        <div>
          <h1 class="text-[1.375rem] text-[var(--text-1)] font-semibold tracking-tight">
            {{ brandTitle }}
          </h1>
          <p class="mt-1.5 text-[var(--text-meta)] text-[var(--text-3)]">
            {{ mode === 'login' ? '登录后管理农场账号与自动化任务' : '使用卡密注册新账号' }}
          </p>
        </div>
        <a href="/website/index.html" target="_blank" rel="noopener" class="login-site-link">
          <span class="i-carbon-sprout text-sm" aria-hidden="true" />
          查看项目官网
          <span class="text-[0.6875rem] font-normal opacity-75">农场 · 牧场 · 餐厅全自动</span>
          <span aria-hidden="true">↗</span>
        </a>
      </header>

      <!-- 免费领取卡密活动（管理员在「安全管理 → 免费领取活动」开启后显示） -->
      <section v-if="showFreeBlock" class="ui-card-elevated p-4">
        <div class="flex items-start gap-3">
          <div class="free-gift-icon i-carbon-gift" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold text-[var(--text-1)]">{{ freeInfo.title }}</span>
              <span class="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">{{ freeInfo.days }} 天卡密</span>
              <span class="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500 dark:bg-gray-700">剩余 {{ freeInfo.remaining }} 张</span>
            </div>
            <p v-if="freeInfo.desc" class="mt-1 text-xs text-[var(--text-3)]">
              {{ freeInfo.desc }}
            </p>
            <p class="mt-1 text-xs text-[var(--text-3)]">
              活动时间：{{ fmtTime(freeInfo.startAt) }} ~ {{ fmtTime(freeInfo.endAt) }}
            </p>

            <div v-if="freeClaimedCode" class="mt-2 rounded-lg bg-[color-mix(in_srgb,var(--success)_10%,transparent)] px-3 py-2 text-xs">
              <div class="font-medium text-[var(--success)]">
                领取成功！卡密已自动填入下方「卡密注册」
              </div>
              <div class="mt-1 flex flex-wrap items-center gap-2">
                <span class="select-all font-mono text-sm text-[var(--text-1)]">{{ freeClaimedCode }}</span>
                <button type="button" class="text-blue-600 hover:underline" @click="copyFreeCode">复制卡密</button>
              </div>
            </div>
            <p v-else-if="freeClaimError" role="alert" class="mt-2 text-xs text-[var(--danger)]">
              {{ freeClaimError }}
            </p>

            <div class="mt-2 flex flex-wrap items-center gap-2">
              <BaseButton
                v-if="!freeClaimedCode || !freeInfo.canClaim"
                variant="primary"
                size="sm"
                :loading="freeClaiming"
                :disabled="!freeInfo.canClaim"
                @click="claimFree"
              >
                {{ freeInfo.canClaim ? '免费领取卡密' : (freeInfo.reason || '暂不可领取') }}
              </BaseButton>
              <button v-else type="button" class="text-xs text-blue-600 hover:underline" @click="claimFree">
                再领一张
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="ui-card-elevated p-5 sm:p-6">
        <div class="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-subtle,#f3f4f6)] p-1">
          <button
            type="button"
            class="rounded-md px-3 py-1.5 text-sm font-medium transition"
            :class="mode === 'login' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
            @click="switchMode('login')"
          >
            登录
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1.5 text-sm font-medium transition"
            :class="mode === 'register' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
            @click="switchMode('register')"
          >
            卡密注册
          </button>
        </div>

        <form v-if="mode === 'login'" class="flex flex-col gap-4" @submit.prevent="submit">
          <BaseInput
            v-model="username"
            label="用户名"
            autocomplete="username"
            placeholder="请输入用户名"
            :disabled="submitting"
          />
          <BaseInput
            v-model="password"
            type="password"
            label="密码"
            autocomplete="current-password"
            placeholder="请输入密码"
            :disabled="submitting"
          />

          <p v-if="errorMessage" role="alert" class="rounded-lg bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-[0.8125rem] text-[var(--danger)]">
            {{ errorMessage }}{{ blockedRemaining > 0 ? `（剩余 ${blockedText}）` : '' }}
          </p>
          <p v-else-if="noticeMessage" class="rounded-lg bg-[color-mix(in_srgb,var(--success)_10%,transparent)] px-3 py-2 text-[0.8125rem] text-[var(--success)]">
            {{ noticeMessage }}
          </p>

          <BaseButton type="submit" size="lg" :loading="submitting" :disabled="!canSubmit" block>
            登录
          </BaseButton>
        </form>

        <form v-else class="flex flex-col gap-4" @submit.prevent="submitRegister">
          <BaseInput
            v-model="regCardKey"
            label="卡密"
            autocomplete="off"
            placeholder="XXXX-XXXX-XXXX-XXXX"
            :disabled="regSubmitting"
          />
          <BaseInput
            v-model="regUsername"
            label="用户名"
            autocomplete="username"
            placeholder="3~32 位字母、数字或下划线"
            :disabled="regSubmitting"
          />
          <BaseInput
            v-model="regPassword"
            type="password"
            label="密码"
            autocomplete="new-password"
            placeholder="至少 6 位"
            :disabled="regSubmitting"
          />
          <BaseInput
            v-model="regPassword2"
            type="password"
            label="确认密码"
            autocomplete="new-password"
            placeholder="再次输入密码"
            :disabled="regSubmitting"
          />
          <!-- 按钮在校验未通过时是禁用的，这里即时给出原因，避免「按钮点不动又没提示」 -->
          <p v-if="regPassword && regPassword.length < 6" class="text-xs text-[var(--danger)]">
            密码至少 6 位
          </p>
          <!-- 复杂度只提示不强制：任何 6 位以上密码都能注册，简单的会建议用复杂密码 -->
          <div v-else-if="regPassword" class="flex flex-col gap-1">
            <div class="h-1.5 w-full overflow-hidden rounded bg-gray-200 dark:bg-gray-700">
              <div
                class="h-full rounded transition-all"
                :class="regPwdStrength.score === 2 ? 'bg-emerald-500' : regPwdStrength.score === 1 ? 'bg-amber-400' : 'bg-red-400'"
                :style="{ width: `${regPwdStrength.percent}%` }"
              />
            </div>
            <p class="text-xs" :class="regPwdStrength.score === 0 ? 'text-amber-600' : 'text-[var(--text-3)]'">
              密码强度：{{ regPwdStrength.label }}<template v-if="regPwdStrength.score < 2"> · {{ regPwdStrength.tip }}</template>
            </p>
          </div>
          <p v-if="regPassword2 && regPassword !== regPassword2" class="text-xs text-[var(--danger)]">
            两次输入的密码不一致
          </p>

          <p v-if="regError" role="alert" class="rounded-lg bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-[0.8125rem] text-[var(--danger)]">
            {{ regError }}
          </p>
          <p v-else-if="noticeMessage" class="rounded-lg bg-[color-mix(in_srgb,var(--success)_10%,transparent)] px-3 py-2 text-[0.8125rem] text-[var(--success)]">
            {{ noticeMessage }}
          </p>

          <BaseButton type="submit" size="lg" :loading="regSubmitting" :disabled="!canSubmitRegister" block>
            注册并登录
          </BaseButton>
          <p class="text-center text-xs text-[var(--text-3)]">
            注册即表示同意使用卡密开通账号，到期前可用新卡密续期
          </p>
        </form>
      </section>

      <div class="flex flex-col items-center gap-2 text-center text-xs text-[var(--text-3)]">
        <p>登录凭证只保存在本机浏览器</p>
        <p class="flex flex-wrap items-center justify-center gap-2">
          <a href="/website/index.html" target="_blank" rel="noopener" class="login-foot-link">项目官网</a>
          <span aria-hidden="true">·</span>
          <a href="https://github.com/asfas31/qq-farm-bot" target="_blank" rel="noopener" class="login-foot-link">GitHub 源码</a>
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-root {
  position: relative;
  background: var(--app-bg);
}

.login-halo {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(60rem 32rem at 50% -12%, color-mix(in srgb, var(--theme-primary) 16%, transparent), transparent 70%);
}

.login-site-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  padding: 7px 13px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--theme-primary) 26%, transparent);
  background: color-mix(in srgb, var(--theme-primary) 8%, transparent);
  color: var(--theme-primary);
  font-size: 12.5px;
  font-weight: 600;
  transition: background 140ms ease, border-color 140ms ease, transform 140ms ease;
}

.login-site-link:hover {
  background: color-mix(in srgb, var(--theme-primary) 14%, transparent);
  border-color: color-mix(in srgb, var(--theme-primary) 45%, transparent);
  transform: translateY(-1px);
}

.login-foot-link {
  transition: color 140ms ease;
}

.login-foot-link:hover {
  color: var(--theme-primary);
}

.free-gift-icon {
  display: flex;
  height: 2.25rem;
  width: 2.25rem;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 0.75rem;
  font-size: 1.25rem;
  color: var(--theme-primary);
  background: color-mix(in srgb, var(--theme-primary) 12%, transparent);
}

.login-mark {
  display: flex;
  height: 3.5rem;
  width: 3.5rem;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 1rem;
  background: var(--theme-gradient);
  box-shadow: var(--shadow-2);
}
</style>
