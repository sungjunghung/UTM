<script setup lang="ts">
import { zone, type Selection } from '../core/app'
import ZoneFacts from './ZoneFacts.vue'

defineProps<{ selection: Extract<Selection, { kind: 'zone' }> }>()
</script>

<template>
  <div class="overflow-y-auto p-5">
    <template v-if="zone">
      <p class="text-sm" :class="zone.level === 'red' ? 'text-stop' : 'text-hold'">{{ zone.level === 'red' ? '禁航區' : '限航區' }}<template v-if="zone.capped60">，60 公尺以上禁止</template><template v-else-if="zone.conditional">，有條件開放</template></p>
      <h1 class="mt-1 mb-5 pr-10 text-[22px] leading-snug font-light">{{ zone.name }}</h1>
      <ZoneFacts :zone="zone" />
      <p class="mt-5 border-t border-hair pt-4 text-[13px] text-mute">資料來源：民航局遙控無人機空域圖資</p>
    </template>
    <p v-else class="pr-12 text-sm text-soft">正在取得空域說明</p>
  </div>
</template>
