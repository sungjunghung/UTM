<script setup lang="ts">
import { computed } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import Stat from '../ui/Stat.vue'
import { closed, drones, following, markNotified, open, say, select, type Selection } from '../core/app'
import { PHASE_LABEL } from '../core/incidents'
import { clock, copy, duration } from '../ui/format'

const props = defineProps<{ selection: Extract<Selection, { kind: 'incident' }> }>()
const it = computed(() => [...open.value, ...closed.value].find((i) => i.id === props.selection.id) ?? null)
const r = computed(() => it.value?.risk)
const live = computed(() => !!it.value && !it.value.closedAt)
const pick = (id?: string) => drones.value.find((d) => d.id === id)
const a = computed(() => pick(r.value?.droneAId))
const b = computed(() => pick(r.value?.droneBId))
const tone = computed(() => (!live.value ? 'text-soft' : it.value!.phase === 'now' ? 'text-stop' : it.value!.phase === 'soon' ? 'text-hold' : 'text-ink'))

const hero = computed(() => {
  const x = r.value
  if (!it.value || !x) return { value: '', unit: '', note: '' }
  if (!live.value) return { value: duration(it.value.closedAt! - it.value.openedAt), unit: '', note: '持續時間' }
  if (x.type === 'altitude-violation') {
    const diff = (x.currentAltitudeMeters ?? 0) - (x.maxLegalAltitudeMeters ?? 0)
    return { value: `${Math.abs(Math.round(diff))}`, unit: '公尺', note: diff > 0 ? '超過核准高度' : '距離核准高度' }
  }
  if (x.stage === 'breached') return { value: duration(Math.max(0, Date.now() - it.value.stateAt)), unit: '', note: '已在禁航區內' }
  return { value: `${Math.ceil(x.timeToCpaSeconds ?? 0)}`, unit: '秒後', note: x.type === 'collision' ? `最近距離 ${Math.round(x.cpaDistanceMeters ?? 0)} 公尺` : '進入禁航區' }
})

async function report() {
  const i = it.value
  const d = a.value
  if (!i || !d) return
  const lines = [
    `【空域警示】${i.title}${i.drill ? '（演練）' : ''}`,
    `時間：${clock(Date.now())}`,
    `無人機：${d.callsign}（${d.remoteId}）`,
    `操作單位：${d.operator}`,
    `位置：${d.latitude.toFixed(5)}, ${d.longitude.toFixed(5)}，高度 ${Math.round(d.altitudeAglMeters)} 公尺`,
    i.risk.zoneName ? `相關空域：${i.risk.zoneName}` : `另一架：${b.value?.callsign}（${b.value?.remoteId}，${b.value?.operator}）`,
    `請求：${i.risk.advisoryText}`,
    '（模擬資料）',
  ]
  say((await copy(lines.join('\n'))) ? '通報內容已複製' : '瀏覽器不允許複製，請手動選取')
}
</script>

<template>
  <div v-if="it && r" class="overflow-y-auto p-5">
    <p class="text-sm" :class="tone">{{ live ? PHASE_LABEL[it.phase] : `${clock(it.closedAt!)} 已解除` }}<span v-if="it.drill" class="ml-2 text-soft">演練</span></p>
    <h1 class="mt-1 pr-10 text-[22px] font-light">{{ it.title }}</h1>

    <p class="mt-5 flex items-baseline gap-2" :class="tone">
      <span class="big text-[64px]">{{ hero.value }}</span><span class="text-lg font-light">{{ hero.unit }}</span>
    </p>
    <p class="mt-2 text-sm text-soft">{{ hero.note }}<template v-if="it.nth > 1">，這架今天第 {{ it.nth }} 次</template></p>

    <p v-if="live" class="mt-5 rounded-2xl bg-white/7 px-4 py-3 text-[15px] leading-relaxed">{{ r.advisoryText }}</p>
    <div v-if="live || !it.notifiedAt" class="mt-3 grid grid-cols-2 gap-2">
      <button class="btn-solid" @click="report"><MaterialIcon name="content_copy" :size="18" />複製通報內容</button>
      <button class="btn-line" :disabled="!!it.notifiedAt" @click="markNotified(it.id)"><MaterialIcon name="check" :size="18" />{{ it.notifiedAt ? '已通報' : '標記已通報' }}</button>
    </div>

    <section v-for="d in [a, b].filter((x) => !!x)" :key="d.id" class="mt-6 border-t border-hair pt-4">
      <button class="group flex w-full cursor-pointer items-center justify-between text-left" @click="select({ kind: 'drone', id: d.id })">
        <span><span class="block text-[17px]">{{ d.callsign }}</span><span class="block text-[13px] text-soft">{{ d.operator }}</span></span>
        <MaterialIcon name="arrow_outward" class="text-mute group-hover:text-ink" />
      </button>
      <dl class="mt-3 grid grid-cols-3 gap-3">
        <Stat label="高度" :value="Math.round(d.altitudeAglMeters)" unit="公尺" />
        <Stat label="速度" :value="Math.round(d.speedKmh)" unit="km/h" />
        <Stat label="航向" :value="`${Math.round(d.heading)}°`" />
      </dl>
    </section>
    <p v-if="r.zoneName" class="mt-5 border-t border-hair pt-4 text-sm text-soft">相關空域<span class="mt-0.5 block text-[15px] text-ink">{{ r.zoneName }}</span></p>

    <section class="mt-5 border-t border-hair pt-4">
      <h2 class="head mb-2">經過</h2>
      <ol class="space-y-1.5 text-sm">
        <li v-for="(l, n) in it.log" :key="n" class="flex gap-4"><time class="text-mute">{{ clock(l.at) }}</time>{{ l.text }}</li>
      </ol>
    </section>
    <button v-if="live" class="btn-line mt-5 w-full" :aria-pressed="following" @click="following = !following">{{ following ? '停止跟隨' : '鏡頭跟隨這架' }}</button>
  </div>
  <p v-else class="p-5 pr-14 text-sm text-soft">這件警示已不在紀錄中。</p>
</template>
