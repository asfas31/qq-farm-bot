<script setup lang="ts">
defineOptions({ name: 'NTab', __TAB__: true })
defineProps({
  name: { type: String, required: false, default: '' },
  disabled: { type: Boolean, default: false },
})
</script>

<template>
  <span class="ntab-label"><slot /></span>
</template>
