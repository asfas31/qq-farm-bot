<script setup lang="ts">
import PluginPanelHost from '@/components/PluginPanelHost.vue'
</script>

<template>
  <section class="space-y-4">
    <header class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 class="flex items-center gap-2 text-xl font-bold text-gray-900">
          <span class="i-carbon-restaurant h-5 w-5 text-sky-600" />
          餐厅
        </h1>
        <p class="mt-1 text-sm text-gray-500">
          餐厅场景的限时活动：餐厅相聚、开业大吉、爆单计划（活动插件按账号运行，开关与领取记录实时生效）。
        </p>
      </div>
    </header>

    <PluginPanelHost domain="restaurant" />
  </section>
</template>
