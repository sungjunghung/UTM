<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import Stat from '../ui/Stat.vue'
import ZoneFacts from './ZoneFacts.vue'
import { drawPlan, flights, flightStatus, say, type Selection } from '../core/app'
import { compass, distanceMeters } from '../services/airspace/geo'
import { evaluate, inServiceArea, loadAround, UNKNOWN } from '../services/airspace/preflight'
import type { ZoneFeature } from '../services/airspace/types'
import { fetchWind, sunTimes, type Wind } from '../services/conditions'
import { clock, copy, distance } from '../ui/format'

const props = defineProps<{ selection: Extract<Selection, { kind: 'spot' }> }>()
const coord = props.selection.coord
const inside = inServiceArea(coord)
const features = shallowRef<ZoneFeature[] | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const wind = ref<Wind | null>(null)
const altitude = ref(60)
const radius = ref(200)
const opened = ref<string | null>(null)

async function load() {
  status.value = 'loading'
  try {
    features.value = await loadAround(coord)
    status.value = 'ready'
  } catch {
    status.value = 'error'
  }
}
onMounted(() => {
  if (!inside) return
  load()
  fetchWind(coord).then((w) => (wind.value = w))
})

const result = computed(() => (features.value ? evaluate(features.value, coord, altitude.value, radius.value) : UNKNOWN))
const COLOR = { clear: '#c5ee5b', check: '#ffb340', stop: '#ff6a5f', unknown: '#b9c0b9' }
const TONE = { clear: 'text-go', check: 'text-hold', stop: 'text-stop', unknown: 'text-ink' }
watch([result, altitude, radius, status], () => inside && status.value !== 'loading' && drawPlan(coord, radius.value, altitude.value, COLOR[result.value.verdict]), { immediate: true })
watch(status, () => (opened.value = result.value.hits[0]?.zone.id ?? null))

const sun = sunTimes(new Date(), coord)
const day = computed(() => {
  const n = Date.now()
  return n > sun.sunrise.getTime() && n < sun.sunset.getTime()
})
/** 低於 3,000 呎、10 公里內的航機 */
const low = computed(() =>
  flights.value
    .filter((f) => !f.isGround && f.altitude < 3000)
    .map((f) => ({ ...f, m: distanceMeters(coord, [f.longitude, f.latitude]) }))
    .filter((f) => f.m < 10000)
    .sort((a, b) => a.m - b.m),
)

async function copyAll() {
  const r = result.value
  const text = [
    `地點：${props.selection.name}（${coord[1].toFixed(5)}, ${coord[0].toFixed(5)}）`,
    `條件：高度 ${altitude.value} 公尺，半徑 ${radius.value} 公尺`,
    `結果：${r.headline}。${r.reason}`,
    ...r.hits.map((h) => `\n${h.zone.name}\n${h.zone.description ?? ''}\n${h.zone.contact ?? ''}`),
    `\n查詢時間：${clock(Date.now())}，以民航局公告為準`,
  ].join('\n')
  say((await copy(text)) ? '查詢結果已複製' : '瀏覽器不允許複製，請手動選取')
}
</script>

<template>
  <div class="overflow-y-auto p-5">
    <p class="pr-10 text-sm text-soft">{{ selection.name }}<span class="ml-2 text-mute">{{ coord[1].toFixed(4) }}, {{ coord[0].toFixed(4) }}</span></p>

    <p v-if="!inside" class="mt-4 text-[15px] leading-relaxed">這裡不在查詢範圍內。空域資料只涵蓋臺灣與離島。</p>
    <template v-else>
      <div aria-live="polite">
        <h1 v-if="status === 'loading'" class="mt-2 text-[34px] font-extralight text-mute">查詢中</h1>
        <template v-else>
          <h1 class="mt-2 text-[38px] leading-tight font-extralight" :class="TONE[result.verdict]">{{ result.headline }}</h1>
          <p class="mt-2 text-[15px] leading-relaxed">{{ result.reason }}</p>
          <button v-if="status === 'error'" class="btn-solid mt-4 w-full" @click="load">重新查詢</button>
        </template>
      </div>

      <div class="mt-5 grid gap-4 border-t border-hair pt-4">
        <label class="text-sm"><span class="flex justify-between"><span class="text-mute">飛行高度</span>{{ altitude }} 公尺</span>
          <input v-model.number="altitude" type="range" min="10" max="120" step="5" class="range range-xs mt-2 w-full text-ink [--range-bg:rgb(255_255_255/.14)]" /></label>
        <label class="text-sm"><span class="flex justify-between"><span class="text-mute">活動半徑</span>{{ radius }} 公尺</span>
          <input v-model.number="radius" type="range" min="50" max="1000" step="50" class="range range-xs mt-2 w-full text-ink [--range-bg:rgb(255_255_255/.14)]" /></label>
      </div>

      <section v-if="result.hits.length" class="mt-5 border-t border-hair pt-4">
        <h2 class="head mb-1">範圍內的空域</h2>
        <div v-for="h in result.hits" :key="h.zone.id" class="border-b border-hair last:border-0">
          <button class="flex w-full cursor-pointer items-center gap-3 py-3 text-left" :aria-expanded="opened === h.zone.id" @click="opened = opened === h.zone.id ? null : h.zone.id">
            <span class="min-w-0 flex-1"><span class="block text-[15px]">{{ h.zone.name }}</span><span class="block text-[13px]" :class="TONE[h.verdict]">{{ h.why }}</span></span>
            <MaterialIcon :name="opened === h.zone.id ? 'expand_less' : 'expand_more'" class="text-mute" />
          </button>
          <ZoneFacts v-if="opened === h.zone.id" :zone="h.zone" class="pb-4" />
        </div>
      </section>

      <section class="mt-5 border-t border-hair pt-4">
        <h2 class="head mb-3">現場條件</h2>
        <dl class="grid grid-cols-2 gap-x-3 gap-y-4">
          <Stat v-if="wind" label="地面風速" :value="wind.speed.toFixed(1)" unit="m/s" :note="`陣風 ${wind.gust.toFixed(1)}，${compass(wind.from)}來`" />
          <Stat v-else label="地面風速" value="無資料" />
          <Stat :label="day ? '日落' : '日出'" :value="clock((day ? sun.sunset : sun.sunrise).getTime(), false)" :note="day ? '日落後一般不得飛行' : '現在不在日出至日落之間'" />
          <Stat v-if="result.nearest" label="最近的禁航區" :value="distance(result.nearest.meters)" :note="`${compass(result.nearest.bearing)}，${result.nearest.zone.name}`" class="col-span-2 [&_p]:whitespace-normal" />
          <Stat label="附近低空航機" :value="flightStatus === 'live' ? low.length : '無資料'" :unit="flightStatus === 'live' ? '架' : ''" :note="low[0] ? `最近 ${low[0].flight}，${distance(low[0].m)}` : '10 公里內，3,000 呎以下'" class="col-span-2" />
        </dl>
      </section>

      <div class="mt-5 grid gap-2">
        <button class="btn-line" :disabled="status !== 'ready'" @click="copyAll"><MaterialIcon name="content_copy" :size="18" />複製查詢結果</button>
        <a class="btn-line" href="https://drone.caa.gov.tw/" target="_blank" rel="noopener">民航局遙控無人機系統<MaterialIcon name="arrow_outward" :size="18" /></a>
      </div>
      <p class="mt-4 text-[13px] leading-relaxed text-mute">供查詢參考，以民航局最新公告為準。未涵蓋國家公園、臨時管制等其他規定。</p>
    </template>
  </div>
</template>
