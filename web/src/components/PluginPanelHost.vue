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
  <section class="space-y-4">
    <div v-if="!accountId" class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
      请先选择一个账号，再查看餐厅活动。
    </div>

    <div v-if="loading" class="rounded-lg border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
      正在加载活动插件…
    </div>

    <div v-else-if="!plugins.length" class="rounded-lg border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
      暂未安装餐厅活动插件（把插件目录放到 core/plugins/ 下即可自动加载）。
    </div>

    <article
      v-for="plugin in plugins"
      :key="plugin.slug"
      class="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm"
    >
      <header class="flex flex-wrap items-center gap-2 border-b border-gray-100 bg-gradient-to-r from-sky-50 to-white px-4 py-3">
        <h2 class="text-base font-semibold text-gray-900">{{ plugin.name }}</h2>
        <span class="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-700">v{{ plugin.version }}</span>
        <span v-if="plugin.windowText" class="text-xs text-gray-500">{{ plugin.windowText }}</span>
        <span class="ml-auto text-xs text-gray-400">{{ plugin.slug }}</span>
      </header>

      <div v-if="plugin.automation?.length" class="space-y-2 px-4 pt-3">
        <div class="text-xs font-medium text-gray-500">自动化开关（按账号保存，活动过期自动停跑）</div>
        <label
          v-for="sw in plugin.automation"
          :key="sw.key"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2"
        >
          <span class="text-sm text-gray-700">{{ sw.label }}</span>
          <input
            type="checkbox"
            class="h-4 w-4 shrink-0 accent-sky-600"
            :checked="automationValue(sw)"
            :disabled="savingKey === sw.key || !accountId"
            @change="toggleAutomation(sw, ($event.target as HTMLInputElement).checked)"
          >
        </label>
      </div>

      <div class="p-4">
        <div class="text-xs text-gray-400">活动数据来自当前账号（登录面板的账号）；账号未运行或未创建餐厅时由插件给出提示。</div>
        <p v-if="mountErrors[plugin.slug]" class="mt-2 rounded bg-red-50 px-2 py-1 text-xs text-red-600">
          插件前端加载失败：{{ mountErrors[plugin.slug] }}
        </p>
        <div :data-plugin-mount="plugin.slug" class="mt-3 min-h-10" />
      </div>
    </article>
  </section>
</template>
