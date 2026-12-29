<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import api from '@/api'
import { useToastStore } from '@/stores/toast'

const props = withDefaults(defineProps<{ domain?: string }>(), { domain: 'restaurant' })

interface PluginAutomationSwitch {
  key: string
  label: string
  default?: boolean
}

interface PluginItem {
  slug: string
  id: string
  name: string
  version: string
  domain: string
  windowText?: string
  automation: PluginAutomationSwitch[]
  frontend: { entry: string, css: string }
}

const toast = useToastStore()
const accountId = useStorage('current_account_id', '')
const loading = ref(true)
const plugins = ref<PluginItem[]>([])
const automation = ref<Record<string, any>>({})
const savingKey = ref('')
const mountErrors = ref<Record<string, string>>({})

const instances = new Map<string, { unmount?: () => void }>()
const cssLinks = new Map<string, HTMLLinkElement>()
let toastHandler: ((event: Event) => void) | null = null

function automationValue(sw: PluginAutomationSwitch): boolean {
  const value = automation.value?.[sw.key]
  if (value === undefined || value === null)
    return sw.default !== false
  return !!value
}

async function fetchAutomation() {
  if (!accountId.value) {
    automation.value = {}
    return
  }
  try {
    const { data } = await api.get('/api/settings', { skipErrorToast: true } as any)
    automation.value = data?.data?.automation || {}
  } catch {
    automation.value = {}
  }
}

async function toggleAutomation(sw: PluginAutomationSwitch, next: boolean) {
  if (!accountId.value || savingKey.value) return
  savingKey.value = sw.key
  try {
    await api.post('/api/automation', { [sw.key]: next }, { headers: { 'x-account-id': accountId.value } })
    automation.value = { ...automation.value, [sw.key]: next }
    toast.success(`${sw.label}：已${next ? '开启' : '关闭'}`)
  } catch (error: any) {
    toast.error(error?.response?.data?.error || error?.message || '保存自动化开关失败')
  } finally {
    savingKey.value = ''
  }
}

function ensureCss(slug: string, href: string) {
  if (!href || cssLinks.has(href)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.dataset.pluginSlug = slug
  document.head.appendChild(link)
  cssLinks.set(href, link)
}

function unmountPlugins() {
  for (const instance of instances.values()) {
    try { instance.unmount?.() } catch {}
  }
  instances.clear()
}

async function mountPlugins() {
  await nextTick()
  unmountPlugins()
  mountErrors.value = {}
  for (const plugin of plugins.value) {
    if (!plugin.frontend?.entry) continue
    const el = document.querySelector(`[data-plugin-mount="${plugin.slug}"]`) as HTMLElement | null
    if (!el) continue
    try {
      ensureCss(plugin.slug, plugin.frontend.css)
      const mod: any = await import(/* @vite-ignore */ plugin.frontend.entry)
      const mount = mod?.mount || mod?.default?.mount || (typeof mod?.default === 'function' ? mod.default : null)
      if (typeof mount !== 'function') throw new Error('插件前端缺少 mount(el) 导出')
      const ret = await mount(el)
      instances.set(plugin.slug, typeof ret === 'function' ? { unmount: ret } : (ret || {}))
    } catch (error: any) {
      mountErrors.value = { ...mountErrors.value, [plugin.slug]: String(error?.message || error) }
      try { el.innerHTML = '' } catch {}
    }
  }
}

watch(accountId, async () => {
  await fetchAutomation()
  await mountPlugins()
})

onMounted(async () => {
  toastHandler = (event: Event) => {
    const detail = (event as CustomEvent).detail || {}
    const message = String(detail.message || '')
    if (!message) return
    const type = String(detail.type || 'info')
    if (type === 'success') toast.success(message)
    else if (type === 'error') toast.error(message)
    else if (type === 'warning') toast.warning(message)
    else toast.info(message)
  }
  window.addEventListener('farmbot:plugin-toast', toastHandler)
  try {
    const { data } = await api.get('/api/plugins', { params: { domain: props.domain } })
    plugins.value = data?.data?.plugins || []
    await fetchAutomation()
  } catch (error: any) {
    toast.error(error?.response?.data?.error || error?.message || '加载插件列表失败')
  } finally {
    loading.value = false
  }
  await nextTick()
  void mountPlugins()
})

onUnmounted(() => {
  if (toastHandler) window.removeEventListener('farmbot:plugin-toast', toastHandler)
  unmountPlugins()
  for (const link of cssLinks.values()) link.remove()
  cssLinks.clear()
})
</script>

<template>
  <section class="rst-plugin-list">
    <div v-if="!accountId" class="rst-warn-box">
      请先选择一个账号，再查看餐厅活动。
    </div>

    <div v-if="loading" class="rst-empty-box">正在加载活动插件…</div>

    <div v-else-if="!plugins.length" class="rst-empty-box">
      暂未安装餐厅活动插件（把插件目录放到 core/plugins/ 下即可自动加载）。
    </div>

    <article
      v-for="plugin in plugins"
      :key="plugin.slug"
      class="rst-plugin-card"
    >
      <header class="rst-plugin-head">
        <span class="rst-page-head__icon" style="width: 34px; height: 34px; font-size: 17px; border-radius: 11px">
          <span class="i-carbon-restaurant" />
        </span>
        <h2>{{ plugin.name }}</h2>
        <span class="rst-plugin-tag">v{{ plugin.version }}</span>
        <span v-if="plugin.windowText" class="rst-plugin-tag is-muted">{{ plugin.windowText }}</span>
        <span class="rst-plugin-tag is-muted" style="margin-left: auto">{{ plugin.slug }}</span>
      </header>

      <div v-if="plugin.automation?.length" class="rst-plugin-body" style="padding-bottom: 0">
        <p class="rst-plugin-note">插件自动化开关（按账号保存，活动过期自动停跑）</p>
        <div class="rst-auto-grid">
          <label
            v-for="sw in plugin.automation"
            :key="sw.key"
            class="rst-auto-row"
          >
            <span class="text-sm">{{ sw.label }}</span>
            <input
              type="checkbox"
              class="rst-switch"
              :checked="automationValue(sw)"
              :disabled="savingKey === sw.key || !accountId"
              @change="toggleAutomation(sw, ($event.target as HTMLInputElement).checked)"
            >
          </label>
        </div>
      </div>

      <div class="rst-plugin-body">
        <p class="rst-plugin-note">活动数据来自当前账号（登录面板的账号）；账号未运行或未创建餐厅时由插件给出提示。</p>
        <p v-if="mountErrors[plugin.slug]" class="rst-warn-box" style="margin-bottom: 10px">
          插件前端加载失败：{{ mountErrors[plugin.slug] }}
        </p>
        <div :data-plugin-mount="plugin.slug" class="rst-plugin-mount min-h-10" />
      </div>
    </article>
  </section>
</template>
