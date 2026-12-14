<script setup lang="ts">
import { computed, ref } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import { closed, drill, drones, endDrill, open, openIncident, select, selection, settings, startDrill } from '../core/app'
import { PHASE_LABEL, type Incident, type Phase } from '../core/incidents'
import { clock, duration } from '../ui/format'

const tab = ref<'alerts' | 'drones' | 'log'>('alerts')
const q = ref('')
const PHASES: Phase[] = ['now', 'soon', 'watch']
const groups = computed(() => PHASES.map((p) => ({ phase: p, list: open.value.filter((i) => i.phase === p) })).filter((g) => g.list.length))
const todo = computed(() => open.value.filter((i) => i.phase !== 'watch' && !i.notifiedAt).length)
const current = computed(() => (selection.value?.kind === 'incident' ? selection.value.id : null))
const currentDrone = computed(() => (selection.value?.kind === 'drone' ? selection.value.id : null))
const TONE: Record<Phase, string> = { now: 'text-stop', soon: 'text-hold', watch: 'text-soft' }

const phaseOf = computed(() => {
  const m = new Map<string, Phase>()
  for (const i of [...open.value].reverse()) for (const id of [i.risk.droneAId, i.risk.droneBId]) if (id) m.set(id, i.phase)
  return m
})
const RANK = { now: 4, soon: 3, watch: 2 }
const fleet = computed(() => {
  const s = q.value.trim().toUpperCase()
  return drones.value
    .filter((d) => !s || [d.callsign, d.remoteId, d.operator, d.missionType].some((t) => t.toUpperCase().includes(s)))
    .map((d) => {
      const phase = phaseOf.value.get(d.id)
      const weak = d.batteryPercent <= 30 ? '電量低' : d.linkQuality < 80 ? '訊號弱' : ''
      return { ...d, phase, weak, pinned: settings.pinned.includes(d.id), rank: phase ? RANK[phase] : weak ? 1 : 0 }
    })
    .sort((a, b) => b.rank - a.rank || Number(b.pinned) - Number(a.pinned) || a.callsign.localeCompare(b.callsign))
})
const normal = computed(() => drones.value.length - phaseOf.value.size)
const target = (i: Incident) => (i.risk.type === 'collision' ? i.risk.droneBCallsign : i.risk.zoneName)
</script>

<template>
  <div class="px-5 pt-5 pb-4">
    <h1 class="flex items-baseline gap-3">
      <span class="big text-[56px]" :class="todo ? 'text-ink' : 'text-go'">{{ todo }}</span>
      <span class="text-lg font-light">{{ todo ? '件待處理' : '件待處理，空域正常' }}</span>
    </h1>
    <p class="mt-2 text-sm text-soft">空域內 {{ drones.length }} 架無人機，{{ normal }} 架正常。<span class="text-mute">模擬資料</span></p>
  </div>

  <div class="mx-4 grid grid-cols-3 rounded-full bg-white/6 p-1" role="tablist">
    <button class="pill h-8! px-1!" role="tab" :aria-selected="tab === 'alerts'" @click="tab = 'alerts'">警示 {{ open.length }}</button>
    <button class="pill h-8! px-1!" role="tab" :aria-selected="tab === 'drones'" @click="tab = 'drones'">無人機</button>
    <button class="pill h-8! px-1!" role="tab" :aria-selected="tab === 'log'" @click="tab = 'log'">已結束 {{ closed.length }}</button>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-2 py-3">
    <template v-if="tab === 'alerts'">
      <div v-for="g in groups" :key="g.phase" class="mb-4">
        <h2 class="head px-3 pb-1" :class="TONE[g.phase]">{{ PHASE_LABEL[g.phase] }}</h2>
        <button v-for="i in g.list" :key="i.id" class="row flex items-center gap-3" :aria-current="current === i.id" @click="openIncident(i.id)">
          <span class="min-w-0 flex-1" :class="{ 'opacity-60': i.notifiedAt }">
            <span class="block text-[15px] font-medium">{{ i.title }}</span>
            <span class="block truncate text-[13px] text-soft">{{ i.risk.droneACallsign }}　{{ target(i) }}</span>
            <span v-if="i.notifiedAt" class="block text-[13px] text-go">{{ clock(i.notifiedAt, false) }} 已通報</span>
          </span>
          <span class="big shrink-0 text-right text-[30px]" :class="TONE[i.phase]">
            <template v-if="i.risk.timeToCpaSeconds !== undefined && i.phase !== 'now'">{{ Math.ceil(i.risk.timeToCpaSeconds) }}<small class="ml-0.5 text-[13px] font-normal">秒</small></template>
            <template v-else-if="i.risk.type === 'altitude-violation'">{{ Math.round(i.risk.currentAltitudeMeters ?? 0) }}<small class="ml-0.5 text-[13px] font-normal">公尺</small></template>
            <template v-else>{{ Math.max(0, Math.round((Date.now() - i.stateAt) / 1000)) }}<small class="ml-0.5 text-[13px] font-normal">秒</small></template>
          </span>
        </button>
      </div>
      <p v-if="!open.length" class="px-3 py-8 text-sm leading-relaxed text-soft">目前沒有警示。無人機接近禁航區、超過核准高度或彼此太近時，會依急迫程度列在這裡。</p>
      <p class="px-3 pt-2 text-[13px] leading-relaxed text-mute">闖入警示目前只監看 3 處：竹縣20 寶山淨水廠、竹市149 竹園超高壓變電所、竹縣32。其他禁航區不會自動告警。</p>
    </template>

    <template v-else-if="tab === 'drones'">
      <label class="mx-2 mb-2 flex h-10 items-center gap-2 rounded-full border border-white/14 px-3.5 focus-within:border-ink/60">
        <MaterialIcon name="search" :size="18" class="text-mute" />
        <input v-model="q" class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-mute" placeholder="呼號、單位或任務" aria-label="篩選無人機" />
      </label>
      <button v-for="d in fleet" :key="d.id" class="row flex items-center gap-3" :aria-current="currentDrone === d.id" @click="select({ kind: 'drone', id: d.id })">
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-1.5 text-[15px] font-medium">{{ d.callsign }}<MaterialIcon v-if="d.pinned" name="keep" :size="14" class="text-soft" /></span>
          <span class="block truncate text-[13px] text-soft">{{ d.missionType }}</span>
        </span>
        <span class="shrink-0 text-right">
          <span class="block text-[15px]">{{ Math.round(d.altitudeAglMeters) }} 公尺</span>
          <span class="block text-[13px]" :class="d.phase ? TONE[d.phase] : d.weak ? 'text-hold' : 'text-mute'">{{ d.phase ? PHASE_LABEL[d.phase] : d.weak || `電量 ${d.batteryPercent}%` }}</span>
        </span>
      </button>
      <p v-if="!fleet.length" class="px-3 py-8 text-sm text-soft">沒有符合「{{ q }}」的無人機。</p>
    </template>

    <template v-else>
      <button v-for="i in closed" :key="i.id" class="row flex items-center gap-3" :aria-current="current === i.id" @click="openIncident(i.id)">
        <span class="min-w-0 flex-1">
          <span class="block text-[15px]">{{ i.title }}<span v-if="i.nth > 1" class="ml-2 text-[13px] text-mute">第 {{ i.nth }} 次</span></span>
          <span class="block truncate text-[13px] text-soft">{{ i.risk.droneACallsign }}　{{ target(i) }}</span>
        </span>
        <span class="shrink-0 text-right text-[13px]">
          <span class="block text-soft">{{ clock(i.openedAt) }}</span>
          <span class="block" :class="i.notifiedAt ? 'text-go' : 'text-mute'">{{ i.notifiedAt ? '已通報' : duration(i.closedAt! - i.openedAt) }}</span>
        </span>
      </button>
      <p v-if="!closed.length" class="px-3 py-8 text-sm leading-relaxed text-soft">解除的警示會留在這裡，方便交班查看。重新整理頁面後會清空。</p>
    </template>
  </div>

  <div class="border-t border-hair p-3">
    <button v-if="!drill" class="btn-line w-full" title="讓兩組模擬無人機迎面接近，練習處理流程" @click="startDrill">開始碰撞演練</button>
    <button v-else class="btn-solid w-full" @click="endDrill">結束演練</button>
  </div>
</template>
