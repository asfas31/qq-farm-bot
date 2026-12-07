import { ref } from 'vue'
import api, { getApiErrorMessage } from '@/api'
import { useToastStore } from '@/stores/toast'
import type { ClaimRecord, FreeClaimConfig } from '@/types/admin'
import type { AdminDomain } from './useCardKeys'

function defaultConfig(): FreeClaimConfig {
  return {
    enabled: true,
    days: 1,
    maxUses: 1,
    cooldownHours: 24,
    dailyLimit: 50,
    powDifficulty: 3,
    note: '免费领取',
    updatedAt: 0,
  }
}

/** 免费领取域：配置、领取记录、卡池补充。参数外置，不再写死 20 张 / 50 条。 */
export function useFreeClaimAdmin(onChanged?: (domains: AdminDomain[]) => Promise<void> | void) {
  const toast = useToastStore()

  const freeClaim = ref<FreeClaimConfig>(defaultConfig())
  const freeClaimSaving = ref(false)
  const generatingPool = ref(false)
  const claimRecords = ref<ClaimRecord[]>([])
  const showClaimRecords = ref(false)

  // 原实现写死：补池 20 张、记录 50 条。改为可调并由页面暴露给使用者。
  const poolCount = ref(20)
  const claimLimit = ref(50)

  async function loadFreeClaim(silent = false): Promise<void> {
    try {
      const res = await api.get('/api/admin/free-claim/config')
      if (res.data.ok)
        freeClaim.value = { ...freeClaim.value, ...(res.data.data || {}) }
      else if (!silent)
        toast.error(res.data.error || '加载免费领取配置失败')
    }
    catch (e: any) {
      if (!silent)
        toast.error(getApiErrorMessage(e, '加载免费领取配置失败'))
    }
  }

  async function saveFreeClaim(): Promise<void> {
    freeClaimSaving.value = true
    try {
      const cfg = freeClaim.value
      const res = await api.post('/api/admin/free-claim/config', {
        enabled: !!cfg.enabled,
        days: Math.min(3650, Math.max(1, Math.floor(Number(cfg.days) || 1))),
        maxUses: Math.min(100, Math.max(1, Math.floor(Number(cfg.maxUses) || 1))),
        cooldownHours: Math.max(0, Math.floor(Number(cfg.cooldownHours) || 0)),
        dailyLimit: Math.max(0, Math.floor(Number(cfg.dailyLimit) || 0)),
        powDifficulty: Math.max(0, Math.floor(Number(cfg.powDifficulty) || 0)),
        note: cfg.note,
      })
      if (res.data.ok) {
        freeClaim.value = { ...freeClaim.value, ...(res.data.data || {}) }
        toast.success(freeClaim.value.enabled ? '免费领取已开启' : '免费领取已关闭')
        await onChanged?.(['overview'])
      }
      else {
        toast.error(res.data.error || '保存失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '保存失败'))
    }
    finally {
      freeClaimSaving.value = false
    }
  }

  async function generateFreePool(): Promise<void> {
    generatingPool.value = true
    try {
      const cfg = freeClaim.value
      const res = await api.post('/api/admin/cardkeys', {
        count: Math.min(200, Math.max(1, Math.floor(Number(poolCount.value) || 20))),
        days: Math.min(3650, Math.max(1, Math.floor(Number(cfg.days) || 1))),
        maxUses: Math.min(100, Math.max(1, Math.floor(Number(cfg.maxUses) || 1))),
        note: cfg.note || '免费领取',
      })
      if (res.data.ok) {
        toast.success(`已补充 ${res.data.data?.length || 0} 张免费卡池卡密`)
        await onChanged?.(['keys', 'overview'])
      }
      else {
        toast.error(res.data.error || '补充失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '补充失败'))
    }
    finally {
      generatingPool.value = false
    }
  }

  async function toggleClaimRecords(): Promise<void> {
    if (showClaimRecords.value) {
      showClaimRecords.value = false
      return
    }
    try {
      const limit = Math.min(500, Math.max(1, Math.floor(Number(claimLimit.value) || 50)))
      const res = await api.get(`/api/admin/free-claim/claims?limit=${limit}`)
      if (res.data.ok) {
        claimRecords.value = res.data.data || []
        showClaimRecords.value = true
      }
      else {
        toast.error(res.data.error || '加载领取记录失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '加载领取记录失败'))
    }
  }

  return {
    freeClaim,
    freeClaimSaving,
    generatingPool,
    claimRecords,
    showClaimRecords,
    poolCount,
    claimLimit,
    loadFreeClaim,
    saveFreeClaim,
    generateFreePool,
    toggleClaimRecords,
  }
}
