<script setup lang="ts">
import type { OverviewSpan } from '@/composables/useOverviewLayout'
import type { OverviewLayoutHostItem } from '@/stores/app'
import NModal from '@/components/ui/NModal.vue'
import OverviewLayoutPanel from '@/components/OverviewLayoutPanel.vue'

defineProps<{
  title: string
  target: HTMLElement | null
  editing: boolean
  items: OverviewLayoutHostItem[]
}>()

const drawerOpen = defineModel<boolean>('drawerOpen', { required: true })

const emit = defineEmits<{
  (e: 'toggleVisible', id: string, visible: boolean): void
  (e: 'resize', id: string, span: OverviewSpan): void
  (e: 'resizeHeight', id: string, height: number | null): void
  (e: 'move', id: string, delta: -1 | 1): void
  (e: 'startDragMode'): void
  (e: 'stopDragMode'): void
  (e: 'reset'): void
}>()
</script>

<template>
  <Teleport v-if="target" :to="target">
    <button
      v-if="editing"
      type="button"
      class="layout-trigger is-active"
      aria-pressed="true"
      @click="emit('stopDragMode')"
    >
      <span class="i-carbon-checkmark" aria-hidden="true" />
      <span>完成布局</span>
    </button>
    <button
      v-else
      type="button"
      class="layout-trigger"
      aria-label="首页模块设置"
      title="首页模块设置"
      :aria-expanded="drawerOpen"
      @click="drawerOpen = true"
    >
      <span class="i-carbon-grid layout-trigger__icon" aria-hidden="true" />
      <span class="layout-trigger__label">首页模块</span>
    </button>
  </Teleport>

  <NModal v-model:show="drawerOpen" preset="card" :title="title" class="overview-layout-dialog">
    <OverviewLayoutPanel
      :items="items"
      @toggle-visible="(id, visible) => emit('toggleVisible', id, visible)"
      @resize="(id, span) => emit('resize', id, span)"
      @resize-height="(id, height) => emit('resizeHeight', id, height)"
      @move="(id, delta) => emit('move', id, delta)"
      @drag-mode="emit('startDragMode')"
      @reset="emit('reset')"
      @done="drawerOpen = false"
    />
  </NModal>
</template>

<style scoped>
.layout-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--ui-surface-strong);
  color: var(--ui-ink);
  font-size: 13px;
  font-weight: var(--fw-500);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 150ms ease,
    border-color 150ms ease,
    transform 120ms ease;
}

.layout-trigger:hover {
  border-color: var(--ui-selected-border);
  background: var(--ui-selected-bg);
}

.layout-trigger:active {
  transform: scale(0.97);
}

.layout-trigger:focus-visible {
  outline: 2px solid var(--ui-primary);
  outline-offset: 2px;
}

.layout-trigger.is-active {
  border-color: var(--ui-primary-fill);
  background: var(--ui-primary-fill);
  color: #fff;
}

.layout-trigger.is-active:hover {
  border-color: var(--ui-primary-fill);
  background: var(--ui-primary-fill);
}

.layout-trigger__icon {
  font-size: 15px;
  flex: none;
}

@media (max-width: 639px) {
  .layout-trigger:not(.is-active) {
    width: 36px;
    padding: 0;
    justify-content: center;
  }
  .layout-trigger:not(.is-active) .layout-trigger__label {
    display: none;
  }
  .layout-trigger.is-active {
    padding: 0 10px;
    font-size: 12px;
  }
}
</style>

<style>
.overview-layout-dialog.n-card {
  width: min(500px, calc(100vw - 24px));
  max-height: calc(100dvh - 36px);
  overflow-y: auto;
  border-radius: 20px;
  background-color: rgba(var(--glass-rgb, 255, 255, 255), var(--glass-popover-alpha, 0.94)) !important;
  backdrop-filter: blur(26px) saturate(160%);
  -webkit-backdrop-filter: blur(26px) saturate(160%);
}
@media (max-width: 639px) {
  .overview-layout-dialog.n-card {
    max-height: 86dvh;
    border-radius: 18px;
  }
}
</style>
