<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useSceneStore } from '@/stores/scene'

/**
 * 全局场景切换按钮（顶栏 / 移动端）。
 * 侧栏桌面端是三联分段切换（农场 / 牧场 / 餐厅）；这里用同一个 store，点击在三个场景间循环。
 * 切的是整个应用的浏览场景：菜单、标题和页面内容一起换，只登记浏览偏好，不发任何请求。
 */
const sceneStore = useSceneStore()
const { scene } = storeToRefs(sceneStore)

const ORDER = [
  { value: 'farm' as const, label: '农场', action: '去农场', icon: 'i-carbon-sprout' },
  { value: 'ranch' as const, label: '牧场', action: '去牧场', icon: 'i-carbon-wheat' },
  { value: 'restaurant' as const, label: '餐厅', action: '去餐厅', icon: 'i-carbon-restaurant' },
]

const target = computed(() => {
  const index = ORDER.findIndex(item => item.value === scene.value)
  return ORDER[(index + 1) % ORDER.length]
})
</script>

<template>
  <button
    type="button"
    class="h-9 min-w-9 flex flex-none items-center justify-center gap-1.5 border border-[var(--surface-border)] rounded-lg bg-[var(--surface-1)] px-2 text-[0.8125rem] text-[var(--text-1)] font-medium transition-colors sm:px-3 hover:bg-[var(--surface-2)]"
    :aria-label="target.action"
    :title="target.action"
    @click="sceneStore.setScene(target.value)"
  >
    <div :class="target.icon" class="text-base" :style="{ color: 'var(--theme-primary)' }" />
    <span class="hidden sm:inline">{{ target.action }}</span>
  </button>
</template>
