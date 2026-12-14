<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 })
</script>

<template>
  <span class="material-symbols-outlined inline-flex shrink-0 leading-none select-none" :style="{ fontSize: `${size}px` }" aria-hidden="true">{{ name }}</span>
</template>
