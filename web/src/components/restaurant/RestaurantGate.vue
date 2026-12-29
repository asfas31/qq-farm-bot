<script setup lang="ts">
import type { RestaurantPageKey } from '@/stores/restaurant'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useAccountStore } from '@/stores/account'
import { useRestaurantStore } from '@/stores/restaurant'
import { useStatusStore } from '@/stores/status'
import { useToastStore } from '@/stores/toast'

const props = withDefaults(defineProps<{
  page: RestaurantPageKey
  subject?: string
}>(), {
  subject: '餐厅数据',
})

const emit = defineEmits<{
  retry: []
  created: []
}>()

const accountStore = useAccountStore()
const statusStore = useStatusStore()
const restaurantStore = useRestaurantStore()
const toast = useToastStore()

const { currentAccountId } = storeToRefs(accountStore)
const { currentAccountConnected: isOnline } = storeToRefs(statusStore)

const pageData = computed(() => restaurantStore.pages[props.page])
const loading = computed(() => Boolean(restaurantStore.loadingPages[props.page]))
const error = computed(() => String(restaurantStore.errors[props.page] || ''))
const errorCode = computed(() => String(restaurantStore.errorCodes[props.page] || ''))

const notCreated = computed(() => {
  if (errorCode.value === '1054003' || error.value.includes('餐厅未创建'))
    return true
  return !!pageData.value && pageData.value.exists === false
})

const isLocked = computed(() => errorCode.value === 'RESTAURANT_LOCKED' || error.value.includes('尚未解锁'))

const cuisines = computed<any[]>(() => {
  const fromPage = pageData.value?.cuisines
  if (Array.isArray(fromPage) && fromPage.length)
    return fromPage
  if (restaurantStore.catalog?.cuisines.size) {
    return [...restaurantStore.catalog.cuisines.entries()].map(([id, row]) => ({
      cuisine_id: id,
      name: row.name,
      description: row.desc,
      recommend_names: (row.recommendNames || []).join('、'),
    }))
  }
  return []
})

const roles = computed<any[]>(() => {
  const fromPage = pageData.value?.roles
  if (Array.isArray(fromPage) && fromPage.length)
    return fromPage
  return [
    { ID: 1, name: '店长形象 1', is_default: 1 },
    { ID: 2, name: '店长形象 2', is_default: 0 },
  ]
})

const restaurantName = ref('暖暖小馆')
const selectedCuisineId = ref(1)
const selectedCharacterId = ref(1)
const creating = ref(false)

watch(cuisines, (list) => {
  if (list.length && !list.some(c => Number(c.cuisine_id) === selectedCuisineId.value)) {
    selectedCuisineId.value = Number(list[0].cuisine_id) || 1
  }
}, { immediate: true })

watch(roles, (list) => {
  if (list.length && !list.some(r => Number(r.ID) === selectedCharacterId.value)) {
    const def = list.find(r => Number(r.is_default) === 1) || list[0]
    selectedCharacterId.value = Number(def.ID) || 1
  }
}, { immediate: true })

const selectedCuisine = computed(() => cuisines.value.find(c => Number(c.cuisine_id) === selectedCuisineId.value) || null)
const recommendedNames = computed<string[]>(() => {
  const raw = String(selectedCuisine.value?.recommend_names || '').trim()
  if (!raw)
    return ['暖暖小馆', '食光小厨', '丰收食坊']
  return raw.split(/[;；、,，|]/).map(s => s.trim()).filter(Boolean).slice(0, 6)
})

async function handleCreate() {
  const id = String(currentAccountId.value || '')
  const name = restaurantName.value.trim()
  if (!id)
    return
  if (!name) {
    toast.warning('请先填写餐厅名称')
    return
  }
  creating.value = true
  try {
    const res = await restaurantStore.runAction(
      id,
      'createRestaurant',
      {
        name,
        cuisineId: selectedCuisineId.value,
        characterId: selectedCharacterId.value,
      },
      [props.page, 'overview'],
    )
    if (!res.ok) {
      toast.error(res.error || '创建餐厅失败')
      return
    }
    toast.success(`餐厅「${name}」已开业`)
    emit('created')
  }
  finally {
    creating.value = false
  }
}
</script>

<template>
  <section v-if="!currentAccountId" class="farm-card p-8">
    <EmptyState
      bare
      title="请先选择账号"
      description="在左侧选择账号后查看餐厅"
      icon="i-carbon-user-avatar"
    />
  </section>
  <section v-else-if="!isOnline && !pageData" class="farm-card p-8">
    <EmptyState
      bare
      title="账号未运行"
      :description="`启动账号后会立即读取${subject}`"
      icon="i-carbon-connection-signal-off"
    />
  </section>
  <div v-else-if="loading && !pageData && !error" class="rst-gate__loading" role="status" aria-label="正在读取餐厅">
    <span class="i-svg-spinners-90-ring-with-bg" />
  </div>
  <section v-else-if="isLocked" class="farm-card p-8">
    <EmptyState
      bare
      title="餐厅尚未开放"
      description="当前账号尚未达到游戏餐厅解锁条件，解锁后刷新即可进入。"
      icon="i-carbon-locked"
    >
      <BaseButton variant="secondary" size="sm" @click="emit('retry')">
        重新检查
      </BaseButton>
    </EmptyState>
  </section>
  <section v-else-if="notCreated" class="rst-create farm-card">
    <header class="rst-create__head">
      <div class="rst-create__title-row">
        <img src="/nav-icons/restaurant-home.svg" alt="" width="24" height="24" class="h-6 w-6 shrink-0 object-contain">
        <div>
          <h2 class="rst-create__title">
            开启我的餐厅
          </h2>
          <p class="rst-create__desc">
            当前账号已解锁餐厅场景，选择主菜系并取个店名即可正式开业。
          </p>
        </div>
      </div>
    </header>

    <div class="rst-create__body">
      <div class="rst-create__form-row">
        <BaseInput
          v-model="restaurantName"
          label="餐厅名称"
          placeholder="输入店名（建议 2–8 字）"
          maxlength="16"
        />
        <div class="rst-create__picks">
          <span class="rst-create__label">推荐店名</span>
          <div class="rst-create__chips">
            <button
              v-for="pick in recommendedNames"
              :key="pick"
              type="button"
              class="rst-pick-btn"
              :class="{ 'is-active': restaurantName === pick }"
              @click="restaurantName = pick"
            >
              {{ pick }}
            </button>
          </div>
        </div>
      </div>

      <div class="rst-create__section">
        <span class="rst-create__label">选择初始主菜系</span>
        <div class="rst-cuisine-grid">
          <button
            v-for="cuisine in cuisines"
            :key="cuisine.cuisine_id"
            type="button"
            class="rst-cuisine-card"
            :class="{ 'is-selected': Number(cuisine.cuisine_id) === selectedCuisineId }"
            @click="selectedCuisineId = Number(cuisine.cuisine_id)"
          >
            <img
              v-if="restaurantStore.cuisineBanner(Number(cuisine.cuisine_id))"
              :src="restaurantStore.cuisineBanner(Number(cuisine.cuisine_id))"
              alt=""
              class="rst-cuisine-card__banner"
              loading="lazy"
            >
            <div class="rst-cuisine-card__text">
              <strong>{{ cuisine.name }}</strong>
              <p>{{ cuisine.description || '经典特色风味菜系' }}</p>
            </div>
          </button>
        </div>
      </div>

      <div v-if="roles.length > 1" class="rst-create__section">
        <span class="rst-create__label">选择店长形象</span>
        <div class="rst-role-row">
          <button
            v-for="role in roles"
            :key="role.ID"
            type="button"
            class="rst-pick-btn"
            :class="{ 'is-active': Number(role.ID) === selectedCharacterId }"
            @click="selectedCharacterId = Number(role.ID)"
          >
            {{ role.name || `形象 #${role.ID}` }}
          </button>
        </div>
      </div>

      <div class="rst-create__footer">
        <BaseButton variant="primary" size="md" :loading="creating" @click="handleCreate">
          创建餐厅并开业
        </BaseButton>
      </div>
    </div>
  </section>
  <section v-else-if="error && !pageData" class="farm-card p-8">
    <EmptyState
      bare
      tone="error"
      title="餐厅读取失败"
      :description="error"
      icon="i-carbon-warning-alt"
    >
      <BaseButton variant="secondary" size="sm" @click="emit('retry')">
        重新读取
      </BaseButton>
    </EmptyState>
  </section>
  <slot v-else />
</template>

<style scoped>
.rst-gate__loading {
  display: grid;
  min-height: 280px;
  place-items: center;
  color: var(--ui-primary);
  font-size: 28px;
}

.rst-create {
  padding: 20px;
}

.rst-create__head {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--ui-border);
}

.rst-create__title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rst-create__title {
  margin: 0;
  font-size: var(--text-heading, 15px);
  font-weight: var(--fw-700, 700);
  color: var(--ui-ink);
}

.rst-create__desc {
  margin: 3px 0 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
}

.rst-create__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 16px;
}

.rst-create__form-row {
  display: grid;
  grid-template-columns: minmax(0, 280px) minmax(0, 1fr);
  gap: 16px;
  align-items: end;
}

.rst-create__section,
.rst-create__picks {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rst-create__label {
  font-size: var(--text-caption, 12px);
  font-weight: var(--fw-600, 600);
  color: var(--ui-muted);
}

.rst-create__chips,
.rst-role-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rst-pick-btn {
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--glass-border);
  border-radius: var(--ui-radius-control, 10px);
  background: var(--ui-surface-soft);
  color: var(--ui-ink);
  font-size: 13px;
  font-weight: var(--fw-500, 500);
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}

.rst-pick-btn.is-active {
  border-color: var(--ui-selected-border);
  background: var(--ui-selected-bg);
  color: var(--ui-selected-ink);
  font-weight: var(--fw-600, 600);
}

.rst-cuisine-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.rst-cuisine-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--ui-surface-soft);
  text-align: left;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, transform 150ms ease;
}

.rst-cuisine-card.is-selected {
  border-color: var(--theme-primary);
  background: var(--ui-selected-bg);
  box-shadow: inset 0 0 0 1px var(--theme-primary);
}

.rst-cuisine-card__banner {
  width: 100%;
  height: 76px;
  border-radius: 10px;
  object-fit: cover;
  background: var(--ui-bg-soft);
}

.rst-cuisine-card__text strong {
  display: block;
  font-size: var(--text-body, 13.5px);
  font-weight: var(--fw-650, 650);
  color: var(--ui-ink);
}

.rst-cuisine-card__text p {
  margin: 4px 0 0;
  font-size: var(--text-caption, 12px);
  line-height: 1.4;
  color: var(--ui-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.rst-create__footer {
  display: flex;
  justify-content: flex-end;
  padding-top: 8px;
  border-top: 1px solid var(--ui-border);
}

@media (max-width: 1199px) {
  .rst-cuisine-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .rst-create__form-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .rst-cuisine-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
