<script setup lang="ts">
import { computed } from 'vue'
import type { Zone } from '../services/airspace/types'

const props = defineProps<{ zone: Zone }>()
const phones = computed(() => [...new Set(props.zone.contact?.match(/\(?0\d{1,3}\)?[-\s]?\d{3,4}[-\s]?\d{3,4}(?:\s*(?:#|分機|轉)\s*\d+)?/g) ?? [])])
const mails = computed(() => [...new Set(props.zone.contact?.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [])])
/** 電話信箱另外做成可點的連結，這裡留下單位與承辦人 */
const who = computed(() => {
  let s = props.zone.contact ?? ''
  for (const x of [...phones.value, ...mails.value]) s = s.replace(x, '')
  return s.split('\n').map((l) => l.trim()).filter((l) => l && !/^(電子郵件|電話|信箱|e-?mail|tel)\s*[:：]?\s*$/i.test(l)).join('\n')
})
const tel = (p: string) => `tel:${p.replace(/(#|分機|轉)\s*/, ',').replace(/[^\d,]/g, '')}`
</script>

<template>
  <div class="text-sm leading-relaxed">
    <p v-if="zone.description" class="whitespace-pre-line text-ink">{{ zone.description }}</p>
    <p v-else class="text-soft">官方資料沒有附說明，請向主管機關確認。</p>
    <dl class="mt-4 grid gap-3">
      <div v-if="zone.authority"><dt class="text-[13px] text-mute">主管機關</dt><dd>{{ zone.authority }}<template v-if="zone.consult">，會商{{ zone.consult }}</template></dd></div>
      <div v-if="zone.contact">
        <dt class="text-[13px] text-mute">聯絡窗口</dt>
        <dd>
          <span v-if="who" class="block whitespace-pre-line">{{ who }}</span>
          <a v-for="p in phones" :key="p" :href="tel(p)" class="block text-[17px] underline decoration-white/30 underline-offset-4 hover:decoration-ink">{{ p }}</a>
          <a v-for="m in mails" :key="m" :href="`mailto:${m}`" class="block break-all underline decoration-white/30 underline-offset-4 hover:decoration-ink">{{ m }}</a>
        </dd>
      </div>
      <div v-if="zone.penalty"><dt class="text-[13px] text-mute">罰則</dt><dd class="whitespace-pre-line">{{ zone.penalty }}</dd></div>
      <div v-if="zone.validTo"><dt class="text-[13px] text-mute">有效至</dt><dd>{{ zone.validTo }}</dd></div>
    </dl>
  </div>
</template>
