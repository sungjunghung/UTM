<script setup lang="ts">
import { computed } from 'vue'

/** 高度與核准上限的關係：一眼看出還剩多少 */
const props = defineProps<{ altitude: number; limit: number }>()
const MAX = 140
const pct = (v: number) => `${Math.min(100, (v / MAX) * 100)}%`
const over = computed(() => props.altitude > props.limit)
const near = computed(() => !over.value && props.limit - props.altitude < 8)
</script>

<template>
  <div class="relative h-9" role="img" :aria-label="`高度 ${Math.round(altitude)} 公尺，核准上限 ${limit} 公尺`">
    <div class="absolute inset-x-0 top-0 h-3 overflow-hidden rounded-full bg-white/8">
      <div
        class="h-full rounded-full transition-[width] duration-300"
        :class="over ? 'bg-stop' : near ? 'bg-hold' : 'bg-ink'"
        :style="{ width: pct(altitude) }"
      />
    </div>
    <div class="absolute top-[-3px] h-[18px] w-px bg-ink" :style="{ left: pct(limit) }" />
    <p class="absolute top-5 -translate-x-full pr-1 text-xs whitespace-nowrap text-soft" :style="{ left: pct(limit) }">核准上限 {{ limit }} 公尺</p>
  </div>
</template>
