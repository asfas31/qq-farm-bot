<script setup lang="ts">
const props = withDefaults(defineProps<{ value?: boolean, size?: string, ariaLabel?: string }>(), { value: false, size: 'small' })
const emit = defineEmits<{ (e: 'update:value', value: boolean): void }>()
</script>

<template>
  <button
    type="button"
    role="switch"
    class="ns-switch"
    :class="{ 'is-checked': props.value }"
    :aria-checked="props.value"
    :aria-label="props.ariaLabel"
    @click="emit('update:value', !props.value)"
  >
    <span class="ns-switch-dot" />
  </button>
</template>

<style scoped>
.ns-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.45);
  cursor: pointer;
  transition: background-color 140ms ease;
}
.ns-switch.is-checked {
  background: var(--ui-primary, #0ea5e9);
}
.ns-switch-dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  transition: transform 140ms ease;
}
.ns-switch.is-checked .ns-switch-dot {
  transform: translateX(16px);
}
</style>
