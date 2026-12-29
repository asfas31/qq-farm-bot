<script setup lang="ts">
import BaseButton from '@/components/ui/BaseButton.vue'

withDefaults(defineProps<{
  iconOnly?: boolean
  compact?: boolean
  loading?: boolean
  disabled?: boolean
  label?: string
  title?: string
}>(), {
  iconOnly: true,
  compact: false,
  loading: false,
  disabled: false,
  label: '刷新',
  title: '',
})

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
}>()
</script>

<template>
  <button
    v-if="iconOnly"
    type="button"
    class="refresh-icon-btn"
    :class="{ 'is-compact': compact, 'is-loading': loading }"
    :disabled="disabled || loading"
    :title="title || label"
    :aria-label="title || label"
    @click="emit('click', $event)"
  >
    <span class="i-carbon-renew" :class="{ 'animate-spin': loading }" aria-hidden="true" />
  </button>
  <BaseButton
    v-else
    class="refresh-text-btn"
    variant="secondary"
    size="sm"
    :loading="loading"
    :disabled="disabled"
    :title="title || label"
    @click="emit('click', $event)"
  >
    <template v-if="!loading" #icon>
      <span class="i-carbon-renew" aria-hidden="true" />
    </template>
    {{ label }}
  </BaseButton>
</template>

<style scoped>
.refresh-icon-btn {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  padding: 0;
  border: 1px solid var(--glass-border);
  border-radius: 10px;
  background: var(--ui-surface-soft);
  color: var(--ui-muted);
  font-size: 16px;
  cursor: pointer;
  transition:
    color 140ms ease,
    border-color 140ms ease,
    background-color 140ms ease;
}

.refresh-icon-btn.is-compact {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  font-size: 13px;
}

.refresh-icon-btn:hover:not(:disabled) {
  color: var(--ui-primary);
  border-color: color-mix(in srgb, var(--ui-primary) 42%, transparent);
  background: var(--ui-primary-soft);
}

.refresh-icon-btn:focus-visible {
  outline: 2px solid var(--ui-primary);
  outline-offset: 2px;
}

.refresh-icon-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
</style>
