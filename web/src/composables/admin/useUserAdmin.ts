import { computed, ref } from 'vue'
import api, { getApiErrorMessage } from '@/api'
import { useToastStore } from '@/stores/toast'
import type { UserItem } from '@/types/admin'
import { copyText } from '@/utils/admin-format'
import type { AdminDomain } from './useCardKeys'

/** 用户域：列表、搜索、直接建号、续期/启停/重置密码/删除。刷新只失效用户域。 */
export function useUserAdmin(onChanged?: (domains: AdminDomain[]) => Promise<void> | void) {
  const toast = useToastStore()

  const users = ref<UserItem[]>([])
  const loadingUsers = ref(false)
  const userKeyword = ref('')
  const userEnabledFilter = ref('')
  const userSort = ref<'createdAt' | 'expiresAt' | 'username'>('createdAt')

  const newUsername = ref('')
  const newPassword = ref('')
  const newDays = ref(30)
  const creatingUser = ref(false)
  const revealedPassword = ref('')

  const filteredUsers = computed(() => {
    const kw = userKeyword.value.trim().toLowerCase()
    const list = users.value.filter((user) => {
      if (userEnabledFilter.value === 'enabled' && !user.enabled)
        return false
      if (userEnabledFilter.value === 'disabled' && user.enabled)
        return false
      if (!kw)
        return true
      return String(user.username || '').toLowerCase().includes(kw)
        || String(user.note || '').toLowerCase().includes(kw)
    })
    return list.slice().sort((a, b) => {
      if (userSort.value === 'username')
        return String(a.username).localeCompare(String(b.username))
      if (userSort.value === 'expiresAt')
        return Number(b.expiresAt || 0) - Number(a.expiresAt || 0)
      return Number(b.createdAt || 0) - Number(a.createdAt || 0)
    })
  })

  async function loadUsers(silent = false): Promise<void> {
    loadingUsers.value = true
    try {
      const res = await api.get('/api/admin/users')
      if (res.data.ok)
        users.value = res.data.data || []
      else if (!silent)
        toast.error(res.data.error || '加载用户失败')
    }
    catch (e: any) {
      if (!silent)
        toast.error(getApiErrorMessage(e, '加载用户失败'))
    }
    finally {
      loadingUsers.value = false
    }
  }

  /** 与后端 validatePasswordStrength 保持一致：6-128 位且至少两类字符。 */
  function validatePassword(value: string): string {
    const pwd = String(value || '')
    if (pwd.length < 6)
      return '密码至少 6 位'
    if (pwd.length > 128)
      return '密码不能超过 128 位'
    let kinds = 0
    if (/[a-z]/.test(pwd)) kinds++
    if (/[A-Z]/.test(pwd)) kinds++
    if (/\d/.test(pwd)) kinds++
    if (/[^a-zA-Z\d]/.test(pwd)) kinds++
    if (kinds < 2)
      return '密码需包含大写字母、小写字母、数字、特殊符号中的至少两类'
    return ''
  }

  async function createUser(): Promise<void> {
    const username = newUsername.value.trim()
    if (!/^\w{3,32}$/.test(username)) {
      toast.error('用户名需为 3-32 位字母、数字或下划线')
      return
    }
    const passwordError = validatePassword(newPassword.value)
    if (passwordError) {
      toast.error(passwordError)
      return
    }
    creatingUser.value = true
    try {
      const res = await api.post('/api/admin/users', {
        username,
        password: newPassword.value,
        days: Math.min(3650, Math.max(1, Math.floor(Number(newDays.value) || 30))),
      })
      if (res.data.ok) {
        toast.success('用户已创建')
        newUsername.value = ''
        newPassword.value = ''
        await onChanged?.(['users', 'overview'])
      }
      else {
        toast.error(res.data.error || '创建失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '创建失败'))
    }
    finally {
      creatingUser.value = false
    }
  }

  async function extendUser(user: UserItem, days: number): Promise<void> {
    const value = Math.min(3650, Math.max(1, Math.floor(Number(days) || 30)))
    try {
      const res = await api.post(`/api/admin/users/${user.id}/extend`, { days: value })
      if (res.data.ok) {
        toast.success(`${user.username} 已续期 ${value} 天`)
        await onChanged?.(['users'])
      }
      else {
        toast.error(res.data.error || '续期失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '续期失败'))
    }
  }

  async function toggleUser(user: UserItem): Promise<void> {
    try {
      const res = await api.post(`/api/admin/users/${user.id}/status`, { enabled: !user.enabled })
      if (res.data.ok) {
        toast.success(user.enabled ? '已禁用' : '已启用')
        await onChanged?.(['users'])
      }
      else {
        toast.error(res.data.error || '操作失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '操作失败'))
    }
  }

  async function resetPassword(user: UserItem): Promise<void> {
    if (!window.confirm(`重置 ${user.username} 的密码？旧密码将立即失效。`))
      return
    try {
      const res = await api.post(`/api/admin/users/${user.id}/reset-password`, {})
      if (res.data.ok) {
        const password = String(res.data.data?.password || '')
        revealedPassword.value = password ? `${user.username} 的新密码：${password}` : `${user.username} 的密码已重置`
        const copied = password ? await copyText(password) : false
        // 复制失败不能报成功，明文仍展示在页面让用户手动复制。
        toast[copied ? 'success' : 'warning'](copied ? '已重置并复制新密码' : '已重置，请手动复制页面显示的密码')
        await onChanged?.(['users'])
      }
      else {
        toast.error(res.data.error || '重置失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '重置失败'))
    }
  }

  async function removeUser(user: UserItem): Promise<void> {
    if (!window.confirm(`删除用户 ${user.username}？其名下 ${user.accountCount} 个账号会保留，但不再归属该用户。`))
      return
    try {
      const res = await api.delete(`/api/admin/users/${user.id}`)
      if (res.data.ok) {
        toast.success('已删除用户')
        await onChanged?.(['users', 'overview'])
      }
      else {
        toast.error(res.data.error || '删除失败')
      }
    }
    catch (e: any) {
      toast.error(getApiErrorMessage(e, '删除失败'))
    }
  }

  return {
    users,
    loadingUsers,
    userKeyword,
    userEnabledFilter,
    userSort,
    filteredUsers,
    newUsername,
    newPassword,
    newDays,
    creatingUser,
    revealedPassword,
    loadUsers,
    createUser,
    extendUser,
    toggleUser,
    resetPassword,
    removeUser,
  }
}
