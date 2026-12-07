import type { Ref } from 'vue'
import { computed, ref, watch } from 'vue'
import type { CardKeyItem } from '@/types/admin'

/**
 * 卡密批量选择。选择域始终限定在当前筛选结果内：
 * 切换搜索/状态筛选后，被筛掉的卡密会从选中集合剔除，避免批量删除误伤不可见数据。
 */
export function useCardKeySelection(
  keys: Ref<CardKeyItem[]>,
  filteredKeys: Ref<CardKeyItem[]>,
) {
  const selectedIds = ref<Set<string>>(new Set())
  const bulkNote = ref('')

  const selectedKeys = computed(() => keys.value.filter(key => selectedIds.value.has(key.id)))

  const selectedStats = computed(() => {
    let active = 0
    let disabled = 0
    let dead = 0
    let daysTotal = 0
    for (const key of selectedKeys.value) {
      if (key.status === 'active')
        active++
      else if (key.status === 'disabled')
        disabled++
      else
        dead++
      daysTotal += Number(key.days) || 0
    }
    return { active, disabled, dead, daysTotal }
  })

  const allFilteredSelected = computed(() =>
    filteredKeys.value.length > 0 && filteredKeys.value.every(key => selectedIds.value.has(key.id)),
  )
  const someFilteredSelected = computed(() =>
    !allFilteredSelected.value && filteredKeys.value.some(key => selectedIds.value.has(key.id)),
  )

  function replaceSelection(next: Set<string>): void {
    selectedIds.value = next
  }

  function pruneSelection(available: CardKeyItem[]): void {
    const exist = new Set(available.map(key => key.id))
    const next = new Set([...selectedIds.value].filter(id => exist.has(id)))
    if (next.size !== selectedIds.value.size)
      replaceSelection(next)
  }

  function isSelected(id: string): boolean {
    return selectedIds.value.has(id)
  }

  function toggleSelect(key: CardKeyItem): void {
    const next = new Set(selectedIds.value)
    if (next.has(key.id))
      next.delete(key.id)
    else
      next.add(key.id)
    replaceSelection(next)
  }

  function toggleSelectAllFiltered(): void {
    const next = new Set(selectedIds.value)
    if (allFilteredSelected.value) {
      for (const key of filteredKeys.value)
        next.delete(key.id)
    }
    else {
      for (const key of filteredKeys.value)
        next.add(key.id)
    }
    replaceSelection(next)
  }

  function invertSelection(): void {
    const next = new Set(selectedIds.value)
    for (const key of filteredKeys.value) {
      if (next.has(key.id))
        next.delete(key.id)
      else
        next.add(key.id)
    }
    replaceSelection(next)
  }

  function clearSelection(): void {
    replaceSelection(new Set())
  }

  // 筛选条件变化时收紧选择域；数据刷新后剔除已删除的 id。
  watch(filteredKeys, list => pruneSelection(list))
  watch(keys, list => pruneSelection(list))

  return {
    selectedIds,
    bulkNote,
    selectedKeys,
    selectedStats,
    allFilteredSelected,
    someFilteredSelected,
    isSelected,
    toggleSelect,
    toggleSelectAllFiltered,
    invertSelection,
    clearSelection,
    pruneSelection,
  }
}
