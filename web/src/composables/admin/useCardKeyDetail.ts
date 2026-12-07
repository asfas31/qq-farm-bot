import type { Ref } from 'vue'
import { computed, ref, watch } from 'vue'
import type { CardKeyItem } from '@/types/admin'
import { CARD_KEY_STATUS_TEXT } from '@/types/admin'
import { copyText } from '@/utils/admin-format'
import { useToastStore } from '@/stores/toast'

interface DetailActions {
  toggleKey: (key: CardKeyItem) => Promise<void>
  removeKey: (key: CardKeyItem) => Promise<void>
  saveNote: (ids: string[], note: string) => Promise<boolean>
}

/** 卡密详情抽屉：翻页、备注草稿、复制、行操作。备注有脏检查，避免刷新后静默丢失。 */
export function useCardKeyDetail(
  keys: Ref<CardKeyItem[]>,
  filteredKeys: Ref<CardKeyItem[]>,
  actions: DetailActions,
) {
  const toast = useToastStore()
  const detailId = ref('')
  const detailNote = ref('')
  const detailBusy = ref(false)

  const detailKey = computed(() => keys.value.find(key => key.id === detailId.value) || null)
  const detailOpen = computed(() => Boolean(detailKey.value))
  const detailStatusText = computed(() => {
    const key = detailKey.value
    return key ? (CARD_KEY_STATUS_TEXT[key.status] || key.status) : ''
  })
  const detailUsagePercent = computed(() => {
    const key = detailKey.value
    if (!key || !key.maxUses)
      return 0
    return Math.min(100, Math.round((key.uses / key.maxUses) * 100))
  })
  const detailIndex = computed(() => filteredKeys.value.findIndex(key => key.id === detailId.value))

  const detailDirty = ref(false)

  function openDetail(key: CardKeyItem): void {
    detailId.value = key.id
    detailNote.value = key.note || ''
    detailDirty.value = false
  }

  /** 在筛选结果里循环翻页；有未保存备注时先放弃草稿，且给出明确提示由调用方决定。 */
  function stepDetail(delta: number): boolean {
    const list = filteredKeys.value
    if (list.length < 2 || detailIndex.value < 0)
      return false
    if (detailDirty.value && !window.confirm('当前备注尚未保存，切换后草稿会丢失。继续？'))
      return false
    const next = list[(detailIndex.value + delta + list.length) % list.length]
    if (next)
      openDetail(next)
    return true
  }

  function closeDetail(): boolean {
    if (detailDirty.value && !window.confirm('当前备注尚未保存，关闭后草稿会丢失。继续？'))
      return false
    detailId.value = ''
    detailNote.value = ''
    detailDirty.value = false
    return true
  }

  function onNoteInput(): void {
    const key = detailKey.value
    detailDirty.value = !!key && detailNote.value !== (key.note || '')
  }

  async function copyDetailCode(): Promise<void> {
    const key = detailKey.value
    if (!key)
      return
    const ok = await copyText(key.code)
    if (ok)
      toastSuccess('已复制卡密')
    else
      toastError('复制失败，请手动选择')
  }

  async function copyDetailUsers(): Promise<void> {
    const key = detailKey.value
    if (!key || !key.usedBy.length)
      return
    const ok = await copyText(key.usedBy.map(item => item.username).join('\n'))
    if (ok)
      toastSuccess(`已复制 ${key.usedBy.length} 个兑换用户`)
    else
      toastError('复制失败，请手动选择')
  }

  async function saveDetailNote(): Promise<void> {
    const key = detailKey.value
    if (!key)
      return
    detailBusy.value = true
    try {
      if (await actions.saveNote([key.id], detailNote.value)) {
        detailDirty.value = false
        toastSuccess('备注已保存')
      }
    }
    finally {
      detailBusy.value = false
    }
  }

  function toggleDetailStatus(): void {
    const key = detailKey.value
    if (key)
      void actions.toggleKey(key)
  }

  function removeDetailKey(): void {
    const key = detailKey.value
    if (key)
      void actions.removeKey(key)
  }

  function handleDetailKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && detailId.value && !detailBusy.value)
      closeDetail()
  }

  // 抽屉打开时锁背景滚动；组件卸载时由页面统一恢复。
  watch(detailOpen, (open) => {
    if (typeof document === 'undefined')
      return
    document.body.style.overflow = open ? 'hidden' : ''
  })

  // key 被删除或刷新后消失时收起抽屉，但若备注脏则保留 id 以便用户确认。
  watch(detailKey, (key) => {
    if (!key && detailId.value && !detailDirty.value)
      detailId.value = ''
  })

  function toastSuccess(message: string): void {
    toast.success(message)
  }
  function toastError(message: string): void {
    toast.error(message)
  }

  return {
    detailId,
    detailNote,
    detailBusy,
    detailDirty,
    detailKey,
    detailOpen,
    detailStatusText,
    detailUsagePercent,
    detailIndex,
    openDetail,
    stepDetail,
    closeDetail,
    onNoteInput,
    copyDetailCode,
    copyDetailUsers,
    saveDetailNote,
    toggleDetailStatus,
    removeDetailKey,
    handleDetailKeydown,
  }
}
