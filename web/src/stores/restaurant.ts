import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import api, { getApiErrorMessage } from '@/api'

export type RestaurantPageKey = 'overview' | 'recipes' | 'staff' | 'build' | 'study' | 'events' | 'mall' | 'items' | 'tasks'

interface RestaurantStaticCatalog {
  dishes: Map<number, { icon: string, name: string, type: string, cuisineName: string, level: number, sell: number, exp: number, cookSec: number, candidates: number[] }>
  ingredients: Map<number, { icon: string, name: string, typeName: string }>
  furniture: Map<number, { icon: string, name: string, type: string, score: number }>
  cuisines: Map<number, { banner: string, name: string, desc: string, recommendNames: string[] }>
  currencies: Map<number, { icon: string, name: string }>
  props: Map<number, { icon: string, name: string, desc: string }>
}

const staticCatalog = shallowRef<RestaurantStaticCatalog | null>(null)
let staticCatalogPromise: Promise<RestaurantStaticCatalog | null> | null = null

export async function ensureRestaurantStaticCatalog(): Promise<RestaurantStaticCatalog | null> {
  if (staticCatalog.value)
    return staticCatalog.value
  if (staticCatalogPromise)
    return staticCatalogPromise
  staticCatalogPromise = (async () => {
    try {
      const res = await fetch('/rst-assets/restaurant.json')
      if (!res.ok)
        return null
      const json = await res.json()
      const dishes = new Map<number, any>()
      for (const row of json.dishes || [])
        dishes.set(Number(row.id), row)
      const ingredients = new Map<number, any>()
      for (const row of json.ingredients || [])
        ingredients.set(Number(row.id), row)
      const furniture = new Map<number, any>()
      for (const row of json.furniture || [])
        furniture.set(Number(row.id), row)
      const cuisines = new Map<number, any>()
      for (const row of json.cuisines || [])
        cuisines.set(Number(row.id), row)
      const currencies = new Map<number, any>()
      for (const row of json.currencies || [])
        currencies.set(Number(row.id), row)
      const props = new Map<number, any>()
      for (const row of [...(json.takeout || []), ...(json.props || [])])
        props.set(Number(row.id), row)
      staticCatalog.value = { dishes, ingredients, furniture, cuisines, currencies, props }
      return staticCatalog.value
    }
    catch {
      return null
    }
    finally {
      staticCatalogPromise = null
    }
  })()
  return staticCatalogPromise
}

export function normalizeAssetUrl(path?: string | null): string {
  if (!path)
    return ''
  const raw = String(path || '').replace(/^restaurant\//, 'rst-assets/')
  return raw.startsWith('/') || raw.startsWith('http') ? raw : `/${raw}`
}

export const useRestaurantStore = defineStore('restaurant', () => {
  const accountId = ref('')
  const pages = reactive<Partial<Record<RestaurantPageKey, any>>>({})
  const loadingPages = reactive<Partial<Record<RestaurantPageKey, boolean>>>({})
  const errors = reactive<Partial<Record<RestaurantPageKey, string>>>({})
  const errorCodes = reactive<Partial<Record<RestaurantPageKey, string>>>({})
  const busy = ref(false)
  const requestSeq: Partial<Record<RestaurantPageKey, number>> = {}

  const catalog = computed(() => staticCatalog.value)

  function clear() {
    for (const key of Object.keys(pages) as RestaurantPageKey[])
      delete pages[key]
    for (const key of Object.keys(loadingPages) as RestaurantPageKey[])
      delete loadingPages[key]
    for (const key of Object.keys(errors) as RestaurantPageKey[])
      delete errors[key]
    for (const key of Object.keys(errorCodes) as RestaurantPageKey[])
      delete errorCodes[key]
  }

  function syncAccount(nextId: string) {
    const normalized = String(nextId || '').trim()
    if (normalized !== accountId.value) {
      accountId.value = normalized
      clear()
    }
  }

  async function loadPage(targetAccountId: string, page: RestaurantPageKey, options?: { silent?: boolean }) {
    const id = String(targetAccountId || '').trim()
    syncAccount(id)
    void ensureRestaurantStaticCatalog()
    if (!id) {
      errors[page] = ''
      errorCodes[page] = ''
      return null
    }
    const seq = (requestSeq[page] || 0) + 1
    requestSeq[page] = seq
    if (!options?.silent)
      loadingPages[page] = true
    errors[page] = ''
    errorCodes[page] = ''
    try {
      const { data } = await api.get('/api/restaurant/page', {
        params: { page },
        headers: { 'x-account-id': id },
        skipErrorToast: true,
      } as any)
      if (accountId.value !== id || requestSeq[page] !== seq)
        return null
      if (!data?.ok) {
        const msg = getApiErrorMessage(data, '餐厅数据读取失败')
        errors[page] = msg
        errorCodes[page] = String(data?.code || '')
        return null
      }
      pages[page] = data.data
      return data.data
    }
    catch (cause: any) {
      if (accountId.value !== id || requestSeq[page] !== seq)
        return null
      errors[page] = getApiErrorMessage(cause, '餐厅数据读取失败')
      errorCodes[page] = String(cause?.response?.data?.code || cause?.code || '')
      return null
    }
    finally {
      if (accountId.value === id && requestSeq[page] === seq)
        loadingPages[page] = false
    }
  }

  /** 轻量刷新在桌订单：只请求单次 GetRestaurant，不重拉整套概览，供页面低频轮询使用。 */
  async function loadOrders(targetAccountId: string): Promise<{ ok: boolean, error?: string }> {
    const id = String(targetAccountId || '').trim()
    if (!id)
      return { ok: false, error: '缺少账号' }
    try {
      const { data } = await api.get('/api/restaurant/orders', {
        headers: { 'x-account-id': id },
        skipErrorToast: true,
      } as any)
      if (accountId.value !== id)
        return { ok: false }
      if (!data?.ok) {
        return { ok: false, error: getApiErrorMessage(data, '订单刷新失败') }
      }
      const page = pages.overview
      const payload = data.data || {}
      if (page && typeof page === 'object') {
        pages.overview = {
          ...page,
          status: payload.status ?? page.status,
          serverTime: payload.serverTime ?? page.serverTime,
          sceneHold: payload.sceneHold || page.sceneHold,
          restaurant: page.restaurant ? { ...page.restaurant, open_orders: payload.open_orders || [] } : page.restaurant,
        }
      }
      return { ok: true }
    }
    catch (cause: any) {
      return { ok: false, error: getApiErrorMessage(cause, '订单刷新失败') }
    }
  }

  async function runAction(
    targetAccountId: string,
    action: string,
    input: Record<string, any> = {},
    refreshPages: RestaurantPageKey[] = [],
  ): Promise<{ ok: boolean, data?: any, error?: string }> {
    const id = String(targetAccountId || '').trim()
    if (!id)
      return { ok: false, error: '请先选择账号' }
    busy.value = true
    try {
      const { data } = await api.post('/api/restaurant/action', { action, input }, {
        headers: { 'x-account-id': id },
        skipErrorToast: true,
      } as any)
      if (!data?.ok) {
        return { ok: false, error: getApiErrorMessage(data, '操作失败') }
      }
      if (refreshPages.length) {
        await Promise.all(refreshPages.map(p => loadPage(id, p, { silent: true })))
      }
      return { ok: true, data: data.data }
    }
    catch (cause: any) {
      return { ok: false, error: getApiErrorMessage(cause, '操作失败') }
    }
    finally {
      busy.value = false
    }
  }

  async function claimEvents(
    targetAccountId: string,
    refreshPages: RestaurantPageKey[] = ['events', 'overview'],
  ): Promise<{ ok: boolean, claimed: number, error?: string }> {
    const id = String(targetAccountId || '').trim()
    if (!id)
      return { ok: false, claimed: 0, error: '请先选择账号' }
    busy.value = true
    try {
      const { data } = await api.post('/api/restaurant/events/claim', {}, {
        headers: { 'x-account-id': id },
        skipErrorToast: true,
      } as any)
      if (!data?.ok) {
        return { ok: false, claimed: 0, error: getApiErrorMessage(data, '活动领奖失败') }
      }
      if (refreshPages.length) {
        await Promise.all(refreshPages.map(p => loadPage(id, p, { silent: true })))
      }
      return { ok: true, claimed: Number(data?.data?.claimed || 0) }
    }
    catch (cause: any) {
      return { ok: false, claimed: 0, error: getApiErrorMessage(cause, '活动领奖失败') }
    }
    finally {
      busy.value = false
    }
  }

  function dishIcon(dishId: number): string {
    return normalizeAssetUrl(staticCatalog.value?.dishes.get(Number(dishId))?.icon)
  }

  function furnitureIcon(furnitureId: number): string {
    return normalizeAssetUrl(staticCatalog.value?.furniture.get(Number(furnitureId))?.icon)
  }

  function cuisineBanner(cuisineId: number): string {
    return normalizeAssetUrl(staticCatalog.value?.cuisines.get(Number(cuisineId))?.banner)
  }

  function currencyIcon(currencyId: number): string {
    const fromCatalog = staticCatalog.value?.currencies.get(Number(currencyId))?.icon
    if (fromCatalog)
      return normalizeAssetUrl(fromCatalog)
    if (currencyId === 1001 || currencyId === 1002 || currencyId === 1005)
      return `/game-config/seed_images_named/seed_images/${currencyId}.png`
    return '/nav-icons/restaurant-home.svg'
  }

  function itemIcon(itemId: number, fallback = ''): string {
    const fromCatalog = staticCatalog.value?.props.get(Number(itemId))?.icon
      || staticCatalog.value?.ingredients.get(Number(itemId))?.icon
      || staticCatalog.value?.currencies.get(Number(itemId))?.icon
    if (fromCatalog)
      return normalizeAssetUrl(fromCatalog)
    return normalizeAssetUrl(fallback)
  }

  return {
    accountId,
    pages,
    loadingPages,
    errors,
    errorCodes,
    busy,
    catalog,
    clear,
    syncAccount,
    loadPage,
    loadOrders,
    runAction,
    claimEvents,
    dishIcon,
    furnitureIcon,
    cuisineBanner,
    currencyIcon,
    itemIcon,
  }
})
