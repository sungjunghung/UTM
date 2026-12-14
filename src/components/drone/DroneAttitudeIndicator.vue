<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ pitchDeg: number; rollDeg: number; size?: number }>(), { size: 104 })
const shift = computed(() => Math.max(-40, Math.min(40, props.pitchDeg)) * 1.1)
</script>

<template>
  <svg :width="size" :height="size" viewBox="-52 -52 104 104" class="shrink-0" role="img" :aria-label="`俯仰 ${pitchDeg.toFixed(1)} 度，橫滾 ${rollDeg.toFixed(1)} 度`">
    <defs><clipPath id="adi"><circle r="46" /></clipPath></defs>
    <circle r="46" fill="rgb(255 255 255 / .05)" />
    <g clip-path="url(#adi)">
      <g :transform="`rotate(${-rollDeg}) translate(0 ${shift})`">
        <rect x="-110" y="0" width="220" height="160" fill="rgb(255 255 255 / .16)" />
        <line x1="-110" x2="110" stroke="#f3f5f1" stroke-width="1.2" />
        <g stroke="#f3f5f1" stroke-opacity=".55" stroke-width="1">
          <line v-for="d in [-20, -10, 10, 20]" :key="d" :x1="Math.abs(d) === 10 ? -8 : -13" :x2="Math.abs(d) === 10 ? 8 : 13" :y1="d * 1.1" :y2="d * 1.1" />
        </g>
      </g>
    </g>
    <circle r="46" fill="none" stroke="rgb(255 255 255 / .22)" />
    <g stroke="#f3f5f1" stroke-width="1" :transform="`rotate(${-rollDeg})`">
      <line v-for="a in [-60, -30, 0, 30, 60]" :key="a" y1="-46" :y2="a ? -42 : -39" :transform="`rotate(${a})`" />
    </g>
    <path d="M-26 0H-10L0 7L10 0H26" fill="none" stroke="#c5ee5b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
