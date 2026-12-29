<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ forecast: any, space?: 'farm' | 'ranch' }>()
const isRanch = computed(() => props.space === 'ranch')
const scheduledCount = computed(() => isRanch.value ? props.forecast?.animalCount : props.forecast?.plotCount)
const timeText = computed(() => {
  const value = props.forecast
  if (!value || !value.estimatedAt)
    return scheduledCount.value ? '本轮收获不足升级' : '等待预测数据'
  if (value.source === 'ready')
    return '收获后可升级'
  const minutes = Math.max(1, Math.ceil((value.estimatedAt - value.generatedAt) / 60000))
  const duration = minutes < 60 ? `${minutes} 分钟` : `${(minutes / 60).toFixed(1)} 小时`
  return value.source === 'planted' ? `约 ${duration}后收获可升级` : `约 ${duration}后升级`
})
const basis = computed(() => ({ planted: isRanch.value ? '按当前动物' : '按当前作物', ready: '待收获', mixed: '收获排期 + 历史均值', history: '历史均值估算' }[props.forecast?.source as string] || ''))
</script>

<template>
  <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs" aria-label="升级预测">
    <span class="font-medium text-[var(--ui-ink)]">{{ timeText }}</span>
    <span v-if="basis" class="inline-flex items-center rounded-md bg-[var(--ui-surface-soft)] px-1.5 py-0.5 text-[11px] text-[var(--ui-muted)]">{{ basis }}</span>
    <span
      v-if="scheduledCount"
      class="text-[var(--ui-muted)] tabular-nums"
      :title="isRanch ? '按当前可收获或已有成熟时间的动物基础经验估算' : '按当前季作物和土地经验加成估算，不计未确认的随机加成。'"
    >
      · {{ isRanch ? `涵盖 ${scheduledCount} 只动物` : `已种 ${scheduledCount} 处` }}（预计 +{{ forecast.scheduledExp.toLocaleString('zh-CN') }} 经验）
    </span>
    <span v-if="scheduledCount && !forecast.automatic" class="inline-flex items-center rounded-md bg-[var(--ui-warning-soft)] px-1.5 py-0.5 text-[11px] text-[var(--ui-warning)]">
      需手动或开启自动
    </span>
  </div>
</template>
