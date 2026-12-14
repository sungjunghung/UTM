<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Stat from '../ui/Stat.vue'
import { airport, flights, following, task, type Selection } from '../core/app'
import { NM } from '../core/airports'
import { compass, distanceMeters } from '../services/airspace/geo'
import { flightInfoService, type AircraftDetails, type RouteInfo } from '../services/aircraft/flightInfoService'

const props = defineProps<{ selection: Extract<Selection, { kind: 'flight' }> }>()
const f = computed(() => flights.value.find((x) => x.hex === props.selection.id))
const airline = computed(() => (f.value ? flightInfoService.getAirline(f.value.flight) : null))
const route = ref<RouteInfo | null>(null)
const craft = ref<AircraftDetails | null>(null)
const loading = ref(true)

watch(
  () => f.value?.flight,
  async (call) => {
    if (!call) return
    loading.value = true
    route.value = await flightInfoService.getRoute(call).catch(() => null)
    loading.value = false
  },
  { immediate: true },
)
flightInfoService.getAircraftDetails(props.selection.id).then((x) => (craft.value = x)).catch(() => {})

const climb = computed(() => {
  const v = f.value?.verticalRate ?? 0
  return Math.abs(v) < 64 ? '平飛' : v > 0 ? '爬升' : '下降'
})
const nm = computed(() => (f.value ? distanceMeters(airport.value.coord, [f.value.longitude, f.value.latitude]) / NM : 0))
</script>

<template>
  <div v-if="f" class="overflow-y-auto p-5">
    <h1 class="pr-10 text-[22px] font-light">{{ f.flight }}</h1>
    <p class="mt-0.5 text-sm text-soft">{{ [airline?.nameZh, craft?.fullType ?? f.model].filter(Boolean).join('，') }}</p>

    <div v-if="route" class="mt-5 flex items-center gap-3">
      <p class="min-w-0"><span class="big block text-[44px]">{{ route.origin.iata }}</span><span class="mt-1.5 block truncate text-[13px] text-soft">{{ route.origin.city || route.origin.name }}</span></p>
      <span class="mb-5 h-px min-w-6 flex-1 bg-white/30" aria-label="飛往" />
      <p class="min-w-0 text-right"><span class="big block text-[44px]">{{ route.destination.iata }}</span><span class="mt-1.5 block truncate text-[13px] text-soft">{{ route.destination.city || route.destination.name }}</span></p>
    </div>
    <p v-else class="mt-5 text-sm text-mute">{{ loading ? '正在查起訖機場' : '查不到起訖機場' }}</p>

    <dl class="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 border-t border-hair pt-4">
      <Stat label="高度" :value="f.isGround ? '地面' : f.altitude.toLocaleString()" :unit="f.isGround ? '' : '呎'" :note="f.isGround ? '' : `約 ${Math.round(f.altitude * 0.3048).toLocaleString()} 公尺`" />
      <Stat label="地速" :value="Math.round(f.speed)" unit="節" :note="`約 ${Math.round(f.speed * 1.852)} km/h`" />
      <Stat :label="climb" :value="Math.abs(f.verticalRate).toLocaleString()" unit="呎/分" />
      <Stat label="航向" :value="`${Math.round(f.heading)}°`" :unit="compass(f.heading).replace('方', '')" />
    </dl>
    <dl class="mt-5 grid gap-1.5 border-t border-hair pt-4 text-sm">
      <div v-if="task === 'tower'" class="flex justify-between"><dt class="text-mute">距離{{ airport.name }}機場</dt><dd>{{ nm.toFixed(1) }} 浬</dd></div>
      <div class="flex justify-between"><dt class="text-mute">應答機代碼</dt><dd>{{ f.squawk }}</dd></div>
      <div class="flex justify-between"><dt class="text-mute">註冊編號</dt><dd>{{ f.registration }}</dd></div>
      <div class="flex justify-between"><dt class="text-mute">ICAO 位址</dt><dd>{{ f.hex.toUpperCase() }}</dd></div>
      <div class="flex justify-between"><dt class="text-mute">位置</dt><dd>{{ f.latitude.toFixed(3) }}, {{ f.longitude.toFixed(3) }}</dd></div>
    </dl>
    <button class="mt-5 w-full" :class="following ? 'btn-solid' : 'btn-line'" :aria-pressed="following" @click="following = !following">{{ following ? '停止跟隨' : '鏡頭跟隨' }}</button>
  </div>
  <p v-else class="p-5 pr-14 text-sm leading-relaxed text-soft">這架航機已離開接收範圍，或暫時收不到訊號。</p>
</template>
