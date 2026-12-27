import { StorageSerializers, useStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed } from 'vue'
import api from '@/api'

export interface UserInfo {
  id?: string
  username: string
  role: 'admin' | 'user'
  expiresAt?: number
  enabled?: boolean
  avatar?: string
}

export const useUserStore = defineStore('user', () => {
  const token = useStorage('admin_token', '')
  // user_info 是对象，显式用 object 序列化器：初值 null 时 vueuse 默认选 any 序列化器，
  // 写入会变成 String(obj)="[object Object]"，router 守卫读 role 永远是 undefined（ADMIN 菜单点了没反应）。
  try {
    const raw = localStorage.getItem('user_info')
    if (raw && raw.charAt(0) !== '{')
      localStorage.removeItem('user_info')
  }
  catch {}
  const userInfo = useStorage<UserInfo | null>('user_info', null, undefined, { serializer: StorageSerializers.object })
  const isLoggedIn = computed(() => !!token.value)
  const isAdmin = computed(() => userInfo.value?.role === 'admin')
  const username = computed(() => userInfo.value?.username || '')
  const avatar = computed(() => userInfo.value?.avatar || '')
  const expiresAt = computed(() => Number(userInfo.value?.expiresAt || 0))
  const isExpired = computed(() => !!expiresAt.value && expiresAt.value <= Date.now())

  /** 登录/注册成功后写入本地凭证与用户信息 */
  function applyLogin(data: any) {
    token.value = data.token
    if (data.role === 'admin') {
      userInfo.value = { username: data.user?.username || 'admin', role: 'admin' }
    }
    else {
      userInfo.value = {
        id: data.user?.id,
        username: data.user?.username || '',
        role: 'user',
        expiresAt: Number(data.expiresAt || data.user?.expiresAt || 0),
        enabled: true,
      }
    }
  }

  async function fetchUserInfo() {
    try {
      const { data } = await api.get('/api/user/me')
      if (data?.ok && data.data) {
        userInfo.value = { ...(userInfo.value || {}), ...data.data, role: data.data.role || 'user' } as UserInfo
      }
      return data
    }
    catch {
      return { ok: false }
    }
  }

  /** 退出登录：通知后端使当前 token 失效，再清空本地凭证并回到登录页。 */
  async function logout() {
    try {
      await api.post('/api/logout')
    }
    catch {
      // 网络异常也要清掉本地凭证，否则用户会被卡在已失效会话里。
    }
    finally {
      token.value = ''
      userInfo.value = null
    }
  }

  return {
    token,
    userInfo,
    isLoggedIn,
    isAdmin,
    username,
    avatar,
    expiresAt,
    isExpired,
    applyLogin,
    fetchUserInfo,
    logout,
  }
})
