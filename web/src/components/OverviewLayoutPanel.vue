<script setup lang="ts">
import type { OverviewSpan } from '@/composables/useOverviewLayout'
import type { OverviewLayoutHostItem } from '@/stores/app'
import NSwitch from '@/components/ui/NSwitch.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { MAX_SPAN, MAX_WIDGET_HEIGHT, MIN_SPAN, MIN_WIDGET_HEIGHT } from '@/composables/useOverviewLayout'

defineProps<{
  items: OverviewLayoutHostItem[]
}>()

const emit = defineEmits<{
  (e: 'toggleVisible', id: string, visible: boolean): void
  (e: 'resize', id: string, span: OverviewSpan): void
  (e: 'resizeHeight', id: string, height: number | null): void
  (e: 'move', id: string, delta: -1 | 1): void
  (e: 'dragMode'): void
  (e: 'reset'): void
  (e: 'done'): void
}>()

function onWidthInput(id: string, e: Event) {
  emit('resize', id, Number((e.target as HTMLInputElement).value))
}

function onHeightInput(id: string, e: Event) {
  emit('resizeHeight', id, Number((e.target as HTMLInputElement).value))
}
</script>

<template>
  <div class="layout-drawer">
    <p class="layout-drawer__tip">
      自由调整每个模块的宽度（4–12 格）与高度（自动或 180–760px）；进入画布后还可拖动右边、下边或右下角自由缩放。
    </p>

    <div class="layout-drawer__list custom-scrollbar" role="list">
      <article
        v-for="(item, idx) in items"
        :key="item.id"
        class="drawer-item"
        :class="{ 'is-hidden': !item.visible }"
        role="listitem"
      >
        <div class="drawer-item__main">
          <span class="drawer-item__icon" aria-hidden="true">
            <img v-if="item.iconImg" :src="item.iconImg" alt="" width="20" height="20" class="drawer-item__icon-img">
            <span v-else :class="item.icon" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="drawer-item__title">
              {{ item.label }}
            </div>
            <div v-if="item.desc" class="drawer-item__desc">
              {{ item.desc }}
            </div>
          </div>
          <div class="order-group">
            <button
              type="button"
              class="order-btn"
              :disabled="idx === 0"
              :aria-label="`上移${item.label}`"
              title="上移"
              @click="emit('move', item.id, -1)"
            >
              <span class="i-carbon-arrow-up" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="order-btn"
              :disabled="idx === items.length - 1"
              :aria-label="`下移${item.label}`"
              title="下移"
              @click="emit('move', item.id, 1)"
            >
              <span class="i-carbon-arrow-down" aria-hidden="true" />
            </button>
          </div>
          <NSwitch
            size="small"
            :value="item.visible"
            :aria-label="`显示${item.label}`"
            @update:value="(val) => emit('toggleVisible', item.id, val)"
          />
        </div>

        <div class="drawer-item__sliders" :class="{ 'is-disabled': !item.visible }">
          <label class="dim-slider">
            <span class="dim-slider__head">
              <span>宽度</span>
              <b>{{ item.span }}/12</b>
            </span>
            <input
              type="range"
              :min="MIN_SPAN"
              :max="MAX_SPAN"
              step="1"
              :disabled="!item.visible"
              :value="item.span"
              :aria-label="`${item.label}宽度`"
              @input="onWidthInput(item.id, $event)"
            >
          </label>
          <div class="dim-slider">
            <span class="dim-slider__head">
              <span>高度</span>
              <span class="inline-flex items-center gap-1.5">
                <b>{{ item.height ? `${item.height}px` : '自动' }}</b>
                <button
                  v-if="item.height"
                  type="button"
                  class="auto-h-btn"
                  :disabled="!item.visible"
                  @click="emit('resizeHeight', item.id, null)"
                >
                  自动
                </button>
              </span>
            </span>
            <input
              type="range"
              :min="MIN_WIDGET_HEIGHT"
              :max="MAX_WIDGET_HEIGHT"
              step="10"
              :disabled="!item.visible"
              :value="item.height ?? 280"
              :aria-label="`${item.label}高度`"
              @input="onHeightInput(item.id, $event)"
            >
          </div>
        </div>
      </article>
    </div>

    <footer class="layout-drawer__footer">
      <BaseButton size="sm" variant="secondary" @click="emit('dragMode')">
        <span class="i-carbon-draggable mr-1" aria-hidden="true" />
        开启拖拽与缩放
      </BaseButton>
      <div class="flex items-center gap-2">
        <BaseButton size="sm" variant="text" @click="emit('reset')">
          恢复默认
        </BaseButton>
        <BaseButton size="sm" variant="primary" @click="emit('done')">
          完成
        </BaseButton>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.layout-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.layout-drawer__tip {
  margin: 0;
  font-size: 12px;
  color: var(--ui-muted);
  line-height: 1.5;
}

.layout-drawer__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: min(56dvh, 460px);
  overflow-y: auto;
  padding-right: 4px;
}

.drawer-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  background: var(--ui-surface-soft);
  transition:
    border-color 140ms ease,
    opacity 140ms ease;
}

.drawer-item.is-hidden {
  opacity: 0.62;
}

.drawer-item__main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.drawer-item__icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 9px;
  background: var(--ui-surface-strong);
  border: 1px solid var(--glass-border);
  color: var(--ui-primary);
  font-size: 17px;
}

.drawer-item__icon-img {
  width: 20px;
  height: 20px;
  object-fit: contain;
}

.drawer-item__title {
  font-size: 13.5px;
  font-weight: var(--fw-600);
  color: var(--ui-ink);
  line-height: 1.3;
}

.drawer-item__desc {
  margin-top: 1px;
  font-size: 12px;
  color: var(--ui-muted);
  line-height: 1.35;
}

.drawer-item__sliders {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
  padding-top: 8px;
  border-top: 1px solid var(--ui-border);
}

.drawer-item__sliders.is-disabled {
  opacity: 0.48;
}

@media (max-width: 440px) {
  .drawer-item__sliders {
    grid-template-columns: 1fr;
  }
}

.dim-slider {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  color: var(--ui-muted);
}

.dim-slider__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.dim-slider__head b {
  color: var(--ui-ink);
  font-weight: var(--fw-600);
  font-variant-numeric: tabular-nums;
}

.dim-slider input[type='range'] {
  width: 100%;
  accent-color: var(--ui-primary-fill);
  cursor: pointer;
}

.auto-h-btn {
  height: 18px;
  padding: 0 6px;
  border: 1px solid color-mix(in srgb, var(--ui-primary) 40%, var(--ui-border));
  border-radius: 999px;
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
  font-size: 10.5px;
  font-weight: var(--fw-600);
  cursor: pointer;
}

.order-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.order-btn {
  display: grid;
  place-items: center;
  width: 25px;
  height: 25px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: var(--ui-surface-strong);
  color: var(--ui-ink);
  font-size: 13px;
  cursor: pointer;
}

.order-btn:hover:not(:disabled) {
  border-color: var(--ui-primary);
  color: var(--ui-primary);
}

.order-btn:disabled {
  opacity: 0.32;
  cursor: not-allowed;
}

.layout-drawer__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-border);
}
</style>
