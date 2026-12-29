<script setup lang="ts">
import NTab from '@/components/ui/NTab.vue'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTabs from '@/components/PageTabs.vue'
import RestaurantGate from '@/components/restaurant/RestaurantGate.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'
import { useAccountStore } from '@/stores/account'
import { useRestaurantStore } from '@/stores/restaurant'
import { useStatusStore } from '@/stores/status'
import { useToastStore } from '@/stores/toast'

const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const statusStore = useStatusStore()
const restaurantStore = useRestaurantStore()
const toast = useToastStore()

const { currentAccountId } = storeToRefs(accountStore)
const { currentAccountConnected: isOnline } = storeToRefs(statusStore)

type TabKey = 'friends' | 'study'
const activeTab = computed<TabKey>({
  get() {
    return String(route.query.tab || '') === 'study' ? 'study' : 'friends'
  },
  set(tab) {
    if (tab !== activeTab.value)
      void router.replace({ query: { ...route.query, tab } })
  },
})

const data = computed(() => restaurantStore.pages.study || null)
const loading = computed(() => Boolean(restaurantStore.loadingPages.study))
const busy = computed(() => restaurantStore.busy)

const keyword = ref('')
const filterMode = ref<'all' | 'study' | 'mooch' | 'clean'>('all')
const studyModalFriend = ref<any>(null)
const studyCandidates = ref<any[]>([])
const loadingCandidates = ref(false)

async function refresh(silent = false) {
  const id = String(currentAccountId.value || '')
  if (!id || !isOnline.value)
    return
  await restaurantStore.loadPage(id, 'study', { silent })
}

watch([currentAccountId, isOnline], ([id, online]) => {
  if (id && online)
    void refresh(false)
}, { immediate: true })

const friends = computed<any[]>(() => data.value?.friends || [])
const records = computed<any[]>(() => data.value?.records || [])
const hostLearners = computed<any[]>(() => data.value?.hostLearners?.learners || [])
const dailyTuitionEarned = computed(() => Number(data.value?.hostLearners?.daily_tuition_earned?.count || 0))
const dailyTuitionCap = computed(() => Number(data.value?.hostLearners?.daily_tuition_cap?.count || 0))
const dishNameMap = computed(() => new Map((data.value?.dishes || []).map((d: any) => [Number(d.dishId), String(d.name || `菜品 #${d.dishId}`)])))

const filteredFriends = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return friends.value.filter((f) => {
    const r = f.restaurant || {}
    if (filterMode.value === 'study' && !r.canStudy)
      return false
    if (filterMode.value === 'mooch' && !r.canMooch)
      return false
    if (filterMode.value === 'clean' && !r.canCleanTrash)
      return false
    if (kw) {
      const text = `${f.name || ''} ${f.remark || ''} ${r.name || ''}`.toLowerCase()
      if (!text.includes(kw))
        return false
    }
    return true
  })
})

function safeAvatar(url?: string) {
  const s = String(url || '').trim()
  return (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('/')) ? s : '/icon.png'
}

function onAvatarError(event: Event) {
  const img = event.currentTarget as HTMLImageElement | null
  if (img && !img.src.endsWith('/icon.png'))
    img.src = '/icon.png'
}

function studyStateLabel(state: number) {
  if (state === 1)
    return '偷师中'
  if (state === 2)
    return '待结业'
  if (state === 3)
    return '已完成'
  return '已结束'
}

async function openStudyModal(friend: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  studyModalFriend.value = friend
  studyCandidates.value = []
  loadingCandidates.value = true
  try {
    const res = await restaurantStore.runAction(id, 'getStudyCandidates', { hostGid: Number(friend.gid), hostType: 0 })
    if (res.ok)
      studyCandidates.value = res.data?.candidates || []
    else
      toast.error(res.error || '获取可偷师菜谱失败')
  }
  finally {
    loadingCandidates.value = false
  }
}

async function dispatchStudy(candidate: any) {
  const id = String(currentAccountId.value || '')
  const friend = studyModalFriend.value
  if (!id || !friend)
    return
  const dishId = Number(candidate.dish_id)
  const res = await restaurantStore.runAction(id, 'dispatchStudy', { hostGid: Number(friend.gid), dishId, hostType: 0 }, ['study', 'overview'])
  if (res.ok) {
    toast.success(`已派遣偷师「${dishNameMap.value.get(dishId) || `菜品 #${dishId}`}」`)
    studyModalFriend.value = null
  }
  else {
    toast.error(res.error || '派遣偷师失败')
  }
}

async function moochDish(friend: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'moochDish', { hostGid: Number(friend.gid) }, ['study'])
  if (res.ok)
    toast.success(`已在「${friend.restaurant?.name || friend.name}」蹭饭`)
  else
    toast.error(res.error || '蹭饭失败')
}

async function cleanTrash(friend: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'cleanTrash', { hostGid: Number(friend.gid), trashIds: [] }, ['study'])
  if (res.ok)
    toast.success(`已帮「${friend.restaurant?.name || friend.name}」打扫卫生`)
  else
    toast.error(res.error || '打扫失败')
}

async function payTuition(record: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'payStudyTuition', { dispatchId: Number(record.dispatch_id) }, ['study', 'overview'])
  if (res.ok)
    toast.success('已支付学费并结算熟练度')
  else
    toast.error(res.error || '支付学费失败')
}

async function recallStudy(record: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'recallStudy', { dispatchId: Number(record.dispatch_id) }, ['study', 'overview'])
  if (res.ok)
    toast.success('已召回偷师分身')
  else
    toast.error(res.error || '召回失败')
}

async function exposeLearner(learner: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const res = await restaurantStore.runAction(id, 'exposeLearner', {
    hostGid: Number(learner.host_gid || 0),
    learnerGid: Number(learner.learner_gid || learner.profile?.gid || 0),
    dispatchId: Number(learner.dispatch_id),
  }, ['study'])
  if (res.ok)
    toast.success('已举报偷师食客')
  else
    toast.error(res.error || '举报失败')
}

async function evictLearner(learner: any) {
  const id = String(currentAccountId.value || '')
  if (!id)
    return
  const preview = await restaurantStore.runAction(id, 'previewEvictLearner', {
    learnerGid: Number(learner.learner_gid),
    dispatchId: Number(learner.dispatch_id),
  })
  const token = preview.ok ? String(preview.data?.preview_token || '') : ''
  const res = await restaurantStore.runAction(id, 'evictLearner', {
    learnerGid: Number(learner.learner_gid),
    dispatchId: Number(learner.dispatch_id),
    previewToken: token,
  }, ['study'])
  if (res.ok)
    toast.success('已驱逐店内偷师食客')
  else
    toast.error(res.error || '驱逐失败')
}
</script>

<template>
  <div class="rst-page">
    <PageTabs v-model:value="activeTab">
      <NTab name="friends">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-user-multiple" />好友餐厅 ({{ friends.length }})</span>
      </NTab>
      <NTab name="study">
        <span class="inline-flex items-center gap-2"><span class="i-carbon-education" />偷师与访客 ({{ records.length }})</span>
      </NTab>
      <template #suffix>
        <RefreshButton :loading="loading" title="刷新好友餐厅" @click="refresh(false)" />
      </template>
    </PageTabs>

    <RestaurantGate page="study" subject="好友餐厅" @retry="refresh(false)" @created="refresh(false)">
      <template v-if="activeTab === 'friends'">
        <section class="farm-card rst-panel">
          <div class="rst-filter-bar">
            <div v-liquid-pill="'999px'" class="segmented-pill" role="tablist" aria-label="好友餐厅筛选">
              <button type="button" role="tab" :aria-selected="filterMode === 'all'" :class="{ 'is-active': filterMode === 'all' }" @click="filterMode = 'all'">
                <span>全部</span>
              </button>
              <button type="button" role="tab" :aria-selected="filterMode === 'study'" :class="{ 'is-active': filterMode === 'study' }" @click="filterMode = 'study'">
                <span>可偷师</span>
              </button>
              <button type="button" role="tab" :aria-selected="filterMode === 'mooch'" :class="{ 'is-active': filterMode === 'mooch' }" @click="filterMode = 'mooch'">
                <span>可蹭饭</span>
              </button>
              <button type="button" role="tab" :aria-selected="filterMode === 'clean'" :class="{ 'is-active': filterMode === 'clean' }" @click="filterMode = 'clean'">
                <span>可打扫</span>
              </button>
            </div>
            <BaseInput v-model="keyword" placeholder="搜索好友昵称或餐厅名" clearable class="rst-search" />
          </div>

          <EmptyState v-if="!filteredFriends.length" title="暂无匹配的好友餐厅" description="调整筛选条件或稍后刷新好友列表" icon="i-carbon-user-multiple" />
          <div v-else class="rst-card-grid">
            <article v-for="friend in filteredFriends" :key="friend.gid" class="rst-sub-card">
              <div class="rst-sub-card__top">
                <div class="rst-friend-id">
                  <img
                    :src="safeAvatar(friend.avatarUrl)"
                    alt=""
                    width="34"
                    height="34"
                    class="rst-avatar"
                    @error="onAvatarError"
                  >
                  <div class="min-w-0">
                    <strong class="block truncate">{{ friend.remark || friend.name || `好友 #${friend.gid}` }}</strong>
                    <span class="rst-muted block truncate">{{ friend.restaurant?.name || '未命名餐厅' }} · Lv.{{ friend.restaurant?.level || 0 }}</span>
                  </div>
                </div>
              </div>
              <div class="rst-actions">
                <BaseButton
                  v-if="friend.restaurant?.canStudy"
                  variant="primary"
                  size="sm"
                  :disabled="busy"
                  @click="openStudyModal(friend)"
                >
                  偷师
                </BaseButton>
                <BaseButton
                  v-if="friend.restaurant?.canMooch"
                  variant="secondary"
                  size="sm"
                  :disabled="busy"
                  @click="moochDish(friend)"
                >
                  蹭饭
                </BaseButton>
                <BaseButton
                  v-if="friend.restaurant?.canCleanTrash"
                  variant="secondary"
                  size="sm"
                  :disabled="busy"
                  @click="cleanTrash(friend)"
                >
                  打扫
                </BaseButton>
                <span v-if="!friend.restaurant?.canStudy && !friend.restaurant?.canMooch && !friend.restaurant?.canCleanTrash" class="rst-muted">
                  暂无可互动项
                </span>
              </div>
            </article>
          </div>
        </section>
      </template>

      <template v-else>
        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <h3>我的偷师派遣</h3>
            <span class="rst-muted">{{ records.length }} 条记录</span>
          </header>

          <EmptyState v-if="!records.length" title="暂无偷师记录" description="在好友餐厅列表中选择可偷师好友派遣分身学习菜谱" icon="i-carbon-education" />
          <div v-else class="rst-list">
            <article v-for="rec in records" :key="rec.dispatch_id" class="rst-row">
              <div class="min-w-0 flex-1">
                <div class="rst-sub-card__top">
                  <strong>{{ dishNameMap.get(Number(rec.dish_id)) || `菜品 #${rec.dish_id}` }}</strong>
                  <span class="rst-pill">{{ studyStateLabel(Number(rec.state)) }}</span>
                </div>
                <p class="rst-muted mt-1">
                  已获得熟练度 {{ rec.gained_proficiency || 0 }} · 待结熟练度 {{ rec.pending_proficiency || 0 }}
                </p>
              </div>
              <div class="rst-actions">
                <BaseButton v-if="Number(rec.state) === 2" variant="primary" size="sm" :disabled="busy" @click="payTuition(rec)">
                  付学费结算
                </BaseButton>
                <BaseButton v-if="Number(rec.state) === 1 || Number(rec.state) === 2" variant="secondary" size="sm" :disabled="busy" @click="recallStudy(rec)">
                  召回
                </BaseButton>
              </div>
            </article>
          </div>
        </section>

        <section class="farm-card rst-panel">
          <header class="rst-panel__head">
            <div>
              <h3>来店偷师访客</h3>
              <p v-if="dailyTuitionCap > 0" class="rst-muted">
                今日学费收益：{{ dailyTuitionEarned.toLocaleString('zh-CN') }} / {{ dailyTuitionCap.toLocaleString('zh-CN') }} 美食金币
              </p>
            </div>
            <span class="rst-muted">{{ hostLearners.length }} 位</span>
          </header>
          <EmptyState v-if="!hostLearners.length" title="店内暂无偷师食客" description="有好友派分身来店偷师时会在这里显示" icon="i-carbon-view" />
          <div v-else class="rst-list">
            <article v-for="learner in hostLearners" :key="learner.dispatch_id" class="rst-row">
              <div class="min-w-0 flex-1">
                <strong>{{ learner.profile?.name || `访客 #${learner.learner_gid || learner.profile?.gid}` }}</strong>
                <p class="rst-muted">
                  正在偷师：{{ dishNameMap.get(Number(learner.dish_id)) || `菜品 #${learner.dish_id}` }}
                </p>
              </div>
              <div class="rst-actions">
                <BaseButton v-if="learner.can_expose" variant="secondary" size="sm" :disabled="busy" @click="exposeLearner(learner)">
                  举报
                </BaseButton>
                <BaseButton variant="secondary" size="sm" :disabled="busy" @click="evictLearner(learner)">
                  驱逐
                </BaseButton>
              </div>
            </article>
          </div>
        </section>
      </template>
    </RestaurantGate>

    <BaseModal :show="!!studyModalFriend" :title="`向「${studyModalFriend?.restaurant?.name || studyModalFriend?.name || '好友'}」偷师`" @close="studyModalFriend = null">
      <div class="space-y-3">
        <div v-if="loadingCandidates" class="py-6 text-center text-sm text-[var(--ui-muted)]">
          正在读取可偷师菜品...
        </div>
        <EmptyState v-else-if="!studyCandidates.length" title="暂无可偷师菜品" description="该好友当前没有可学习的菜谱" icon="i-carbon-book" />
        <div v-else class="rst-cand-list">
          <button
            v-for="cand in studyCandidates"
            :key="cand.dish_id"
            type="button"
            class="rst-cand-row"
            :disabled="busy"
            @click="dispatchStudy(cand)"
          >
            <img
              v-if="restaurantStore.dishIcon(Number(cand.dish_id))"
              :src="restaurantStore.dishIcon(Number(cand.dish_id))"
              alt=""
              width="32"
              height="32"
              class="rst-dish-icon"
            >
            <div class="min-w-0 flex-1 text-left">
              <strong class="block truncate">{{ dishNameMap.get(Number(cand.dish_id)) || `菜品 #${cand.dish_id}` }}</strong>
              <span class="rst-muted">熟练度 {{ cand.total_proficiency || 0 }} / {{ cand.proficiency_cap || 0 }}</span>
            </div>
            <span class="rst-pill">派遣偷师</span>
          </button>
        </div>
      </div>
    </BaseModal>
  </div>
</template>

<style scoped>
.rst-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rst-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
}

.rst-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-border);
}

.rst-panel__head h3 {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.rst-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.rst-search {
  width: 220px;
}

.rst-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-sub-card,
.rst-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
}

.rst-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.rst-row {
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 10px;
}

.rst-sub-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-body, 13.5px);
  color: var(--ui-ink);
}

.rst-friend-id {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.rst-avatar {
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
}

.rst-dish-icon {
  border-radius: 8px;
  object-fit: contain;
  background: var(--ui-bg-soft);
  flex-shrink: 0;
}

.rst-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ui-bg-soft);
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
  white-space: nowrap;
}

.rst-muted {
  margin: 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

.rst-cand-list {
  display: flex;
  max-height: 55vh;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}

.rst-cand-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  cursor: pointer;
}

@media (max-width: 1199px) {
  .rst-card-grid,
  .rst-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-card-grid,
  .rst-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .rst-search {
    width: 100%;
  }
}
</style>
