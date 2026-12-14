<script setup lang="ts">
import { computed } from 'vue'
import { airport, flightStatus, LEG_LABEL, nearbyDrones, select, selection, settings, traffic, type Leg } from '../core/app'
import { AIRPORTS, TOWER_RANGE_NM } from '../core/airports'
import { flightInfoService } from '../services/aircraft/flightInfoService'

const ORDER: Leg[] = ['in', 'out', 'pass']
const groups = computed(() => ORDER.map((leg) => ({ leg, list: traffic.value.filter((f) => f.leg === leg) })).filter((g) => g.list.length))
const count = (leg: Leg) => traffic.value.filter((f) => f.leg === leg).length
const current = computed(() => (selection.value && 'id' in selection.value ? selection.value.id : null))
const trend = (v: number) => (v > 250 ? '↑' : v < -250 ? '↓' : '')
</script>

<template>
  <div class="px-5 pt-5 pb-4">
    <label class="relative flex items-baseline gap-2">
      <span class="sr-only">選擇機場</span>
      <select v-model="settings.airport" class="cursor-pointer appearance-none bg-transparent pr-7 text-[34px] leading-tight font-extralight outline-none focus-visible:underline">
        <option v-for="a in AIRPORTS" :key="a.code" :value="a.code" class="bg-base-200 text-base">{{ a.name }}</option>
      </select>
      <span class="material-symbols-outlined pointer-events-none -ml-7 self-center text-[22px] text-mute" aria-hidden="true">expand_more</span>
      <span class="ml-auto text-sm text-mute">{{ airport.code }}</span>
    </label>
    <dl class="mt-4 grid grid-cols-4 gap-2">
      <div v-for="l in (['in', 'out', 'ground'] as Leg[])" :key="l">
        <dd class="big text-[32px]">{{ count(l) }}</dd>
        <dt class="mt-1.5 text-[13px] text-mute">{{ LEG_LABEL[l] }}</dt>
      </div>
      <div>
        <dd class="big text-[32px]" :class="{ 'text-hold': nearbyDrones.length }">{{ nearbyDrones.length }}</dd>
        <dt class="mt-1.5 text-[13px] text-mute">無人機</dt>
      </div>
    </dl>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto border-t border-hair px-2 py-3">
    <div v-if="nearbyDrones.length" class="mb-4">
      <h2 class="head flex justify-between px-3 pb-1"><span class="text-hold">10 浬內無人機</span><span>模擬資料</span></h2>
      <button v-for="d in nearbyDrones.slice(0, 5)" :key="d.id" class="row flex items-center gap-3 py-2!" :aria-current="current === d.id" @click="select({ kind: 'drone', id: d.id })">
        <span class="min-w-0 flex-1 truncate text-[15px]">{{ d.callsign }}</span>
        <span class="text-sm text-soft">{{ Math.round(d.altitudeAglMeters) }} 公尺</span>
        <span class="w-15 text-right text-[15px]">{{ d.nm.toFixed(1) }}<small class="ml-1 text-mute">浬</small></span>
      </button>
      <p v-if="nearbyDrones.length > 5" class="px-3 pt-1 text-[13px] text-mute">另有 {{ nearbyDrones.length - 5 }} 架，請看地圖</p>
    </div>

    <div v-for="g in groups" :key="g.leg" class="mb-4">
      <h2 class="head px-3 pb-1">{{ LEG_LABEL[g.leg] }}</h2>
      <button v-for="f in g.list" :key="f.hex" class="row flex items-center gap-3 py-2!" :aria-current="current === f.hex" @click="select({ kind: 'flight', id: f.hex })">
        <span class="min-w-0 flex-1">
          <span class="block text-[15px] font-medium">{{ f.flight }}</span>
          <span class="block truncate text-[13px] text-soft">{{ flightInfoService.getAirline(f.flight)?.nameZh ?? f.model }}</span>
        </span>
        <span class="text-right text-sm text-soft">{{ Math.max(0, f.altitude).toLocaleString() }} 呎 <span class="inline-block w-3 text-ink">{{ trend(f.verticalRate) }}</span></span>
        <span class="w-15 text-right text-[15px]">{{ f.nm.toFixed(1) }}<small class="ml-1 text-mute">浬</small></span>
      </button>
    </div>

    <p v-if="flightStatus === 'loading'" class="px-3 py-6 text-sm text-soft">正在取得航班資料</p>
    <p v-else-if="flightStatus === 'error'" class="px-3 py-6 text-sm leading-relaxed text-hold">航班資料中斷，畫面上的航機位置可能已過時。系統會自動重試。</p>
    <p v-else-if="!groups.length" class="px-3 py-6 text-sm text-soft">{{ TOWER_RANGE_NM }} 浬內目前沒有航機。</p>
  </div>

  <p class="border-t border-hair px-5 py-3 text-[13px] leading-relaxed text-mute">輔助參考，不取代正式管制系統。進離場依高度與航向推估；未開啟 ADS-B 的航機不會顯示。</p>
</template>
