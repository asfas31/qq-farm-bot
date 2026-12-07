import { computed, ref } from 'vue'
import api, { getApiErrorMessage } from '@/api'
import { useToastStore } from '@/stores/toast'
import type { CardKeyItem } from '@/types/admin'
import { CARD_KEY_STATUS_TEXT } from '@/types/admin'
import { copyText, exportCsv, timestampedName } from '@/utils/admin-format'
import { useCardKeySelection } from './useCardKeySelection'

export type AdminDomain = 'overview' | 'keys' | 'users' | 'freeClaim'

/**
 * 卡密域：列表、筛选、生成、批量操作、导出。
 * onChanged 只声明"哪些域失效"，由页面决定刷新范围，避免每个行操作都 refreshAll 拉四个接口。
 */
export function useCardKeys(onChanged?: (domains: AdminDomain[]) => Promise<void> | void) {
  const toast = useToastStore()

  const keys = ref<CardKeyItem[]>([])
  const loadingKeys = ref(false)
  const keyword = ref('')
  const statusFilter = ref('')
  const listExpanded = ref(false)

  // 生成与补充免费卡池拆成两个 loading，互不串线。
  const generatingKeys = ref(false)
  const generated = ref<CardKeyItem[]>([])
  const copiedAll = ref(false)

  const genDays = ref(30)
  const genCount = ref(5)
  const genMaxUses = ref(1)
  const genNote = ref('')

  // 批量操作按动作拆分 busy，避免复制/导出被无关请求阻塞。
  const bulkStatusBusy = ref(false)
  const bulkNoteBusy = ref(false)
  const bulkDeleteBusy = ref(false)

  const filteredKeys = computed(() => {
    const kw = keyword.value.trim().toLowerCase()
    return keys.value.filter((key) => {
      if (statusFilter.value && key.status !== statusFilter.value)
        return false
      if (!kw)
        return true
      return key.code.toLowerCase().includes(kw)
        || String(key.note || '').toLowerCase().includes(kw)
        || key.usedBy.some(item => String(item.username || '').toLowerCase().includes(kw))
    })
  })

  const selection = useCardKeySelection(keys, filteredKeys)

  async function loadKeys(silent = false): Promise<void> {
    loadingKeys.value = true
    try {
      const res = await api.get('/api/admin/cardkeys')
      if (res.data.ok)
        keys.value = res.data.data || []
      else if (!silent)
        toast.error(res.data.error || '加载卡密失败')
    }
    catch (e: any) {
      if (!silent)
        toast.error(getApiErrorMessage(e, '加载卡密失败'))
    }
    finally {
      loadingKeys.value = false
    }
  }

  async function generateKeys(): Promise<void> {
    const count = Math.min(200, Math.max(1, Math.floor(Number(genCount.value) || 1)))
    const days = Math.min(3650, Math.max(1, Math.floor(Number(genDays.value) || 30)))
    const maxUses = Math.min(100, Math.max(1, Math.floor(Number(genMaxUses.value) || 1)))
    generatingKeys.value = true
    try {
      const res = await api.post('/api/admin/cardkeys', { count, days, maxUses, note: genNote.value })
      if (res.data.ok) {
        generated.value = res.data.data || []
        toast.success(`已生成 ${generated.value.length} 张卡密`)
        await onChanged?.(['keys', 'overview'])
      }
      else {
        toast.error(res.data.error || '生成失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '生成失败'))
    }
    finally {
      generatingKeys.value = false
    }
  }

  async function copyGenerated(): Promise<void> {
    if (!generated.value.length)
      return
    const ok = await copyText(generated.value.map(key => `${key.code}  ${key.days}天`).join('\n'))
    if (ok) {
      copiedAll.value = true
      toast.success('已复制全部卡密')
      setTimeout(() => { copiedAll.value = false }, 1500)
    }
    else {
      toast.error('复制失败，请手动选择')
    }
  }

  async function copySelected(): Promise<void> {
    const list = selection.selectedKeys.value
    if (!list.length)
      return
    const ok = await copyText(list.map(key => key.code).join('\n'))
    toast[ok ? 'success' : 'error'](ok ? `已复制 ${list.length} 张卡密` : '复制失败，请手动选择')
  }

  /** 表格行内单张复制，替代模板里直接写 copyText(...).then(...) 的写法。 */
  async function copyKeyCode(key: CardKeyItem): Promise<void> {
    const ok = await copyText(key.code)
    toast[ok ? 'success' : 'error'](ok ? '已复制卡密' : '复制失败，请手动选择')
  }

  function exportSelected(): void {
    const list = selection.selectedKeys.value
    if (!list.length)
      return
    const header = ['卡密', '天数', '可用次数', '已用次数', '状态', '备注', '兑换用户', '创建时间']
    const rows = list.map(key => [
      key.code,
      `${key.days}`,
      `${key.maxUses}`,
      `${key.uses}`,
      key.status === 'expired' ? '已过期' : (CARD_KEY_STATUS_TEXT[key.status] || key.status),
      key.note || '',
      key.usedBy.map(item => item.username).join('、'),
      `${key.createdAt}`,
    ])
    exportCsv(timestampedName('cardkeys', 'csv'), header, rows)
    toast.success(`已导出 ${list.length} 张卡密`)
  }

  async function toggleKey(key: CardKeyItem): Promise<void> {
    const next = key.status === 'disabled' ? 'active' : 'disabled'
    bulkStatusBusy.value = true
    try {
      const res = await api.post(`/api/admin/cardkeys/${key.id}/status`, { status: next })
      if (res.data.ok)
        await onChanged?.(['keys', 'overview'])
      else
        toast.error(res.data.error || '操作失败')
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '操作失败'))
    }
    finally {
      bulkStatusBusy.value = false
    }
  }

  async function removeKey(key: CardKeyItem): Promise<void> {
    if (!window.confirm(`删除卡密 ${key.code}？此操作不可撤销。`))
      return
    bulkDeleteBusy.value = true
    try {
      const res = await api.delete(`/api/admin/cardkeys/${key.id}`)
      if (res.data.ok) {
        toast.success('已删除')
        selection.clearSelection()
        await onChanged?.(['keys', 'overview'])
      }
      else {
        toast.error(res.data.error || '删除失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '删除失败'))
    }
    finally {
      bulkDeleteBusy.value = false
    }
  }

  async function batchAction(action: 'enable' | 'disable' | 'delete'): Promise<void> {
    const ids = [...selection.selectedIds.value]
    if (!ids.length)
      return
    if (action === 'delete') {
      const usedCount = selection.selectedKeys.value.filter(key => key.uses > 0).length
      const disabledCount = selection.selectedKeys.value.filter(key => key.status === 'disabled').length
      const expiredCount = selection.selectedKeys.value.filter(key => key.status === 'expired').length
      const extra = [usedCount ? `${usedCount} 张已有兑换记录` : '', disabledCount ? `${disabledCount} 张已禁用` : '', expiredCount ? `${expiredCount} 张已过期` : ''].filter(Boolean).join('、')
      const tip = `删除选中的 ${ids.length} 张卡密？此操作不可撤销。${extra ? `其中 ${extra}。` : ''}`
      if (!window.confirm(tip))
        return
      bulkDeleteBusy.value = true
    }
    else {
      bulkStatusBusy.value = true
    }
    try {
      const res = await api.post('/api/admin/cardkeys/batch', { action, ids })
      if (res.data.ok) {
        const data = res.data.data || {}
        const parts: string[] = []
        if (action === 'delete')
          parts.push(`已删除 ${data.affected || 0} 张`)
        else
          parts.push(`${action === 'enable' ? '已启用' : '已禁用'} ${data.affected || 0} 张`)
        if (data.unchanged)
          parts.push(`${data.unchanged} 张状态未变`)
        if (Array.isArray(data.skipped) && data.skipped.length)
          parts.push(`${data.skipped.length} 张跳过（已用完或已过期）`)
        if (Array.isArray(data.missing) && data.missing.length)
          parts.push(`${data.missing.length} 张不存在`)
        toast.success(parts.join('，'))
        selection.clearSelection()
        await onChanged?.(['keys', 'overview'])
      }
      else {
        toast.error(res.data.error || '批量操作失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '批量操作失败'))
    }
    finally {
      bulkStatusBusy.value = false
      bulkDeleteBusy.value = false
    }
  }

  async function saveNote(ids: string[], note: string): Promise<boolean> {
    bulkNoteBusy.value = true
    try {
      const res = await api.post('/api/admin/cardkeys/batch', { action: 'note', ids, note })
      if (res.data.ok) {
        await onChanged?.(['keys'])
        return true
      }
      toast.error(res.data.error || '保存备注失败')
      return false
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '保存备注失败'))
      return false
    }
    finally {
      bulkNoteBusy.value = false
    }
  }

  async function applyBulkNote(): Promise<void> {
    const ids = [...selection.selectedIds.value]
    if (!ids.length)
      return
    if (!window.confirm(`把 ${ids.length} 张卡密的备注统一改为「${selection.bulkNote.value || '空'}」？`))
      return
    if (await saveNote(ids, selection.bulkNote.value))
      toast.success(`已更新 ${ids.length} 张卡密的备注`)
  }

  return {
    keys,
    loadingKeys,
    keyword,
    statusFilter,
    listExpanded,
    filteredKeys,
    genDays,
    genCount,
    genMaxUses,
    genNote,
    generatingKeys,
    generated,
    copiedAll,
    bulkStatusBusy,
    bulkNoteBusy,
    bulkDeleteBusy,
    ...selection,
    loadKeys,
    generateKeys,
    copyGenerated,
    copySelected,
    copyKeyCode,
    exportSelected,
    toggleKey,
    removeKey,
    batchAction,
    saveNote,
    applyBulkNote,
  }
}
