<script setup lang="ts">
const emit = defineEmits<{
  (e: 'openDrawer'): void
  (e: 'reset'): void
  (e: 'done'): void
}>()
</script>

<template>
  <Teleport to="body">
    <section class="edit-dock-float" role="toolbar" aria-label="首页模块排序操作">
      <button type="button" class="dock-btn" @click="emit('openDrawer')">
        <span class="i-carbon-grid" aria-hidden="true" />
        <span>首页模块</span>
      </button>
      <button type="button" class="dock-btn" @click="emit('reset')">
        恢复默认
      </button>
      <button type="button" class="dock-btn dock-btn--primary" @click="emit('done')">
        完成排序
      </button>
    </section>
  </Teleport>
</template>

<style scoped>
.edit-dock-float {
  position: fixed;
  left: 50%;
  bottom: 20px;
  z-index: 60;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  max-width: calc(100vw - 24px);
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--ui-primary) 34%, var(--glass-border));
  border-radius: 999px;
  background: rgba(var(--glass-rgb, 255, 255, 255), var(--glass-popover-alpha, 0.94));
  backdrop-filter: blur(26px) saturate(165%);
  -webkit-backdrop-filter: blur(26px) saturate(165%);
  box-shadow:
    0 20px 56px rgba(0, 0, 0, 0.16),
    inset 0 1px 0 var(--glass-highlight);
}

@media (prefers-reduced-motion: no-preference) {
  .edit-dock-float {
    animation: dock-rise 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }
}

@keyframes dock-rise {
  from {
    opacity: 0;
    transform: translate(-50%, 14px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
}

.dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 13px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--ui-surface-strong);
  color: var(--ui-ink);
  font-size: 12.5px;
  font-weight: var(--fw-600);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 140ms ease,
    border-color 140ms ease;
}

.dock-btn:hover {
  border-color: color-mix(in srgb, var(--ui-primary) 42%, var(--glass-border));
}

.dock-btn--primary {
  border-color: var(--ui-primary-fill);
  background: var(--ui-primary-fill);
  color: #fff;
}

@media (max-width: 1023px) {
  .edit-dock-float {
    bottom: calc(82px + env(safe-area-inset-bottom));
    padding: 7px 9px;
    gap: 6px;
  }
  .dock-btn {
    padding: 0 10px;
    font-size: 12px;
  }
}
</style>
