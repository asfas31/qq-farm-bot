<script setup lang="ts">
const props = withDefaults(defineProps<{ show: boolean, title?: string, preset?: string }>(), { title: '', preset: '' })
const emit = defineEmits<{ (e: 'update:show', value: boolean): void }>()
function close() { emit('update:show', false) }
</script>

<template>
  <Teleport to="body">
    <div v-if="props.show" class="nmodal-mask" role="presentation" @click.self="close">
      <div class="nmodal-card" role="dialog" aria-modal="true" :aria-label="props.title || '对话框'">
        <header v-if="props.title" class="nmodal-head">
          <h3>{{ props.title }}</h3>
          <button type="button" class="nmodal-close" aria-label="关闭" @click="close">×</button>
        </header>
        <div class="nmodal-body"><slot /></div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.nmodal-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(15, 23, 42, 0.45);
}
.nmodal-card {
  width: min(640px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow: auto;
  border-radius: var(--ui-radius-card, 20px);
  border: 1px solid var(--ui-border, rgba(148, 163, 184, 0.28));
  background: var(--ui-bg, #fff);
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.22);
}
.nmodal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 6px;
}
.nmodal-head h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ui-ink, #0f172a);
}
.nmodal-close {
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
.nmodal-body {
  padding: 8px 18px 18px;
}
</style>
