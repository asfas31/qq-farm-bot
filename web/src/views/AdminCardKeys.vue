<script setup lang="ts">
import { onMounted, ref } from 'vue'
import api from '@/api'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()

type TabKey = 'cardkeys' | 'users'
const tab = ref<TabKey>('cardkeys')

// ---------------- 卡密 ----------------
const keys = ref<any[]>([])
const keyStats = ref<any>({ total: 0, unused: 0, used: 0, disabled: 0, expired: 0 })
const keysLoading = ref(false)
const selectedKeys = ref<Set<string>>(new Set())
const genForm = ref({ count: 5, days: 30, maxUses: 1, note: '' })
const generating = ref(false)

// ---------------- 免费领取池 ----------------
// 卡密与免费领取活动共用同一份：未使用的可用卡密活动也能直接发，加入领取池只是让它优先被领到（见「安全管理 → 免费领取活动」）
const poolIds = ref<Set<string>>(new Set())
const poolBusyId = ref('')
async function loadPool() {
  try {
    const { data } = await api.get('/api/admin/free-claim')
    if (data?.ok && data.data)
      poolIds.value = new Set((data.data.pool || []).map((p: any) => String(p.keyId)))
  }
  catch {}
}
async function addToPool(k: any) {
  poolBusyId.value = k.id
  try {
    const { data } = await api.post('/api/admin/free-claim/pool/add', { keyId: k.id })
    if (!data?.ok)
      throw new Error(data?.error || '加入领取池失败')
    poolIds.value = new Set((data.data.pool || []).map((p: any) => String(p.keyId)))
    toast.success('已加入领取池，下一位免费领取者会优先领到这张卡密')
    await loadKeys()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '加入领取池失败') }
  finally { poolBusyId.value = '' }
}
async function removeFromPool(k: any) {
  poolBusyId.value = k.id
  try {
    const { data } = await api.post('/api/admin/free-claim/pool/remove', { keyId: k.id })
    if (!data?.ok)
      throw new Error(data?.error || '移出领取池失败')
    poolIds.value = new Set((data.data.pool || []).map((p: any) => String(p.keyId)))
    toast.success('已移出领取池（免费领取时不再优先发放，仍可能作为普通库存按生成顺序被领到）')
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '移出领取池失败') }
  finally { poolBusyId.value = '' }
}

// ---------------- 用户 ----------------
const users = ref<any[]>([])
const userStats = ref<any>({ total: 0, active: 0, expired: 0, disabled: 0 })
const usersLoading = ref(false)

function fmt(ts: number) {
  if (!ts)
    return '—'
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
function remainText(ts: number) {
  if (!ts)
    return ''
  const ms = ts - Date.now()
  if (ms <= 0)
    return '已到期'
  const days = Math.floor(ms / 86400000)
  const hours = Math.floor((ms % 86400000) / 3600000)
  return days > 0 ? `剩余 ${days} 天` : `剩余 ${hours} 小时`
}
const STATUS_LABEL: Record<string, string> = {
  active: '未使用',
  used: '已用完',
  disabled: '已停用',
  expired: '已过期',
}
const STATUS_CLASS: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700',
  used: 'bg-gray-100 text-gray-500',
  disabled: 'bg-amber-50 text-amber-700',
  expired: 'bg-red-50 text-red-600',
}

async function loadKeys() {
  keysLoading.value = true
  try {
    const { data } = await api.get('/api/admin/cardkeys')
    if (data?.ok) {
      keys.value = data.data.keys || []
      keyStats.value = data.data.stats || keyStats.value
    }
  }
  finally { keysLoading.value = false }
}

async function loadUsers() {
  usersLoading.value = true
  try {
    const { data } = await api.get('/api/admin/users')
    if (data?.ok) {
      users.value = data.data.users || []
      userStats.value = data.data.stats || userStats.value
    }
  }
  finally { usersLoading.value = false }
}

async function generateKeys() {
  generating.value = true
  try {
    const { data } = await api.post('/api/admin/cardkeys', genForm.value)
    if (!data?.ok)
      throw new Error(data?.error || '生成失败')
    toast.success(`已生成 ${data.data.length} 张卡密`)
    await loadKeys()
  }
  catch (e: any) {
    toast.error(e?.response?.data?.error || e?.message || '生成失败')
  }
  finally { generating.value = false }
}

function toggleKey(id: string) {
  const next = new Set(selectedKeys.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedKeys.value = next
}
function toggleAllKeys() {
  if (selectedKeys.value.size === keys.value.length) selectedKeys.value = new Set()
  else selectedKeys.value = new Set(keys.value.map(k => k.id))
}

async function setKeysStatus(ids: string[], status: 'active' | 'disabled') {
  if (!ids.length) { toast.warning('请先选择卡密'); return }
  try {
    const { data } = await api.post('/api/admin/cardkeys/status', { ids, status })
    if (!data?.ok) throw new Error(data?.error || '操作失败')
    toast.success(status === 'disabled' ? '已停用' : '已启用')
    await loadKeys()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '操作失败') }
}

async function deleteKeys(ids: string[]) {
  if (!ids.length) { toast.warning('请先选择卡密'); return }
  if (!window.confirm(`确定删除选中的 ${ids.length} 张卡密？`)) return
  try {
    const { data } = await api.post('/api/admin/cardkeys/delete', { ids })
    if (!data?.ok) throw new Error(data?.error || '删除失败')
    toast.success('已删除')
    selectedKeys.value = new Set()
    await loadKeys()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '删除失败') }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('已复制卡密')
  }
  catch { toast.error('复制失败，请手动复制') }
}

function copySelected() {
  const ids = selectedKeys.value
  const list = ids.size ? keys.value.filter(k => ids.has(k.id)) : keys.value.filter(k => k.status === 'active')
  if (!list.length) { toast.warning('没有可复制的卡密'); return }
  void copyText(list.map(k => k.code).join('\n'))
}

// ---------------- 用户操作 ----------------
async function extendUser(u: any) {
  const input = window.prompt(`为「${u.username}」续期多少天？`, '30')
  if (!input) return
  const days = Number(input)
  if (!Number.isFinite(days) || days <= 0) { toast.warning('天数无效'); return }
  try {
    const { data } = await api.post(`/api/admin/users/${u.id}/extend`, { days })
    if (!data?.ok) throw new Error(data?.error || '续期失败')
    toast.success('已续期')
    await loadUsers()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '续期失败') }
}

async function toggleUserEnabled(u: any) {
  try {
    const { data } = await api.post(`/api/admin/users/${u.id}/enabled`, { enabled: !u.enabled })
    if (!data?.ok) throw new Error(data?.error || '操作失败')
    toast.success(u.enabled ? '已禁用' : '已启用')
    await loadUsers()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '操作失败') }
}

async function resetPassword(u: any) {
  const pwd = window.prompt(`为「${u.username}」设置新密码（至少 6 位）`, '')
  if (!pwd) return
  try {
    const { data } = await api.post(`/api/admin/users/${u.id}/reset-password`, { newPassword: pwd })
    if (!data?.ok) throw new Error(data?.error || '重置失败')
    toast.success('密码已重置')
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '重置失败') }
}

async function deleteUser(u: any) {
  if (!window.confirm(`确定删除用户「${u.username}」？其名下账号不会被删除。`)) return
  try {
    const { data } = await api.delete(`/api/admin/users/${u.id}`)
    if (!data?.ok) throw new Error(data?.error || '删除失败')
    toast.success('已删除')
    await loadUsers()
  }
  catch (e: any) { toast.error(e?.response?.data?.error || e?.message || '删除失败') }
}

onMounted(() => { void loadKeys(); void loadUsers(); void loadPool() })
</script>

<template>
  <div class="space-y-4 pt-1">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="inline-flex max-w-full shrink-0 overflow-x-auto rounded-lg bg-[var(--bg-subtle,#f3f4f6)] p-1">
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium"
          :class="tab === 'cardkeys' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
          @click="tab = 'cardkeys'"
        >
          卡密管理
        </button>
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium"
          :class="tab === 'users' ? 'bg-white text-[var(--text-1)] shadow-sm dark:bg-gray-700' : 'text-[var(--text-3)]'"
          @click="tab = 'users'"
        >
          用户管理
        </button>
      </div>
      <div class="flex gap-2">
        <BaseButton v-if="tab === 'cardkeys'" variant="secondary" size="sm" :loading="keysLoading" @click="loadKeys(); loadPool()">刷新</BaseButton>
        <BaseButton v-else variant="secondary" size="sm" :loading="usersLoading" @click="loadUsers">刷新</BaseButton>
      </div>
    </div>

    <!-- 卡密管理 -->
    <template v-if="tab === 'cardkeys'">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">总数</div>
          <div class="text-xl font-semibold">{{ keyStats.total }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">未使用</div>
          <div class="text-xl font-semibold text-emerald-600">{{ keyStats.unused }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">已用完</div>
          <div class="text-xl font-semibold">{{ keyStats.used }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">已停用/过期</div>
          <div class="text-xl font-semibold">{{ keyStats.disabled + keyStats.expired }}</div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-4">
        <h3 class="mb-1 text-sm font-semibold">生成卡密</h3>
        <p class="mb-3 text-xs text-gray-500">
          卡密与免费领取活动共用同一份：活动领取时会优先发「领取池」里的卡密，池里没有则自动从本列表里未使用的可用卡密按生成先后发放（停用/删除/过期后活动就不会再发它）。点「加入领取池」只是让它优先被领到；已领取但没用掉的卡密，可在「安全管理 → 免费领取活动」的领取记录里点「重新加入领取池」。
        </p>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            数量（1~100）
            <input v-model.number="genForm.count" type="number" min="1" max="100" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            天数（每张）
            <input v-model.number="genForm.days" type="number" min="1" max="3650" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500">
            可用次数
            <input v-model.number="genForm.maxUses" type="number" min="1" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
          <label class="flex flex-col gap-1 text-xs text-gray-500 sm:col-span-2">
            备注
            <input v-model="genForm.note" type="text" placeholder="如：月卡 / 朋友" class="rounded-md border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600">
          </label>
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          <BaseButton variant="primary" size="sm" :loading="generating" class="w-full sm:w-auto" @click="generateKeys">生成卡密</BaseButton>
          <BaseButton variant="secondary" size="sm" @click="copySelected">复制选中（无选中则复制未使用）</BaseButton>
          <BaseButton variant="secondary" size="sm" @click="setKeysStatus([...selectedKeys], 'disabled')">停用选中</BaseButton>
          <BaseButton variant="secondary" size="sm" @click="setKeysStatus([...selectedKeys], 'active')">启用选中</BaseButton>
          <BaseButton variant="secondary" size="sm" @click="deleteKeys([...selectedKeys])">删除选中</BaseButton>
        </div>
      </div>

      <div class="ui-card rounded-lg p-0">
        <p class="px-3 pt-2 text-[11px] text-gray-400 sm:hidden">← 左右滑动查看完整表格 →</p>
        <div class="overflow-x-auto">
        <table class="w-full min-w-[900px] text-sm">
          <thead class="bg-gray-50 text-left text-xs text-gray-500 dark:bg-gray-800">
            <tr>
              <th class="px-3 py-2">
                <input type="checkbox" :checked="keys.length > 0 && selectedKeys.size === keys.length" @change="toggleAllKeys">
              </th>
              <th class="px-3 py-2">卡密</th>
              <th class="px-3 py-2">天数</th>
              <th class="px-3 py-2">使用</th>
              <th class="px-3 py-2">状态</th>
              <th class="px-3 py-2">备注</th>
              <th class="px-3 py-2">创建时间</th>
              <th class="px-3 py-2">使用人</th>
              <th class="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="k in keys" :key="k.id" class="border-t border-gray-100 dark:border-gray-700">
              <td class="px-3 py-2">
                <input type="checkbox" :checked="selectedKeys.has(k.id)" @change="toggleKey(k.id)">
              </td>
              <td class="px-3 py-2 font-mono text-xs">
                <button type="button" class="text-left hover:text-blue-600" title="点击复制" @click="copyText(k.code)">{{ k.code }}</button>
              </td>
              <td class="px-3 py-2">{{ k.days }} 天</td>
              <td class="px-3 py-2">{{ k.uses }}/{{ k.maxUses }}</td>
              <td class="px-3 py-2">
                <span class="rounded px-1.5 py-0.5 text-xs" :class="STATUS_CLASS[k.status] || 'bg-gray-100'">{{ STATUS_LABEL[k.status] || k.status }}</span>
                <span v-if="poolIds.has(String(k.id))" class="ml-1 rounded bg-sky-50 px-1.5 py-0.5 text-xs text-sky-700" title="在免费领取池中，下一位领取者会领到这张卡密">领取池中</span>
              </td>
              <td class="px-3 py-2 text-gray-500">{{ k.note || '—' }}</td>
              <td class="px-3 py-2 text-xs text-gray-500">{{ fmt(k.createdAt) }}</td>
              <td class="px-3 py-2 text-xs text-gray-500">
                {{ (k.usedBy || []).map((u: any) => u.username).join('、') || '—' }}
              </td>
              <td class="px-3 py-2">
                <div class="flex flex-wrap gap-2 text-xs">
                  <button v-if="k.status === 'active' && !poolIds.has(String(k.id))" type="button" class="text-sky-600 hover:underline disabled:opacity-50" :disabled="poolBusyId === k.id" @click="addToPool(k)">加入领取池</button>
                  <button v-if="poolIds.has(String(k.id))" type="button" class="text-sky-600 hover:underline disabled:opacity-50" :disabled="poolBusyId === k.id" @click="removeFromPool(k)">移出领取池</button>
                  <button v-if="k.status !== 'disabled'" type="button" class="text-amber-600 hover:underline" @click="setKeysStatus([k.id], 'disabled')">停用</button>
                  <button v-else type="button" class="text-emerald-600 hover:underline" @click="setKeysStatus([k.id], 'active')">启用</button>
                  <button type="button" class="text-red-600 hover:underline" @click="deleteKeys([k.id])">删除</button>
                </div>
              </td>
            </tr>
            <tr v-if="!keys.length">
              <td colspan="9" class="px-3 py-8 text-center text-gray-400">暂无卡密，先在上方生成</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>
    </template>

    <!-- 用户管理 -->
    <template v-else>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">用户总数</div>
          <div class="text-xl font-semibold">{{ userStats.total }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">有效</div>
          <div class="text-xl font-semibold text-emerald-600">{{ userStats.active }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">已到期</div>
          <div class="text-xl font-semibold text-red-600">{{ userStats.expired }}</div>
        </div>
        <div class="ui-card rounded-lg p-3">
          <div class="text-xs text-gray-500">已禁用</div>
          <div class="text-xl font-semibold text-amber-600">{{ userStats.disabled }}</div>
        </div>
      </div>

      <div class="ui-card rounded-lg p-0">
        <p class="px-3 pt-2 text-[11px] text-gray-400 sm:hidden">← 左右滑动查看完整表格 →</p>
        <div class="overflow-x-auto">
        <table class="w-full min-w-[860px] text-sm">
          <thead class="bg-gray-50 text-left text-xs text-gray-500 dark:bg-gray-800">
            <tr>
              <th class="px-3 py-2">ID</th>
              <th class="px-3 py-2">用户名</th>
              <th class="px-3 py-2">状态</th>
              <th class="px-3 py-2">到期时间</th>
              <th class="px-3 py-2">注册时间</th>
              <th class="px-3 py-2">最近登录</th>
              <th class="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in users" :key="u.id" class="border-t border-gray-100 dark:border-gray-700">
              <td class="px-3 py-2 text-xs text-gray-500">{{ u.id }}</td>
              <td class="px-3 py-2 font-medium">{{ u.username }}</td>
              <td class="px-3 py-2">
                <span v-if="!u.enabled" class="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">已禁用</span>
                <span v-else-if="u.expiresAt <= Date.now()" class="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-600">已到期</span>
                <span v-else class="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">有效 {{ remainText(u.expiresAt) }}</span>
              </td>
              <td class="px-3 py-2 text-xs">{{ fmt(u.expiresAt) }}</td>
              <td class="px-3 py-2 text-xs text-gray-500">{{ fmt(u.createdAt) }}</td>
              <td class="px-3 py-2 text-xs text-gray-500">{{ fmt(u.lastLoginAt) }}</td>
              <td class="px-3 py-2">
                <div class="flex flex-wrap gap-2 text-xs">
                  <button type="button" class="text-blue-600 hover:underline" @click="extendUser(u)">续期</button>
                  <button type="button" class="text-amber-600 hover:underline" @click="toggleUserEnabled(u)">{{ u.enabled ? '禁用' : '启用' }}</button>
                  <button type="button" class="text-blue-600 hover:underline" @click="resetPassword(u)">重置密码</button>
                  <button type="button" class="text-red-600 hover:underline" @click="deleteUser(u)">删除</button>
                </div>
              </td>
            </tr>
            <tr v-if="!users.length">
              <td colspan="7" class="px-3 py-8 text-center text-gray-400">暂无普通用户（管理员可直接在登录页用 admin 登录，或用卡密注册后出现在这里）</td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>
    </template>
  </div>
</template>
