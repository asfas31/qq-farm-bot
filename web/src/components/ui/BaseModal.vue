<script setup lang="ts">
const props = withDefaults(defineProps<{ show: boolean, title?: string }>(), { title: '' })
const emit = defineEmits<{ (e: 'close'): void }>()
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.show) emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="base-modal-mask" role="presentation" @click.self="emit('close')" @keydown="onKeydown">
      <div class="base-modal-card" role="dialog" aria-modal="true" :aria-label="title || '对话框'">
        <header class="base-modal-head">
          <h3 class="base-modal-title">{{ title }}</h3>
          <button type="button" class="base-modal-close" aria-label="关闭" @click="emit('close')">×</button>
        </header>
        <div class="base-modal-body"><slot /></div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.base-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(15, 23, 42, 0.45);
}
.base-modal-card {
  width: min(540px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow: auto;
  border-radius: var(--ui-radius-card, 20px);
  border: 1px solid var(--ui-border, rgba(148, 163, 184, 0.28));
  background: var(--ui-bg, #fff);
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.22);
}
.base-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 8px;
}
.base-modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ui-ink, #0f172a);
}
.base-modal-close {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ui-muted, #64748b);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.base-modal-body {
  padding: 8px 18px 18px;
}
</style>
