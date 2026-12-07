import { ref } from 'vue'
import api, { getApiErrorMessage } from '@/api'
import { useToastStore } from '@/stores/toast'
import type { OverviewData } from '@/types/admin'

function emptyOverview(): OverviewData {
  return {
    cardkeys: { total: 0, active: 0, used: 0, disabled: 0, expired: 0, registers: 0 },
    users: { total: 0, active: 0, expired: 0, disabled: 0 },
    freeClaim: { total: 0, today: 0, lastClaimAt: 0, poolAvailable: 0 },
  }
}

/** 概览统计独立成域：行操作不再顺带重拉它，只有概览相关变更或手动刷新才更新。 */
export function useAdminOverview() {
  const toast = useToastStore()
  const overview = ref<OverviewData>(emptyOverview())
  const loadingOverview = ref(false)
  const overviewError = ref('')

  async function loadOverview(silent = false): Promise<void> {
    loadingOverview.value = true
    try {
      const res = await api.get('/api/admin/overview')
      if (res.data.ok) {
        overview.value = { ...emptyOverview(), ...(res.data.data || {}) } as OverviewData
        overviewError.value = ''
      }
      else if (!silent) {
        overviewError.value = res.data.error || '加载概览失败'
        toast.error(overviewError.value)
      }
    }
    catch (e: any) {
      overviewError.value = getApiErrorMessage(e, '加载概览失败')
      // 概览失败不再静默吞错，否则统计卡会一直挂旧值且用户毫不知情。
      if (!silent)
        toast.error(overviewError.value)
    }
    finally {
      loadingOverview.value = false
    }
  }

  return { overview, loadingOverview, overviewError, loadOverview }
}
