<script setup lang="ts">
import type { OverviewSpan } from '@/composables/useOverviewLayout'
import { computed, onBeforeUnmount, ref } from 'vue'
import { MAX_SPAN, MAX_WIDGET_HEIGHT, MIN_SPAN, MIN_WIDGET_HEIGHT } from '@/composables/useOverviewLayout'

const props = withDefaults(defineProps<{
  id: string
  label: string
  span: OverviewSpan
  height?: number | null
  editing: boolean
}>(), {
  height: null,
})

const emit = defineEmits<{
  (e: 'hide'): void
  (e: 'resize', span: OverviewSpan): void
  (e: 'resizeHeight', height: number | null): void
  (e: 'dragStart', id: string): void
  (e: 'dragEnd'): void
  (e: 'dropOn', targetId: string): void
}>()

const frameEl = ref<HTMLDivElement | null>(null)
const dragOver = ref(false)
const resizeMode = ref<'none' | 'x' | 'y' | 'xy'>('none')
const previewSpan = ref<number | null>(null)
const previewHeight = ref<number | null>(null)

const isResizing = computed(() => resizeMode.value !== 'none')
const displaySpan = computed(() => previewSpan.value ?? props.span)
const displayHeight = computed(() => resizeMode.value === 'y' || resizeMode.value === 'xy' ? previewHeight.value : props.height)
const sizeBadge = computed(() => {
  const h = displayHeight.value
  return `${displaySpan.value}/12 · ${h ? `${h}px` : '自动高'}`
})

const frameStyle = computed(() => {
  const style: Record<string, string> = {
    '--w-span': String(Math.min(MAX_SPAN, Math.max(MIN_SPAN, displaySpan.value))),
  }
  const h = displayHeight.value
  if (h && h >= MIN_WIDGET_HEIGHT) {
    style['--w-height'] = `${h}px`
  }
  return style
})

function onDragStart(e: DragEvent) {
  if (!props.editing || isResizing.value) {
    e.preventDefault()
    return
  }
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', props.id)
  }
  emit('dragStart', props.id)
}

function onDragOver(e: DragEvent) {
  if (!props.editing || isResizing.value)
    return
  e.preventDefault()
  dragOver.value = true
}

function onDragLeave() {
  dragOver.value = false
}

function onDrop(e: DragEvent) {
  if (!props.editing || isResizing.value)
    return
  e.preventDefault()
  dragOver.value = false
  emit('dropOn', props.id)
}

function onDragEnd() {
  dragOver.value = false
  emit('dragEnd')
}

let activePointerId: number | null = null
let gridWidth = 0
let startLeft = 0
let startTop = 0

function onResizePointerMove(e: PointerEvent) {
  if (!isResizing.value || (activePointerId !== null && e.pointerId !== activePointerId))
    return

  if (resizeMode.value === 'x' || resizeMode.value === 'xy') {
    if (gridWidth > 0) {
      const targetWidth = Math.max(100, e.clientX - startLeft)
      const cols = Math.round((targetWidth / gridWidth) * 12)
      const next = Math.min(MAX_SPAN, Math.max(MIN_SPAN, cols))
      if (next !== previewSpan.value) {
        previewSpan.value = next
        emit('resize', next)
      }
    }
  }

  if (resizeMode.value === 'y' || resizeMode.value === 'xy') {
    const rawH = e.clientY - startTop
    const snapped = Math.round(rawH / 10) * 10
    const nextH = Math.min(MAX_WIDGET_HEIGHT, Math.max(MIN_WIDGET_HEIGHT, snapped))
    if (nextH !== previewHeight.value) {
      previewHeight.value = nextH
      emit('resizeHeight', nextH)
    }
  }
}

function stopResizing() {
  resizeMode.value = 'none'
  previewSpan.value = null
  previewHeight.value = null
  activePointerId = null
  window.removeEventListener('pointermove', onResizePointerMove)
  window.removeEventListener('pointerup', stopResizing)
  window.removeEventListener('pointercancel', stopResizing)
}

function startResize(mode: 'x' | 'y' | 'xy', e: PointerEvent) {
  if (!props.editing || !frameEl.value)
    return
  e.preventDefault()
  e.stopPropagation()
  const grid = frameEl.value.closest('.overview-bento') as HTMLElement | null
  const rect = frameEl.value.getBoundingClientRect()
  gridWidth = grid ? grid.getBoundingClientRect().width : window.innerWidth
  startLeft = rect.left
  startTop = rect.top
  resizeMode.value = mode
  previewSpan.value = props.span
  previewHeight.value = props.height ?? Math.round(rect.height / 10) * 10
  activePointerId = e.pointerId
  ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
  window.addEventListener('pointermove', onResizePointerMove)
  window.addEventListener('pointerup', stopResizing)
  window.addEventListener('pointercancel', stopResizing)
}

function resetAutoHeight() {
  emit('resizeHeight', null)
}

onBeforeUnmount(stopResizing)
</script>

<template>
  <div
    ref="frameEl"
    class="overview-widget"
    :class="{
      'has-custom-height': !!displayHeight,
      'is-editing': editing,
      'is-drag-over': dragOver,
      'is-resizing': isResizing,
    }"
    :style="frameStyle"
    :data-span="displaySpan"
    :draggable="editing && !isResizing"
    @dragstart="onDragStart"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
    @dragend="onDragEnd"
  >
    <div v-if="editing" class="overview-widget__bar" role="toolbar" :aria-label="`调整 ${label}`">
      <div class="widget-bar__title">
        <span class="i-carbon-draggable widget-bar__grip" aria-hidden="true" />
        <span class="truncate">{{ label }}</span>
      </div>
      <div class="widget-bar__actions">
        <span class="wb-size-badge" aria-live="polite">{{ sizeBadge }}</span>
        <button
          v-if="height"
          type="button"
          class="wb-span-pill"
          title="恢复自动高度"
          :aria-label="`恢复${label}自动高度`"
          @click.stop="resetAutoHeight"
        >
          自动高
        </button>
        <button
          type="button"
          class="wb-hide"
          title="隐藏此模块"
          :aria-label="`隐藏${label}`"
          @click.stop="emit('hide')"
        >
          <span class="i-carbon-close" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div class="overview-widget__body">
      <slot />
    </div>

    <template v-if="editing">
      <button
        type="button"
        class="wb-resize-right"
        title="向右拖拽调整宽度"
        :aria-label="`调整${label}宽度`"
        @pointerdown="startResize('x', $event)"
        @click.stop
      >
        <span class="wb-edge-bar wb-edge-bar--v" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="wb-resize-bottom"
        title="向下拖拽调整高度（双击恢复自动高度）"
        :aria-label="`调整${label}高度`"
        @pointerdown="startResize('y', $event)"
        @dblclick.stop="resetAutoHeight"
        @click.stop
      >
        <span class="wb-edge-bar wb-edge-bar--h" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="wb-resize-handle"
        title="拖拽自由调整宽高"
        :aria-label="`自由调整${label}宽高`"
        @pointerdown="startResize('xy', $event)"
        @click.stop
      >
        <span class="wb-resize-grip" aria-hidden="true" />
      </button>
    </template>
  </div>
</template>

<style scoped>
.overview-widget {
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  grid-column: span 12;
  transition:
    box-shadow 160ms ease,
    border-color 160ms ease;
}

@media (min-width: 640px) and (max-width: 1099px) {
  .overview-widget {
    grid-column: span 12;
  }
  .overview-widget[data-span='3'],
  .overview-widget[data-span='4'],
  .overview-widget[data-span='5'],
  .overview-widget[data-span='6'] {
    grid-column: span 6;
  }
  .overview-widget.has-custom-height {
    height: var(--w-height);
  }
}

@media (min-width: 1100px) {
  .overview-widget {
    grid-column: span var(--w-span, 4);
  }
  .overview-widget.has-custom-height {
    height: var(--w-height);
  }
}

.overview-widget__body {
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  container-name: widget;
}

.overview-widget.has-custom-height > .overview-widget__body {
  overflow: hidden;
}

.overview-widget__body > :deep(*) {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
}

.overview-widget.is-editing {
  padding: 6px;
  border: 1.5px dashed color-mix(in srgb, var(--ui-primary) 46%, var(--glass-border));
  border-radius: 22px;
  background: color-mix(in srgb, var(--ui-primary-soft) 24%, transparent);
  cursor: grab;
}

.overview-widget.is-editing:active {
  cursor: grabbing;
}

.overview-widget.is-drag-over,
.overview-widget.is-resizing {
  border-color: var(--ui-primary);
  background: color-mix(in srgb, var(--ui-primary-soft) 48%, transparent);
}

.overview-widget.is-resizing {
  z-index: 12;
  user-select: none;
}

.overview-widget__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 6px 7px;
  flex: none;
}

.widget-bar__title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: var(--fw-600);
  color: var(--ui-ink);
  min-width: 0;
}

.widget-bar__grip {
  font-size: 15px;
  color: var(--ui-muted);
  flex: none;
}

.widget-bar__actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
}

.wb-size-badge {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ui-surface-strong) 84%, transparent);
  border: 1px solid var(--glass-border);
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: var(--fw-500);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.wb-span-pill {
  height: 22px;
  padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--ui-primary) 38%, var(--glass-border));
  border-radius: 999px;
  background: var(--ui-primary-soft);
  color: var(--ui-primary);
  font-size: 11px;
  font-weight: var(--fw-600);
  cursor: pointer;
  white-space: nowrap;
}

.wb-hide {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--ui-surface-strong);
  color: var(--ui-muted);
  font-size: 14px;
  cursor: pointer;
  transition:
    color 140ms ease,
    border-color 140ms ease,
    background-color 140ms ease;
}

.wb-hide:hover {
  border-color: color-mix(in srgb, var(--ui-danger) 48%, transparent);
  background: var(--ui-danger-soft);
  color: var(--ui-danger);
}

.wb-resize-right,
.wb-resize-bottom,
.wb-resize-handle {
  position: absolute;
  z-index: 6;
  border: 0;
  background: transparent;
  padding: 0;
  touch-action: none;
}

.wb-resize-right {
  top: 44px;
  right: -2px;
  bottom: 24px;
  width: 14px;
  display: grid;
  place-items: center;
  cursor: ew-resize;
}

.wb-resize-bottom {
  right: 24px;
  bottom: -2px;
  left: 24px;
  height: 14px;
  display: grid;
  place-items: center;
  cursor: ns-resize;
}

.wb-edge-bar {
  border-radius: 999px;
  background: var(--ui-primary);
  opacity: 0;
  transition: opacity 150ms ease, transform 150ms ease;
}

.wb-edge-bar--v {
  width: 4px;
  height: 36px;
}

.wb-edge-bar--h {
  width: 42px;
  height: 4px;
}

.overview-widget.is-editing:hover .wb-edge-bar,
.wb-resize-right:hover .wb-edge-bar,
.wb-resize-bottom:hover .wb-edge-bar,
.overview-widget.is-resizing .wb-edge-bar {
  opacity: 0.72;
}

.wb-resize-handle {
  right: 6px;
  bottom: 6px;
  display: grid;
  place-items: end;
  width: 22px;
  height: 22px;
  padding: 3px;
  border-radius: 6px;
  cursor: nwse-resize;
}

.wb-resize-grip {
  width: 11px;
  height: 11px;
  border-right: 2.5px solid var(--ui-primary);
  border-bottom: 2.5px solid var(--ui-primary);
  border-bottom-right-radius: 3px;
  opacity: 0.78;
  transition: opacity 140ms ease, transform 140ms ease;
}

.wb-resize-handle:hover .wb-resize-grip,
.overview-widget.is-resizing .wb-resize-grip {
  opacity: 1;
  transform: scale(1.14);
}
</style>
