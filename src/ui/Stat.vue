<script setup lang="ts">
defineProps<{ label: string; value: string | number; unit?: string; note?: string; tone?: 'stop' | 'hold' | 'go' }>()
</script>

<template>
  <div class="min-w-0">
    <dt class="text-[13px] text-mute">{{ label }}</dt>
    <dd
      class="mt-1 text-[22px] leading-tight font-light whitespace-nowrap"
      :class="{ 'text-stop': tone === 'stop', 'text-hold': tone === 'hold', 'text-go': tone === 'go' }"
    >
      {{ value }}<span v-if="unit" class="ml-1 text-[13px] text-mute">{{ unit }}</span>
    </dd>
    <p v-if="note" class="text-xs text-mute">{{ note }}</p>
  </div>
</template>
