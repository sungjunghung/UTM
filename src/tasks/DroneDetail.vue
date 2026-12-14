<script setup lang="ts">
import { computed, ref } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import Attitude from '../components/drone/DroneAttitudeIndicator.vue'
import AltitudeGauge from '../ui/AltitudeGauge.vue'
import Stat from '../ui/Stat.vue'
import { drones, following, open, openIncident, settings, type Selection } from '../core/app'
import { compass } from '../services/airspace/geo'

const props = defineProps<{ selection: Extract<Selection, { kind: 'drone' }> }>()
const d = computed(() => drones.value.find((x) => x.id === props.selection.id))
const alert = computed(() => open.value.find((i) => [i.risk.droneAId, i.risk.droneBId].includes(props.selection.id)))
const limit = computed(() => d.value?.maxLegalAltitudeMeters ?? 120)
const room = computed(() => limit.value - (d.value?.altitudeAglMeters ?? 0))
const pinned = computed(() => settings.pinned.includes(props.selection.id))
const more = ref(false)
const signed = (n = 0) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`

function pin() {
  settings.pinned = pinned.value ? settings.pinned.filter((x) => x !== props.selection.id) : [...settings.pinned, props.selection.id]
}
</script>

<template>
  <div v-if="d" class="overflow-y-auto p-5">
    <h1 class="pr-10 text-[22px] font-light">{{ d.callsign }}</h1>
    <p class="mt-0.5 text-sm text-soft">{{ d.operator }}</p>
    <button v-if="alert" class="mt-3 flex w-full cursor-pointer items-center gap-2 rounded-2xl px-4 py-2.5 text-left text-sm font-medium text-[#1b0f0d]" :class="alert.phase === 'now' ? 'bg-stop' : 'bg-hold'" @click="openIncident(alert.id)">
      <MaterialIcon name="warning" :size="18" />{{ alert.title }}<MaterialIcon name="arrow_forward" :size="18" class="ml-auto" />
    </button>

    <p class="mt-5 flex items-baseline gap-2"><span class="big text-[64px]">{{ Math.round(d.altitudeAglMeters) }}</span><span class="text-lg font-light text-soft">公尺，離地高度</span></p>
    <p class="mt-2 mb-4 text-sm" :class="room < 0 ? 'text-stop' : 'text-soft'">{{ room < 0 ? `超過核准高度 ${Math.ceil(-room)} 公尺` : `距離核准高度還有 ${Math.floor(room)} 公尺` }}</p>
    <AltitudeGauge :altitude="d.altitudeAglMeters" :limit="limit" />

    <dl class="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 border-t border-hair pt-4">
      <Stat label="速度" :value="Math.round(d.speedKmh)" unit="km/h" />
      <Stat label="航向" :value="`${Math.round(d.heading)}°`" :unit="compass(d.heading).replace('方', '')" />
      <Stat label="電量" :value="d.batteryPercent" unit="%" :tone="d.batteryPercent <= 30 ? 'hold' : undefined" />
      <Stat label="訊號" :value="d.linkQuality" :unit="`%，${d.satellites} 顆衛星`" :tone="d.linkQuality < 80 ? 'hold' : undefined" />
    </dl>

    <section class="mt-5 border-t border-hair pt-4">
      <h2 class="head">任務</h2>
      <p class="mt-1 text-[15px]">{{ d.missionType }}</p>
      <ol class="mt-4 flex items-center" :aria-label="`正飛往第 ${(d.waypointIndex ?? 0) + 1} 個航點，共 ${d.waypoints.length} 個`">
        <li v-for="(_, i) in d.waypoints" :key="i" class="flex flex-1 items-center last:flex-none">
          <span class="grid size-6 shrink-0 place-items-center rounded-full border text-xs" :class="i === d.waypointIndex ? 'border-ink bg-ink font-medium text-base-100' : 'border-white/30 text-soft'">{{ i + 1 }}</span>
          <span v-if="i < d.waypoints.length - 1" class="h-px flex-1 bg-white/20" />
        </li>
      </ol>
      <p class="mt-2 text-[13px] text-mute">正飛往第 {{ (d.waypointIndex ?? 0) + 1 }} 個航點，{{ d.status }}</p>
    </section>

    <button class="mt-5 flex w-full cursor-pointer items-center justify-between border-t border-hair pt-4 text-sm text-soft hover:text-ink" :aria-expanded="more" @click="more = !more">機體與姿態<MaterialIcon :name="more ? 'expand_less' : 'expand_more'" /></button>
    <div v-if="more" class="mt-3">
      <div class="flex items-center gap-5">
        <Attitude :pitch-deg="d.pitchDeg ?? 0" :roll-deg="d.rollDeg ?? 0" :size="104" />
        <dl class="grid flex-1 gap-1 text-sm">
          <div class="flex justify-between"><dt class="text-mute">俯仰</dt><dd>{{ signed(d.pitchDeg) }}°</dd></div>
          <div class="flex justify-between"><dt class="text-mute">橫滾</dt><dd>{{ signed(d.rollDeg) }}°</dd></div>
          <div class="flex justify-between"><dt class="text-mute">升降</dt><dd>{{ signed(d.verticalRateMps) }} m/s</dd></div>
        </dl>
      </div>
      <dl class="mt-4 grid gap-1.5 text-sm">
        <div class="flex justify-between gap-4"><dt class="text-mute">識別碼</dt><dd>{{ d.remoteId }}</dd></div>
        <div class="flex justify-between gap-4"><dt class="text-mute">機型</dt><dd class="text-right">{{ d.model }}</dd></div>
        <div class="flex justify-between gap-4"><dt class="text-mute">位置</dt><dd>{{ d.latitude.toFixed(4) }}, {{ d.longitude.toFixed(4) }}</dd></div>
        <div class="flex justify-between gap-4"><dt class="text-mute">預估續航</dt><dd>約 {{ Math.round(d.batteryPercent * 0.32) }} 分鐘</dd></div>
      </dl>
    </div>

    <div class="mt-5 grid grid-cols-2 gap-2">
      <button :class="following ? 'btn-solid' : 'btn-line'" :aria-pressed="following" @click="following = !following">{{ following ? '停止跟隨' : '鏡頭跟隨' }}</button>
      <button class="btn-line" :aria-pressed="pinned" title="固定在清單前面" @click="pin"><MaterialIcon name="keep" :size="18" />{{ pinned ? '取消關注' : '關注' }}</button>
    </div>
    <p class="mt-4 text-[13px] text-mute">模擬資料</p>
  </div>
</template>
