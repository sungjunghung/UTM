<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import { askSpot, drones, flights, flightStatus, gotoZone, overview, query, retryZones, say, searchTick, select, settings, goTask, zoneStatus } from '../core/app'
import { AIRPORTS } from '../core/airports'
import { flightInfoService } from '../services/aircraft/flightInfoService'
import { searchPlace, type Place } from '../services/conditions'

const input = ref<HTMLInputElement>()
const places = ref<Place[] | null>(null)
const searching = ref(false)
const failed = ref(false)
watch(searchTick, () => nextTick(() => input.value?.focus()), { immediate: true })
watch(query, () => ((places.value = null), (failed.value = false)))

const s = computed(() => query.value.trim().toUpperCase())
const has = (...t: (string | undefined)[]) => t.some((x) => x?.toUpperCase().includes(s.value))
const isCoord = computed(() => /^-?\d+(\.\d+)?\s*[,，\s]\s*-?\d+(\.\d+)?$/.test(query.value.trim()))
const found = computed(() => {
  if (!s.value || isCoord.value) return null
  return {
    drones: drones.value.filter((d) => has(d.callsign, d.remoteId, d.operator, d.model, d.missionType)).slice(0, 5),
    flights: flights.value
      .filter((f) => {
        const a = flightInfoService.getAirline(f.flight)
        return has(f.flight, f.registration, f.model, f.hex, a?.nameZh, a?.nameEn)
      })
      .slice(0, 6),
    zones: overview.value.filter((z) => has(z.name)).slice(0, 6),
    airports: AIRPORTS.filter((a) => has(a.code, a.name, `${a.name}機場`)).slice(0, 4),
  }
})
const nothing = computed(() => !!found.value && !Object.values(found.value).some((l) => l.length))

async function find() {
  if (!query.value.trim()) return
  searching.value = true
  failed.value = false
  try {
    places.value = await searchPlace(query.value.trim())
    if (places.value.length === 1) pick(places.value[0])
  } catch {
    failed.value = true
  } finally {
    searching.value = false
  }
}
const pick = (p: Place) => askSpot(p.coord, p.name)

function locate() {
  navigator.geolocation?.getCurrentPosition(
    (p) => askSpot([p.coords.longitude, p.coords.latitude], '目前位置'),
    () => say('無法取得目前位置，請改用搜尋或點地圖'),
    { timeout: 8000 },
  )
}
function openAirport(code: string) {
  settings.airport = code
  goTask('tower')
}
</script>

<template>
  <form class="px-5 pt-5 pb-4" @submit.prevent="find">
    <h1 class="mb-4 text-[26px] leading-tight font-extralight">要查什麼？</h1>
    <label class="flex h-12 items-center gap-2.5 rounded-full border border-white/18 bg-white/5 px-4 focus-within:border-ink/70">
      <MaterialIcon name="search" class="text-mute" />
      <input ref="input" v-model="query" class="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-mute" placeholder="地點、呼號、航班、空域" aria-label="查詢" autocomplete="off" />
      <button v-if="query" type="button" class="cursor-pointer text-mute hover:text-ink" aria-label="清除" @click="query = ''"><MaterialIcon name="close" :size="18" /></button>
    </label>
  </form>

  <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
    <template v-if="query.trim()">
      <button class="row mb-3 flex items-center gap-3" :disabled="searching" @click="find">
        <MaterialIcon name="location_on" class="text-soft" />
        <span class="min-w-0 flex-1 truncate text-[15px]">{{ searching ? '正在查地點' : isCoord ? '查這個座標能不能飛' : `查地點「${query.trim()}」` }}</span>
        <kbd class="rounded border border-white/20 px-1.5 text-xs text-mute">Enter</kbd>
      </button>
      <p v-if="failed" class="px-3 pb-3 text-sm text-hold">地點搜尋暫時無法使用，請改點地圖或輸入座標。</p>
      <div v-if="places && !isCoord" class="mb-4">
        <h2 class="head px-3 pb-1">地點</h2>
        <button v-for="p in places" :key="p.coord.join()" class="row" @click="pick(p)">
          <span class="block text-[15px]">{{ p.name }}</span><span class="block truncate text-[13px] text-soft">{{ p.area }}</span>
        </button>
        <p v-if="!places.length" class="px-3 text-sm text-soft">找不到這個地點，可以直接點地圖。</p>
      </div>

      <template v-if="found">
        <div v-if="found.drones.length" class="mb-4">
          <h2 class="head px-3 pb-1">無人機（模擬）</h2>
          <button v-for="d in found.drones" :key="d.id" class="row" @click="select({ kind: 'drone', id: d.id })">
            <span class="block text-[15px]">{{ d.callsign }}</span><span class="block truncate text-[13px] text-soft">{{ d.operator }}</span>
          </button>
        </div>
        <div v-if="found.flights.length" class="mb-4">
          <h2 class="head px-3 pb-1">航班</h2>
          <button v-for="f in found.flights" :key="f.hex" class="row" @click="select({ kind: 'flight', id: f.hex })">
            <span class="block text-[15px]">{{ f.flight }}</span><span class="block truncate text-[13px] text-soft">{{ flightInfoService.getAirline(f.flight)?.nameZh ?? '' }} {{ f.model }}　{{ f.altitude.toLocaleString() }} 呎</span>
          </button>
        </div>
        <div v-if="found.zones.length" class="mb-4">
          <h2 class="head px-3 pb-1">禁限航區</h2>
          <button v-for="z in found.zones" :key="z.id" class="row flex items-center gap-3" @click="gotoZone(z.id, z.coord)">
            <span class="min-w-0 flex-1 truncate text-[15px]">{{ z.name }}</span><span class="text-[13px]" :class="z.level === 'red' ? 'text-stop' : 'text-hold'">{{ z.level === 'red' ? '禁航' : '限航' }}</span>
          </button>
        </div>
        <div v-if="found.airports.length" class="mb-4">
          <h2 class="head px-3 pb-1">機場</h2>
          <button v-for="a in found.airports" :key="a.code" class="row flex justify-between text-[15px]" @click="openAirport(a.code)">{{ a.name }}機場<span class="text-[13px] text-mute">{{ a.code }}</span></button>
        </div>
        <p v-if="nothing && !places" class="px-3 text-sm leading-relaxed text-soft">沒有符合的無人機、航班或空域。按 Enter 可以查地點。</p>
      </template>
    </template>

    <div v-else class="px-3 text-sm leading-relaxed text-soft">
      <p>點地圖任一處，會告訴你那裡能不能飛、受什麼限制、該找誰。</p>
      <button class="btn-line mt-4 w-full" @click="locate"><MaterialIcon name="my_location" :size="18" />查目前位置</button>
      <h2 class="head mt-6 mb-2">可以這樣查</h2>
      <button v-for="e in ['新竹科學園區', '寶山淨水廠', '長榮', 'CAA-TW-501832', '24.7543, 121.0354']" :key="e" class="row -mx-3 w-[calc(100%+1.5rem)]! text-[15px] text-ink" @click="query = e">{{ e }}</button>
    </div>
  </div>

  <div class="border-t border-hair px-5 py-3 text-[13px] text-mute">
    <p v-if="zoneStatus === 'error'" class="flex items-center justify-between gap-3 text-hold">空域資料載入失敗，地圖上可能缺少禁航區。<button class="btn-line h-8! shrink-0" @click="retryZones">重試</button></p>
    <p v-else-if="zoneStatus === 'ready'">已載入全台 {{ overview.length.toLocaleString() }} 處禁限航區<template v-if="flightStatus === 'live'">、{{ flights.length }} 架航機</template></p>
    <p v-else>正在載入禁限航區</p>
  </div>
</template>
