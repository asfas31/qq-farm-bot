import type { Ref } from 'vue'
import { computed, ref, watch } from 'vue'

export type OverviewSpan = number

export interface OverviewWidgetDef {
  id: string
  label: string
  desc?: string
  icon?: string
  iconImg?: string
  defaultSpan: OverviewSpan
  defaultVisible: boolean
}

export interface OverviewWidgetState {
  id: string
  span: OverviewSpan
  height?: number | null
  visible: boolean
}

export const MIN_SPAN = 4
export const MAX_SPAN = 12
export const MIN_WIDGET_HEIGHT = 180
export const MAX_WIDGET_HEIGHT = 760
export const ALLOWED_SPANS: readonly number[] = [4, 5, 6, 7, 8, 9, 10, 11, 12]
export const QUICK_SPANS: readonly number[] = [6, 8, 12]

const STORAGE_PREFIX = 'overview_layout_v7_'

export function normalizeSpan(value: unknown, fallback: OverviewSpan): OverviewSpan {
  const n = Math.round(Number(value))
  if (Number.isFinite(n) && n >= MIN_SPAN && n <= MAX_SPAN)
    return n
  if (Number.isFinite(n) && n > 0)
    return Math.min(MAX_SPAN, Math.max(MIN_SPAN, n))
  return fallback
}

export function normalizeHeight(value: unknown): number | null {
  if (value === null || value === undefined || value === '')
    return null
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n <= 0)
    return null
  return Math.min(MAX_WIDGET_HEIGHT, Math.max(MIN_WIDGET_HEIGHT, Math.round(n / 10) * 10))
}

export function buildDefaultLayout(definitions: readonly OverviewWidgetDef[]): OverviewWidgetState[] {
  return definitions.map(def => ({
    id: def.id,
    span: def.defaultSpan,
    height: null,
    visible: def.defaultVisible,
  }))
}

export function sanitizeStoredLayout(
  raw: unknown,
  definitions: readonly OverviewWidgetDef[],
): OverviewWidgetState[] {
  const defMap = new Map(definitions.map(d => [d.id, d]))
  const result: OverviewWidgetState[] = []
  const seen = new Set<string>()

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object')
        continue
      const item = entry as Record<string, unknown>
      const id = typeof item.id === 'string' ? item.id : ''
      const def = defMap.get(id)
      if (!def || seen.has(id))
        continue
      seen.add(id)
      result.push({
        id,
        span: normalizeSpan(item.span, def.defaultSpan),
        height: normalizeHeight(item.height),
        visible: typeof item.visible === 'boolean' ? item.visible : def.defaultVisible,
      })
    }
  }

  for (const def of definitions) {
    if (!seen.has(def.id)) {
      result.push({
        id: def.id,
        span: def.defaultSpan,
        height: null,
        visible: def.defaultVisible,
      })
    }
  }

  return result
}

function readStorage(key: string): unknown {
  try {
    if (typeof localStorage === 'undefined')
      return null
    const text = localStorage.getItem(key)
    if (!text)
      return null
    return JSON.parse(text)
  }
  catch {
    return null
  }
}

function writeStorage(key: string, value: OverviewWidgetState[]) {
  try {
    if (typeof localStorage === 'undefined')
      return
    localStorage.setItem(key, JSON.stringify(value))
  }
  catch {
    // Ignore quota or storage restriction failures.
  }
}

const sharedLayouts = new Map<string, {
  editing: Ref<boolean>
  drawerOpen: Ref<boolean>
  items: Ref<OverviewWidgetState[]>
}>()

export function useOverviewLayout(space: 'farm' | 'ranch' | 'restaurant', definitions: readonly OverviewWidgetDef[]) {
  const storageKey = `${STORAGE_PREFIX}${space}`
  let entry = sharedLayouts.get(space)
  if (!entry) {
    const items = ref<OverviewWidgetState[]>(sanitizeStoredLayout(readStorage(storageKey), definitions))
    watch(items, (next) => {
      writeStorage(storageKey, next)
    }, { deep: true })
    entry = {
      editing: ref(false),
      drawerOpen: ref(false),
      items,
    }
    sharedLayouts.set(space, entry)
  }
  const { editing, drawerOpen, items } = entry
  const defMap = new Map(definitions.map(d => [d.id, d]))

  const visibleItems = computed(() => items.value.filter(i => i.visible))
  const hiddenItems = computed(() =>
    items.value
      .filter(i => !i.visible)
      .map(i => ({ ...i, label: defMap.get(i.id)?.label || i.id })),
  )

  const drawerItems = computed(() =>
    items.value.map(i => ({
      ...i,
      height: normalizeHeight(i.height),
      label: defMap.get(i.id)?.label || i.id,
      desc: defMap.get(i.id)?.desc || '',
      icon: defMap.get(i.id)?.icon || 'i-carbon-grid',
      iconImg: defMap.get(i.id)?.iconImg || '',
    })),
  )

  function labelOf(id: string) {
    return defMap.get(id)?.label || id
  }

  function descOf(id: string) {
    return defMap.get(id)?.desc || ''
  }

  function iconOf(id: string) {
    return defMap.get(id)?.icon || 'i-carbon-grid'
  }

  function moveVisible(id: string, delta: -1 | 1) {
    const visibleIds = items.value.filter(i => i.visible).map(i => i.id)
    const vIdx = visibleIds.indexOf(id)
    const targetVIdx = vIdx + delta
    if (vIdx < 0 || targetVIdx < 0 || targetVIdx >= visibleIds.length)
      return
    reorderWidget(id, visibleIds[targetVIdx]!)
  }

  function moveItem(id: string, delta: -1 | 1) {
    const idx = items.value.findIndex(i => i.id === id)
    const nextIdx = idx + delta
    if (idx < 0 || nextIdx < 0 || nextIdx >= items.value.length)
      return
    reorderWidget(id, items.value[nextIdx]!.id)
  }

  function reorderWidget(fromId: string, toId: string) {
    if (!fromId || !toId || fromId === toId)
      return
    const list = [...items.value]
    const fromIdx = list.findIndex(i => i.id === fromId)
    const toIdx = list.findIndex(i => i.id === toId)
    if (fromIdx < 0 || toIdx < 0)
      return
    const [moved] = list.splice(fromIdx, 1)
    if (!moved)
      return
    list.splice(toIdx, 0, moved)
    items.value = list
  }

  function setWidgetSpan(id: string, span: OverviewSpan) {
    const def = defMap.get(id)
    if (!def)
      return
    items.value = items.value.map(i => i.id === id ? { ...i, span: normalizeSpan(span, def.defaultSpan) } : i)
  }

  function setWidgetHeight(id: string, height: number | null) {
    const normalized = normalizeHeight(height)
    items.value = items.value.map(i => i.id === id ? { ...i, height: normalized } : i)
  }

  function setWidgetSize(id: string, span: OverviewSpan, height: number | null) {
    const def = defMap.get(id)
    if (!def)
      return
    items.value = items.value.map(i => i.id === id ? { ...i, span: normalizeSpan(span, def.defaultSpan), height: normalizeHeight(height) } : i)
  }

  function setWidgetVisible(id: string, visible: boolean) {
    items.value = items.value.map(i => i.id === id ? { ...i, visible } : i)
  }

  function resetLayout() {
    items.value = buildDefaultLayout(definitions)
  }

  function toggleEditing() {
    editing.value = !editing.value
  }

  function openDrawer() {
    drawerOpen.value = true
  }

  function startDragMode() {
    drawerOpen.value = false
    editing.value = true
  }

  return {
    editing,
    drawerOpen,
    items,
    visibleItems,
    hiddenItems,
    drawerItems,
    labelOf,
    descOf,
    iconOf,
    moveVisible,
    moveItem,
    reorderWidget,
    setWidgetSpan,
    setWidgetHeight,
    setWidgetSize,
    setWidgetVisible,
    resetLayout,
    toggleEditing,
    openDrawer,
    startDragMode,
  }
}
