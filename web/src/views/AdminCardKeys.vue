<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseSwitch from '@/components/ui/BaseSwitch.vue'
import { useAdminOverview } from '@/composables/admin/useAdminOverview'
import { useCardKeys } from '@/composables/admin/useCardKeys'
import type { AdminDomain } from '@/composables/admin/useCardKeys'
import { useCardKeyDetail } from '@/composables/admin/useCardKeyDetail'
import { useFreeClaimAdmin } from '@/composables/admin/useFreeClaimAdmin'
import { useUserAdmin } from '@/composables/admin/useUserAdmin'
import { CARD_KEY_STATUS_TEXT } from '@/types/admin'
import { daysLeft, formatTime } from '@/utils/admin-format'

const { overview, loadOverview } = useAdminOverview()

/**
 * 域级刷新编排：行操作只失效相关域，手动刷新才拉全部。
 * 原实现里启停一个用户会重拉卡密列表和免费领取配置，与操作无关。
 */
async function refreshDomains(domains: AdminDomain[]): Promise<void> {
  const jobs: Promise<void>[] = []
  if (domains.includes('overview'))
    jobs.push(loadOverview(true))
  if (domains.includes('keys'))
    jobs.push(cardKeys.loadKeys(true))
  if (domains.includes('users'))
    jobs.push(userAdmin.loadUsers(true))
  if (domains.includes('freeClaim'))
    jobs.push(freeClaimAdmin.loadFreeClaim(true))
  await Promise.all(jobs)
}

const cardKeys = useCardKeys(refreshDomains)
const detail = useCardKeyDetail(cardKeys.keys, cardKeys.filteredKeys, {
  toggleKey: cardKeys.toggleKey,
  removeKey: cardKeys.removeKey,
  saveNote: cardKeys.saveNote,
})
const userAdmin = useUserAdmin(refreshDomains)
const freeClaimAdmin = useFreeClaimAdmin(refreshDomains)

// 模板沿用原变量名，保持 UI 与交互不变。
const statusText = CARD_KEY_STATUS_TEXT
const {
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
  selectedIds,
  bulkNote,
  selectedStats,
  allFilteredSelected,
  someFilteredSelected,
  isSelected,
  toggleSelect,
  toggleSelectAllFiltered,
  invertSelection,
  clearSelection,
  loadKeys,
  generateKeys,
  copyGenerated,
  copySelected,
  copyKeyCode,
  exportSelected,
  toggleKey,
  removeKey,
  batchAction,
  applyBulkNote,
} = cardKeys

const {
  detailNote,
  detailBusy,
  detailKey,
  detailOpen,
  detailUsagePercent,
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
} = detail

const {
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
} = userAdmin

const {
  freeClaim,
  freeClaimSaving,
  generatingPool,
  claimRecords,
  showClaimRecords,
  poolCount,
  loadFreeClaim,
  saveFreeClaim,
  generateFreePool,
  toggleClaimRecords,
} = freeClaimAdmin

async function refreshAll(): Promise<void> {
  await Promise.all([
    loadOverview(),
    loadKeys(),
    loadUsers(),
    loadFreeClaim(),
  ])
}

onMounted(() => {
  window.addEventListener('keydown', handleDetailKeydown)
  void refreshAll()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDetailKeydown)
  if (typeof document !== 'undefined' && !detailOpen.value)
    document.body.style.overflow = ''
})
</script>

<template>
  <div class="admin-page">
    <header class="admin-header">
      <div>
        <h1 class="admin-title">
          <span class="i-carbon-key" />
          卡密与用户管理
        </h1>
        <p class="admin-subtitle">
          生成卡密分发给用户；用户凭卡密自助开通账号，按卡密天数计时。
        </p>
      </div>
      <BaseButton variant="outline" size="sm" @click="refreshAll">
        <span class="inline-flex items-center gap-1.5"><span class="i-carbon-renew" />刷新</span>
      </BaseButton>
    </header>

    <section class="stat-grid">
      <article class="stat-card">
        <span class="stat-label">卡密总数</span>
        <strong class="stat-value">{{ overview.cardkeys.total }}</strong>
        <span class="stat-foot">可用 {{ overview.cardkeys.active }} · 已用 {{ overview.cardkeys.used }}</span>
      </article>
      <article class="stat-card">
        <span class="stat-label">注册次数</span>
        <strong class="stat-value">{{ overview.cardkeys.registers }}</strong>
        <span class="stat-foot">来自卡密兑换</span>
      </article>
      <article class="stat-card">
        <span class="stat-label">用户总数</span>
        <strong class="stat-value">{{ overview.users.total }}</strong>
        <span class="stat-foot">有效 {{ overview.users.active }} · 过期 {{ overview.users.expired }}</span>
      </article>
      <article class="stat-card">
        <span class="stat-label">已禁用</span>
        <strong class="stat-value">{{ overview.users.disabled }}</strong>
        <span class="stat-foot">卡密禁用 {{ overview.cardkeys.disabled }}</span>
      </article>
      <article class="stat-card">
        <span class="stat-label">免费领取</span>
        <strong class="stat-value">{{ overview.freeClaim.today }}</strong>
        <span class="stat-foot">今日 · 累计 {{ overview.freeClaim.total }}</span>
      </article>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">
          <span class="i-carbon-add-alt" />
          生成卡密
        </h2>
      </div>
      <div class="gen-grid">
        <label class="field">
          <span class="field-label">时长（天）</span>
          <BaseInput v-model.number="genDays" type="number" min="1" max="3650" />
        </label>
        <label class="field">
          <span class="field-label">数量</span>
          <BaseInput v-model.number="genCount" type="number" min="1" max="200" />
        </label>
        <label class="field">
          <span class="field-label">每张可用次数</span>
          <BaseInput v-model.number="genMaxUses" type="number" min="1" max="100" />
        </label>
        <label class="field field-wide">
          <span class="field-label">备注（渠道、批次）</span>
          <BaseInput v-model="genNote" type="text" placeholder="例如：QQ群 9 月批次" />
        </label>
        <div class="field field-action">
          <BaseButton variant="primary" :loading="generatingKeys" @click="generateKeys">
            生成
          </BaseButton>
        </div>
      </div>

      <div v-if="generated.length" class="generated-box">
        <div class="generated-head">
          <span>本次生成 {{ generated.length }} 张（{{ generated[0]?.days ?? '-' }} 天 / 可用 {{ generated[0]?.maxUses ?? '-' }} 次）</span>
          <BaseButton size="sm" variant="outline" @click="copyGenerated">
            {{ copiedAll ? '已复制' : '复制全部' }}
          </BaseButton>
        </div>
        <pre class="generated-list">{{ generated.map(k => k.code).join('\n') }}</pre>
      </div>

      <div v-if="revealedPassword" class="generated-box password-box">
        <span>{{ revealedPassword }}</span>
        <button class="link-btn" type="button" @click="revealedPassword = ''">
          关闭
        </button>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">
          <span class="i-carbon-gift" />
          免费领卡密
        </h2>
        <div class="panel-tools">
          <BaseInput v-model.number="poolCount" type="number" min="1" max="200" class="pool-count" />
          <BaseButton variant="primary" size="sm" :loading="generatingPool" @click="generateFreePool">
            补充免费卡池
          </BaseButton>
          <BaseButton variant="outline" size="sm" @click="toggleClaimRecords">
            {{ showClaimRecords ? '收起记录' : '领取记录' }}
          </BaseButton>
        </div>
      </div>

      <div class="gen-grid">
        <label class="field field-wide">
          <span class="field-label">开关</span>
          <BaseSwitch v-model="freeClaim.enabled" :label="freeClaim.enabled ? '注册页显示免费领取按钮' : '已关闭'" />
        </label>
        <label class="field">
          <span class="field-label">每张天数</span>
          <BaseInput v-model.number="freeClaim.days" type="number" min="1" max="3650" />
        </label>
        <label class="field">
          <span class="field-label">可用次数</span>
          <BaseInput v-model.number="freeClaim.maxUses" type="number" min="1" max="100" />
        </label>
        <label class="field">
          <span class="field-label">同 IP 冷却（小时）</span>
          <BaseInput v-model.number="freeClaim.cooldownHours" type="number" min="0" max="720" />
        </label>
        <label class="field">
          <span class="field-label">每日上限（0=不限）</span>
          <BaseInput v-model.number="freeClaim.dailyLimit" type="number" min="0" max="100000" />
        </label>
        <label class="field">
          <span class="field-label">验证难度（0-5）</span>
          <BaseInput v-model.number="freeClaim.powDifficulty" type="number" min="0" max="5" />
        </label>
        <label class="field field-wide">
          <span class="field-label">备注</span>
          <BaseInput v-model="freeClaim.note" type="text" placeholder="免费领取" />
        </label>
        <div class="field field-action">
          <BaseButton variant="primary" :loading="freeClaimSaving" @click="saveFreeClaim">
            保存
          </BaseButton>
        </div>
      </div>

      <p class="free-claim-tip">
        领取从管理员生成的免费卡池里发放（备注含「{{ freeClaim.note || '免费领取' }}」），不再现场生成；当前可用 {{ overview.freeClaim.poolAvailable }} 张，今日领取 {{ overview.freeClaim.today }} 次，累计 {{ overview.freeClaim.total }} 次。
      </p>

      <div v-if="showClaimRecords" class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>IP</th>
              <th>标识</th>
              <th>时间</th>
              <th>卡密</th>
              <th>天数</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, index) in claimRecords" :key="index">
              <td class="muted-cell">
                {{ item.ip }}
              </td>
              <td class="muted-cell">
                {{ item.identity || '-' }}
              </td>
              <td class="muted-cell">
                {{ formatTime(item.at) }}
              </td>
              <td class="code-cell">
                {{ item.code }}
              </td>
              <td>{{ item.days }} 天</td>
            </tr>
            <tr v-if="!claimRecords.length">
              <td colspan="5" class="empty-cell">
                暂无领取记录
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">
          <span class="i-carbon-ticket" />
          卡密列表
          <span class="count-badge">{{ filteredKeys.length }}</span>
        </h2>
        <div class="panel-tools">
          <template v-if="listExpanded">
            <select v-model="statusFilter" class="select">
              <option value="">
                全部状态
              </option>
              <option value="active">
                可用
              </option>
              <option value="used">
                已用完
              </option>
              <option value="disabled">
                已禁用
              </option>
              <option value="expired">
                已过期
              </option>
            </select>
            <BaseInput v-model="keyword" type="text" placeholder="搜卡密 / 备注 / 用户" class="search-input" />
          </template>
          <BaseButton size="sm" variant="outline" @click="listExpanded = !listExpanded">
            {{ listExpanded ? '收起列表' : '展开列表' }}
          </BaseButton>
        </div>
      </div>

      <template v-if="listExpanded">
        <div v-if="selectedIds.size" class="bulk-bar">
          <div class="bulk-info">
            <strong>已选 {{ selectedIds.size }} 张</strong>
            <span class="bulk-sub">
              可用 {{ selectedStats.active }} · 已禁用 {{ selectedStats.disabled }} · 已用完/过期 {{ selectedStats.dead }} · 合计 {{ selectedStats.daysTotal }} 天
            </span>
          </div>
          <div class="bulk-actions">
            <button class="bulk-btn" type="button" :disabled="bulkStatusBusy || bulkDeleteBusy" @click="batchAction('enable')">
              批量启用
            </button>
            <button class="bulk-btn" type="button" :disabled="bulkStatusBusy || bulkDeleteBusy" @click="batchAction('disable')">
              批量禁用
            </button>
            <span class="bulk-note-group">
              <input v-model="bulkNote" class="bulk-note-input" type="text" maxlength="120" placeholder="统一备注，留空则清空">
              <button class="bulk-btn" type="button" :disabled="bulkNoteBusy" @click="applyBulkNote">应用备注</button>
            </span>
            <button class="bulk-btn" type="button" @click="copySelected">
              复制卡密
            </button>
            <button class="bulk-btn" type="button" @click="exportSelected">
              导出 CSV
            </button>
            <button class="bulk-btn" type="button" @click="invertSelection">
              反选
            </button>
            <button class="bulk-btn danger" type="button" :disabled="bulkDeleteBusy" @click="batchAction('delete')">
              批量删除
            </button>
            <button class="bulk-btn ghost" type="button" @click="clearSelection">
              取消选择
            </button>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="col-select">
                  <button
                    class="sel-box"
                    :class="{ 'is-on': allFilteredSelected, 'is-part': someFilteredSelected }"
                    type="button"
                    :title="allFilteredSelected ? '取消全选（当前筛选结果）' : '全选当前筛选结果'"
                    @click="toggleSelectAllFiltered"
                  >
                    {{ allFilteredSelected ? '✓' : (someFilteredSelected ? '–' : '') }}
                  </button>
                </th>
                <th>卡密</th>
                <th>时长</th>
                <th>用量</th>
                <th>状态</th>
                <th>备注</th>
                <th>兑换用户</th>
                <th>创建时间</th>
                <th class="col-actions">
                  操作
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="key in filteredKeys" :key="key.id" :class="{ 'is-selected': isSelected(key.id) }">
                <td class="col-select">
                  <button
                    class="sel-box"
                    :class="{ 'is-on': isSelected(key.id) }"
                    type="button"
                    :title="isSelected(key.id) ? '取消选择' : '选择'"
                    @click="toggleSelect(key)"
                  >
                    {{ isSelected(key.id) ? '✓' : '' }}
                  </button>
                </td>
                <td>
                  <button class="code-cell" type="button" title="点击复制" @click="copyKeyCode(key)">
                    {{ key.code }}
                    <span class="i-carbon-copy" />
                  </button>
                </td>
                <td>{{ key.days }} 天</td>
                <td>{{ key.uses }} / {{ key.maxUses }}</td>
                <td><span class="status-pill" :class="`is-${key.status}`">{{ statusText[key.status] || key.status }}</span></td>
                <td class="muted-cell">
                  {{ key.note || '-' }}
                </td>
                <td class="muted-cell">
                  {{ key.usedBy.length ? key.usedBy.map(u => u.username).join('、') : '-' }}
                </td>
                <td class="muted-cell">
                  {{ formatTime(key.createdAt) }}
                </td>
                <td class="col-actions">
                  <button class="row-btn" type="button" @click="openDetail(key)">
                    详情
                  </button>
                  <button class="row-btn" type="button" @click="toggleKey(key)">
                    {{ key.status === 'disabled' ? '启用' : '禁用' }}
                  </button>
                  <button class="row-btn danger" type="button" @click="removeKey(key)">
                    删除
                  </button>
                </td>
              </tr>
              <tr v-if="!filteredKeys.length">
                <td colspan="9" class="empty-cell">
                  {{ loadingKeys ? '加载中...' : '暂无卡密' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">
          <span class="i-carbon-user-multiple" />
          用户列表
          <span class="count-badge">{{ users.length }}</span>
        </h2>
      </div>

      <div class="user-filters">
        <BaseInput v-model="userKeyword" type="text" placeholder="搜索用户名或备注" class="create-input" />
        <select v-model="userEnabledFilter" class="filter-select">
          <option value="">全部状态</option>
          <option value="enabled">正常</option>
          <option value="disabled">已禁用</option>
        </select>
        <select v-model="userSort" class="filter-select">
          <option value="createdAt">按创建时间</option>
          <option value="expiresAt">按到期时间</option>
          <option value="username">按用户名</option>
        </select>
      </div>

      <div class="create-user">
        <BaseInput v-model="newUsername" type="text" placeholder="用户名" class="create-input" />
        <BaseInput v-model="newPassword" type="password" placeholder="初始密码（字母+数字，≥6位）" class="create-input" />
        <BaseInput v-model.number="newDays" type="number" min="1" max="3650" class="create-days" />
        <BaseButton variant="outline" :loading="creatingUser" @click="createUser">
          直接建号
        </BaseButton>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>用户名</th>
              <th>角色</th>
              <th>到期</th>
              <th>剩余</th>
              <th>账号数</th>
              <th>状态</th>
              <th>最近登录</th>
              <th class="col-actions">
                操作
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in filteredUsers" :key="user.id">
              <td class="strong-cell">
                {{ user.username }}
              </td>
              <td>普通用户</td>
              <td class="muted-cell">
                {{ formatTime(user.expiresAt) }}
              </td>
              <td>{{ daysLeft(user.expiresAt) }}</td>
              <td>{{ user.accountCount }}</td>
              <td>
                <span class="status-pill" :class="user.enabled ? 'is-active' : 'is-disabled'">
                  {{ user.enabled ? '正常' : '已禁用' }}
                </span>
              </td>
              <td class="muted-cell">
                {{ user.lastLoginAt ? formatTime(user.lastLoginAt) : '-' }}
              </td>
              <td class="col-actions">
                <button class="row-btn" type="button" @click="extendUser(user, 30)">
                  +30天
                </button>
                <button class="row-btn" type="button" @click="extendUser(user, 90)">
                  +90天
                </button>
                <button class="row-btn" type="button" @click="resetPassword(user)">
                  重置密码
                </button>
                <button class="row-btn" type="button" @click="toggleUser(user)">
                  {{ user.enabled ? '禁用' : '启用' }}
                </button>
                <button class="row-btn danger" type="button" @click="removeUser(user)">
                  删除
                </button>
              </td>
            </tr>
            <tr v-if="!users.length">
              <td colspan="8" class="empty-cell">
                {{ loadingUsers ? '加载中...' : '暂无用户，先在左侧生成卡密' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <Teleport to="body">
      <Transition name="ck-drawer">
        <div v-if="detailKey" class="ck-drawer-root">
          <div class="ck-drawer-mask" @click="closeDetail" />
          <aside class="ck-drawer" role="dialog" aria-modal="true" aria-label="卡密详情">
            <header class="ck-drawer-head">
              <div class="ck-drawer-head-main">
                <span class="ck-drawer-kicker">卡密详情</span>
                <strong class="ck-drawer-code">{{ detailKey.code }}</strong>
              </div>
              <div class="ck-drawer-nav">
                <button
                  class="ck-drawer-icon-btn"
                  type="button"
                  aria-label="上一条"
                  :disabled="filteredKeys.length < 2"
                  @click="stepDetail(-1)"
                >
                  ‹
                </button>
                <button
                  class="ck-drawer-icon-btn"
                  type="button"
                  aria-label="下一条"
                  :disabled="filteredKeys.length < 2"
                  @click="stepDetail(1)"
                >
                  ›
                </button>
                <button class="ck-drawer-close" type="button" aria-label="关闭" @click="closeDetail">
                  ✕
                </button>
              </div>
            </header>

            <div class="ck-drawer-body">
              <div class="ck-drawer-badges">
                <span class="status-pill" :class="`is-${detailKey.status}`">{{ statusText[detailKey.status] || detailKey.status }}</span>
                <span class="ck-badge">{{ detailKey.days }} 天</span>
                <span class="ck-badge">用量 {{ detailKey.uses }} / {{ detailKey.maxUses }}</span>
              </div>

              <div class="ck-usage">
                <div class="ck-usage-track">
                  <span class="ck-usage-fill" :class="{ 'is-full': detailUsagePercent >= 100 }" :style="{ width: `${detailUsagePercent}%` }" />
                </div>
                <span class="ck-usage-text">剩余可用 {{ detailKey.remaining }} 次</span>
              </div>

              <dl class="ck-meta">
                <div class="ck-meta-item">
                  <dt>创建时间</dt>
                  <dd>{{ formatTime(detailKey.createdAt) }}</dd>
                </div>
                <div class="ck-meta-item">
                  <dt>到期时间</dt>
                  <dd>{{ formatTime(detailKey.expiresAt) }}</dd>
                </div>
                <div class="ck-meta-item">
                  <dt>剩余时长</dt>
                  <dd>{{ daysLeft(detailKey.expiresAt) }}</dd>
                </div>
                <div class="ck-meta-item">
                  <dt>兑换人数</dt>
                  <dd>{{ detailKey.usedBy.length }} 人</dd>
                </div>
              </dl>

              <section class="ck-section">
                <h3 class="ck-section-title">
                  备注
                </h3>
                <textarea
                  v-model="detailNote"
                  @input="onNoteInput"
                  class="ck-note"
                  rows="3"
                  maxlength="120"
                  placeholder="例如：QQ群 9 月批次"
                />
                <div class="ck-note-foot">
                  <span>{{ detailNote.length }}/120</span>
                  <BaseButton size="sm" variant="outline" :loading="detailBusy" @click="saveDetailNote">
                    保存备注
                  </BaseButton>
                </div>
              </section>

              <section class="ck-section">
                <h3 class="ck-section-title">
                  兑换记录
                  <span class="count-badge">{{ detailKey.usedBy.length }}</span>
                </h3>
                <ul v-if="detailKey.usedBy.length" class="ck-users">
                  <li v-for="item in detailKey.usedBy" :key="`${item.userId}-${item.at}`" class="ck-user">
                    <span class="ck-user-name">{{ item.username }}</span>
                    <span class="ck-user-time">{{ formatTime(item.at) }}</span>
                  </li>
                </ul>
                <p v-else class="ck-empty">
                  暂无兑换记录
                </p>
              </section>
            </div>

            <footer class="ck-drawer-foot">
              <BaseButton size="sm" variant="outline" @click="copyDetailCode">
                复制卡密
              </BaseButton>
              <BaseButton v-if="detailKey.usedBy.length" size="sm" variant="outline" @click="copyDetailUsers">
                复制用户
              </BaseButton>
              <BaseButton size="sm" variant="secondary" @click="toggleDetailStatus">
                {{ detailKey.status === 'disabled' ? '启用' : '禁用' }}
              </BaseButton>
              <BaseButton size="sm" variant="danger" @click="removeDetailKey">
                删除
              </BaseButton>
            </footer>
          </aside>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.admin-page {
  display: flex;
  max-width: 1280px;
  flex-direction: column;
  gap: 18px;
  margin: 0 auto;
  padding: 22px 20px 48px;
}

.admin-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.admin-title {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  color: var(--ui-ink);
  font-size: 22px;
  font-weight: var(--fw-700);
}

.admin-title > span {
  color: var(--ui-primary);
}

.admin-subtitle {
  margin: 6px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  background: var(--ui-surface);
}

.stat-label {
  color: var(--ui-muted);
  font-size: 12px;
}

.stat-value {
  color: var(--ui-ink);
  font-size: 26px;
  line-height: 1.15;
}

.stat-foot {
  color: var(--ui-subtle);
  font-size: 11px;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border: 1px solid var(--ui-border);
  border-radius: 14px;
  background: var(--ui-surface);
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--ui-ink);
  font-size: 15px;
  font-weight: var(--fw-700);
}

.panel-title > span:first-child {
  color: var(--ui-primary);
}

.count-badge {
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: var(--fw-600);
  background: var(--ui-primary-soft);
}

.panel-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.select {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-ink);
  font-size: 12px;
  background: var(--ui-surface);
}

.search-input {
  width: 220px;
}

.gen-grid {
  display: grid;
  grid-template-columns: 130px 110px 150px minmax(180px, 1fr) auto;
  gap: 12px;
  align-items: end;
}

.field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 5px;
}

.field-label {
  color: var(--ui-muted);
  font-size: 12px;
}

.free-claim-tip {
  margin: 0;
  color: var(--ui-muted);
  font-size: 12px;
  line-height: 1.5;
}

.field-action {
  justify-content: flex-end;
}

.generated-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px dashed rgba(67, 141, 99, 0.4);
  border-radius: 10px;
  background: var(--ui-primary-soft);
}

.generated-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--ui-ink);
  font-size: 12px;
}

.generated-list {
  max-height: 220px;
  margin: 0;
  overflow: auto;
  color: var(--ui-ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
}

.password-box {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  color: var(--ui-ink);
  font-size: 13px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.link-btn {
  padding: 0;
  border: none;
  color: var(--ui-primary);
  font-size: 12px;
  background: none;
  cursor: pointer;
}

.bulk-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid rgba(67, 141, 99, 0.35);
  border-radius: 10px;
  background: var(--ui-primary-soft);
}

.bulk-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--ui-ink);
  font-size: 13px;
}

.bulk-sub {
  color: var(--ui-muted);
  font-size: 11px;
}

.bulk-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.bulk-btn {
  padding: 4px 10px;
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  color: var(--ui-ink);
  font-size: 12px;
  background: var(--ui-surface);
  cursor: pointer;
}

.bulk-btn:hover:not(:disabled) {
  border-color: rgba(67, 141, 99, 0.5);
  color: var(--ui-primary);
}

.bulk-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.bulk-btn.danger:hover:not(:disabled) {
  border-color: rgba(201, 95, 102, 0.55);
  color: #c95f66;
}

.bulk-btn.ghost {
  border-color: transparent;
  color: var(--ui-muted);
  background: transparent;
}

.bulk-note-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.bulk-note-input {
  width: 170px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  color: var(--ui-ink);
  font-size: 12px;
  background: var(--ui-surface);
}

.col-select {
  width: 40px;
  text-align: center;
}

.sel-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 1px solid var(--ui-border);
  border-radius: 5px;
  color: #fff;
  font-size: 12px;
  line-height: 1;
  background: var(--ui-surface);
  cursor: pointer;
}

.sel-box:hover {
  border-color: rgba(67, 141, 99, 0.55);
}

.sel-box.is-on,
.sel-box.is-part {
  border-color: var(--ui-primary);
  background: var(--ui-primary);
}

.sel-box.is-part {
  background: color-mix(in srgb, var(--ui-primary) 60%, #fff);
}

.data-table tbody tr.is-selected {
  background: color-mix(in srgb, var(--ui-primary-soft) 70%, transparent);
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  white-space: nowrap;
}

.data-table th {
  padding: 9px 12px;
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: var(--fw-600);
  text-align: left;
  background: color-mix(in srgb, var(--ui-surface-strong) 45%, transparent);
}

.data-table td {
  padding: 9px 12px;
  border-top: 1px solid var(--ui-border);
  color: var(--ui-ink);
  vertical-align: middle;
}

.data-table tbody tr:hover {
  background: color-mix(in srgb, var(--ui-primary-soft) 45%, transparent);
}

.code-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  color: var(--ui-ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  background: var(--ui-surface);
  cursor: pointer;
}

.code-cell:hover {
  border-color: rgba(67, 141, 99, 0.45);
  color: var(--ui-primary);
}

.muted-cell {
  color: var(--ui-muted);
}

.strong-cell {
  font-weight: var(--fw-600);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: var(--fw-600);
}

.status-pill.is-active {
  color: #217a46;
  background: rgba(67, 141, 99, 0.13);
}

.status-pill.is-used,
.status-pill.is-expired {
  color: #8a6a1f;
  background: rgba(196, 158, 57, 0.16);
}

.status-pill.is-disabled {
  color: #a14147;
  background: rgba(201, 95, 102, 0.14);
}

.col-actions {
  text-align: right;
}

.row-btn {
  padding: 3px 8px;
  margin-left: 4px;
  border: 1px solid var(--ui-border);
  border-radius: 6px;
  color: var(--ui-ink);
  font-size: 11px;
  background: transparent;
  cursor: pointer;
}

.row-btn:hover {
  border-color: rgba(67, 141, 99, 0.5);
  color: var(--ui-primary);
}

.row-btn.danger:hover {
  border-color: rgba(201, 95, 102, 0.55);
  color: #c95f66;
}

.empty-cell {
  padding: 26px 12px;
  color: var(--ui-muted);
  text-align: center;
}

.create-user {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.create-input {
  width: 220px;
}

.create-days {
  width: 100px;
}

/* ---------------- 卡密详情抽屉 ---------------- */
.ck-drawer-root {
  position: fixed;
  z-index: 2400;
  inset: 0;
  display: flex;
  justify-content: flex-end;
}

.ck-drawer-mask {
  position: absolute;
  inset: 0;
  background: rgba(16, 24, 20, 0.38);
  backdrop-filter: blur(1px);
}

.ck-drawer {
  position: relative;
  display: flex;
  width: min(420px, 100vw);
  height: 100%;
  flex-direction: column;
  border-left: 1px solid var(--ui-border);
  background: var(--ui-surface);
  box-shadow: -18px 0 42px rgba(16, 24, 20, 0.16);
}

.ck-drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 18px 14px;
  border-bottom: 1px solid var(--ui-border);
}

.ck-drawer-head-main {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 5px;
}

.ck-drawer-kicker {
  color: var(--ui-muted);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.ck-drawer-code {
  overflow-wrap: anywhere;
  color: var(--ui-ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 15px;
  line-height: 1.35;
}

.ck-drawer-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  padding: 0;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-muted);
  font-size: 13px;
  background: var(--ui-surface);
  cursor: pointer;
}

.ck-drawer-close:hover {
  border-color: rgba(67, 141, 99, 0.5);
  color: var(--ui-primary);
}

.ck-drawer-nav {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
}

.ck-drawer-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-ink);
  font-size: 15px;
  line-height: 1;
  background: var(--ui-surface);
  cursor: pointer;
}

.ck-drawer-icon-btn:hover:not(:disabled) {
  border-color: rgba(67, 141, 99, 0.5);
  color: var(--ui-primary);
}

.ck-drawer-icon-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ck-drawer-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  padding: 16px 18px 20px;
  overflow-y: auto;
}

.ck-drawer-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ck-badge {
  padding: 1px 8px;
  border: 1px solid var(--ui-border);
  border-radius: 999px;
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: var(--fw-600);
}

.ck-usage {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ck-usage-track {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--ui-primary-soft);
}

.ck-usage-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--ui-primary);
  transition: width 0.25s ease;
}

.ck-usage-fill.is-full {
  background: #c95f66;
}

.ck-usage-text {
  color: var(--ui-muted);
  font-size: 11px;
}

.ck-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
  margin: 0;
}

.ck-meta-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ck-meta-item dt {
  color: var(--ui-muted);
  font-size: 11px;
}

.ck-meta-item dd {
  margin: 0;
  color: var(--ui-ink);
  font-size: 12px;
}

.ck-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-border);
}

.ck-section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--ui-ink);
  font-size: 13px;
  font-weight: var(--fw-600);
}

.ck-note {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  color: var(--ui-ink);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.6;
  background: var(--ui-surface);
  resize: vertical;
}

.ck-note:focus {
  border-color: rgba(67, 141, 99, 0.55);
  outline: none;
}

.ck-note-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--ui-subtle);
  font-size: 11px;
}

.ck-users {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ck-user {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--ui-surface-strong) 40%, transparent);
}

.ck-user-name {
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ck-user-time {
  flex: none;
  color: var(--ui-muted);
  font-size: 11px;
}

.ck-empty {
  margin: 0;
  padding: 14px 0;
  color: var(--ui-muted);
  font-size: 12px;
  text-align: center;
}

.ck-drawer-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 14px 18px calc(14px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--ui-border);
  background: var(--ui-surface);
}

/* 抽屉进出场：遮罩淡入，面板从右侧滑入 */
.ck-drawer-enter-active,
.ck-drawer-leave-active {
  transition: opacity 0.22s ease;
}

.ck-drawer-enter-active .ck-drawer,
.ck-drawer-leave-active .ck-drawer {
  transition: transform 0.26s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.ck-drawer-enter-from,
.ck-drawer-leave-to {
  opacity: 0;
}

.ck-drawer-enter-from .ck-drawer,
.ck-drawer-leave-to .ck-drawer {
  transform: translateX(100%);
}

@media (prefers-reduced-motion: reduce) {
  .ck-drawer-enter-active,
  .ck-drawer-leave-active,
  .ck-drawer-enter-active .ck-drawer,
  .ck-drawer-leave-active .ck-drawer {
    transition: none;
  }
}

@media (max-width: 900px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .gen-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .field-wide {
    grid-column: span 2;
  }

  .admin-page {
    padding: 16px 12px 40px;
  }
}

@media (max-width: 560px) {
  .ck-drawer {
    width: 100vw;
  }

  .ck-drawer-body {
    padding: 14px 14px 18px;
  }

  .ck-meta {
    grid-template-columns: 1fr;
  }

  .ck-drawer-foot > * {
    flex: 1 1 auto;
  }

  .stat-grid {
    grid-template-columns: 1fr;
  }

  .gen-grid {
    grid-template-columns: 1fr;
  }

  .field-wide {
    grid-column: auto;
  }

  .search-input,
  .create-input {
    width: 100%;
  }

  .bulk-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .bulk-note-group {
    width: 100%;
  }

  .bulk-note-input {
    flex: 1;
    width: auto;
  }
}
</style>