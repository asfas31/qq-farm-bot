<script setup lang="ts">
import { ref, watch } from 'vue'
import LevelForecast from '@/components/LevelForecast.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'

export interface HeroAssetItem {
  key: string
  label: string
  image: string
  value: string
  title?: string
  delta?: number
}

const props = withDefaults(defineProps<{
  space: 'farm' | 'ranch' | 'restaurant'
  sectionLabel: string
  displayName: string
  avatar?: string
  levelText: string
  levelAriaLabel: string
  online: boolean
  statusText: string
  platformLabel?: string
  metaRight: string
  refreshing?: boolean
  refreshTitle?: string
  assets: HeroAssetItem[]
  expCurrent: string
  expNeeded: string
  expPercent: number
  expRate: string
  expRateLabel?: string
  forecast?: any
  showForecast?: boolean
  expHint: string
}>(), {
  avatar: '',
  platformLabel: '',
  refreshing: false,
  refreshTitle: '刷新',
  expRateLabel: '效率',
  forecast: null,
  showForecast: false,
})

const emit = defineEmits<{
  refresh: []
}>()

const failedAvatar = ref('')
watch(() => props.avatar, () => {
  failedAvatar.value = ''
})

function handleAvatarError(event: Event) {
  failedAvatar.value = (event.currentTarget as HTMLImageElement | null)?.getAttribute('src') || props.avatar || ''
}

function formatDelta(value: number) {
  const num = Number(value)
  if (!Number.isFinite(num))
    return ''
  return `${num > 0 ? '+' : ''}${Math.trunc(num).toLocaleString('zh-CN')}`
}
</script>

<template>
  <section class="glass-panel account-summary" :aria-label="sectionLabel">
    <div class="hero-top">
      <div class="hero-identity">
        <div class="hero-avatar">
          <img
            v-if="avatar && avatar !== failedAvatar"
            :key="avatar"
            :src="avatar"
            alt=""
            width="48"
            height="48"
            @error="handleAvatarError"
          >
          <img v-else src="/icon.png" alt="" width="48" height="48">
        </div>
        <div class="hero-identity__text">
          <div class="hero-identity__name-row">
            <h2 :title="displayName">
              {{ displayName }}
            </h2>
            <span class="hero-lv-pill" :aria-label="levelAriaLabel">
              {{ levelText }}
            </span>
            <RefreshButton
              icon-only
              compact
              :loading="refreshing"
              :title="refreshTitle"
              @click="emit('refresh')"
            />
          </div>
          <p class="hero-identity__meta">
            <i :class="{ online }" />
            <span>{{ statusText }}</span>
            <span v-if="platformLabel" class="hero-sep">{{ platformLabel }}</span>
            <span class="hero-sep">{{ metaRight }}</span>
          </p>
        </div>
      </div>

      <div class="hero-assets">
        <div v-for="asset in assets" :key="asset.key" class="hero-asset">
          <img :src="asset.image" alt="" width="24" height="24" loading="lazy">
          <div class="hero-asset__info">
            <span class="hero-asset__label">{{ asset.label }}</span>
            <div class="hero-asset__value-row">
              <strong :title="asset.title || asset.value">{{ asset.value }}</strong>
              <small v-if="asset.delta" :class="asset.delta > 0 ? 'positive' : 'negative'">
                {{ formatDelta(asset.delta) }}
              </small>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="hero-exp">
      <div class="hero-exp__row">
        <div class="hero-exp__stats">
          <span>经验 <b>{{ expCurrent }} / {{ expNeeded }}</b></span>
          <span class="hero-sep">{{ Math.floor(Math.min(100, Math.max(0, expPercent))) }}%</span>
          <span class="hero-sep">{{ expRateLabel }} {{ expRate }}</span>
        </div>
        <LevelForecast v-if="showForecast && forecast" :space="space === 'ranch' ? 'ranch' : undefined" :forecast="forecast" />
        <span v-else class="hero-exp__hint">{{ expHint }}</span>
      </div>
      <div class="hero-exp__bar" aria-hidden="true">
        <i :style="{ width: `${Math.min(100, Math.max(0, expPercent))}%` }" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.glass-panel {
  min-width: 0;
  border: 1px solid var(--glass-border);
  border-radius: var(--ui-radius-card);
  background: var(--glass-card);
  backdrop-filter: var(--glass-filter);
  -webkit-backdrop-filter: var(--glass-filter);
  box-shadow:
    inset 0 1px 0.5px rgba(255, 255, 255, 0.72),
    inset 1px 0 0 rgba(255, 255, 255, 0.24),
    inset 0 -1px 0.5px rgba(0, 0, 0, 0.04),
    var(--ui-shadow-sm);
}

.account-summary {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 18px 20px;
}

.hero-top {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

@media (min-width: 960px) {
  .hero-top {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
  }
}

.hero-identity {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
  flex: 1 1 auto;
}

.hero-avatar {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 14px;
  background: var(--ui-surface-soft);
  border: 1px solid var(--glass-border);
  overflow: hidden;
}

.hero-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.hero-identity__text {
  min-width: 0;
  flex: 1 1 auto;
}

.hero-identity__name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.hero-identity__name-row h2 {
  margin: 0;
  font-size: var(--text-kpi, 18px);
  letter-spacing: -0.3px;
  line-height: 1.25;
  font-weight: var(--fw-700);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ui-ink);
}

.hero-lv-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--ui-selected-bg);
  color: var(--ui-selected-ink);
  font-size: 12px;
  font-weight: var(--fw-700);
  font-variant-numeric: tabular-nums;
}

.hero-identity__meta {
  margin: 4px 0 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  color: var(--ui-muted);
  font-size: var(--text-caption, 12px);
  font-variant-numeric: tabular-nums;
}

.hero-identity__meta i {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--ui-subtle);
}

.hero-identity__meta i.online {
  background: #248a3d;
  box-shadow: 0 0 0 3px rgba(36, 138, 61, 0.2);
}

.hero-sep {
  padding-left: 8px;
  border-left: 1px solid var(--ui-border);
}

.hero-assets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}

@media (min-width: 960px) {
  .hero-assets {
    display: grid;
    grid-template-columns: repeat(4, minmax(112px, auto));
    gap: 0;
    flex: none;
  }

  .hero-asset {
    padding: 2px 18px;
  }

  .hero-asset:first-child {
    padding-left: 0;
  }

  .hero-asset:last-child {
    padding-right: 0;
  }

  .hero-asset + .hero-asset {
    border-left: 1px solid var(--ui-border);
  }
}

.hero-asset {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.hero-asset img {
  width: 24px;
  height: 24px;
  flex: none;
  object-fit: contain;
}

.hero-asset__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.hero-asset__label {
  font-size: 11px;
  color: var(--ui-muted);
  white-space: nowrap;
}

.hero-asset__value-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
}

.hero-asset strong {
  font-size: 15.5px;
  font-weight: var(--fw-700);
  letter-spacing: -0.35px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--ui-ink);
}

.hero-asset small {
  font-size: 11px;
  font-weight: var(--fw-600);
  font-variant-numeric: tabular-nums;
  padding: 1px 6px;
  border-radius: 999px;
}

.positive {
  color: var(--ui-teal);
  background: var(--ui-primary-soft);
}

.negative {
  color: var(--ui-danger);
  background: var(--ui-danger-soft);
}

.hero-exp {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.hero-exp__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 16px;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
  font-variant-numeric: tabular-nums;
}

.hero-exp__stats {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.hero-exp__stats b {
  color: var(--ui-ink);
  font-weight: var(--fw-650);
}

.hero-exp__hint {
  margin: 0;
  font-size: var(--text-caption, 12px);
  color: var(--ui-muted);
  font-variant-numeric: tabular-nums;
}

.hero-exp__bar {
  height: var(--progress-height, 6px);
  width: 100%;
  overflow: hidden;
  border-radius: var(--progress-radius, 999px);
  background: var(--progress-track);
}

.hero-exp__bar > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--progress-fill);
  transition: width 220ms ease;
}

@container widget (max-width: 820px) {
  .hero-top {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .hero-assets {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 14px;
    padding-top: 10px;
    border-top: 1px solid var(--ui-border);
  }

  .hero-asset,
  .hero-asset + .hero-asset {
    padding: 0;
    border-left: 0;
  }
}

@container widget (max-width: 440px) {
  .account-summary {
    padding: 14px;
  }

  .hero-exp__row {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
}

@media (max-width: 639px) {
  .account-summary {
    padding: 14px 16px;
  }

  .hero-avatar {
    width: 44px;
    height: 44px;
  }

  .hero-identity__name-row h2 {
    font-size: 16px;
  }

  .hero-asset strong {
    font-size: 15px;
  }
}
</style>
