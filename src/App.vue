<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, type Component } from 'vue'
import TopBar from './ui/TopBar.vue'
import MapControls from './ui/MapControls.vue'
import MonitorList from './tasks/MonitorList.vue'
import TowerList from './tasks/TowerList.vue'
import LookupList from './tasks/LookupList.vue'
import IncidentDetail from './tasks/IncidentDetail.vue'
import DroneDetail from './tasks/DroneDetail.vue'
import FlightDetail from './tasks/FlightDetail.vue'
import ZoneDetail from './tasks/ZoneDetail.vue'
import SpotDetail from './tasks/SpotDetail.vue'
import MaterialIcon from './components/MaterialIcon.vue'
import { goTask, mount, ready, searchTick, select, selection, task, toast, type Selection, type Task } from './core/app'

const el = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
let off = () => {}

const LISTS: Record<Task, Component> = { monitor: MonitorList, tower: TowerList, lookup: LookupList }
const DETAILS: Record<Selection['kind'], Component> = {
  incident: IncidentDetail, drone: DroneDetail, flight: FlightDetail, zone: ZoneDetail, spot: SpotDetail,
}
const key = computed(() => {
  const s = selection.value
  return s ? `${s.kind}:${'id' in s ? s.id : s.coord.join()}` : ''
})

function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  const typing = el.matches('input, textarea, select')
  if (e.key === '/' && (!typing || !el.value)) {
    e.preventDefault()
    if (task.value !== 'lookup') goTask('lookup')
    searchTick.value++
  } else if (e.key === 'Escape' && !typing) select(null)
}

onMounted(() => {
  off = mount(el.value!, canvas.value!)
  window.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  off()
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="relative h-dvh w-screen overflow-hidden">
    <div ref="el" class="absolute! inset-0" aria-label="空域地圖" />
    <canvas ref="canvas" class="pointer-events-none absolute inset-0 size-full" />
    <p v-if="!ready" class="absolute inset-0 grid place-items-center text-sm text-soft">地圖載入中</p>

    <TopBar />

    <!-- 左邊找 -->
    <section
      class="pane absolute top-20 bottom-10 left-4 z-20 flex w-85 flex-col overflow-hidden max-[900px]:inset-x-2 max-[900px]:top-auto max-[900px]:bottom-2 max-[900px]:h-[44dvh] max-[900px]:w-auto"
      :class="{ 'max-[900px]:hidden': selection }"
    >
      <component :is="LISTS[task]" />
    </section>

    <!-- 右邊看 -->
    <Transition name="sheet">
      <section
        v-if="selection"
        class="pane absolute top-20 right-4 z-20 flex max-h-[calc(100dvh-7.5rem)] w-90 flex-col overflow-hidden max-[900px]:inset-x-2 max-[900px]:top-auto max-[900px]:bottom-2 max-[900px]:h-[44dvh] max-[900px]:w-auto"
        aria-label="詳細內容"
      >
        <button class="pill absolute top-3 right-3 z-10 size-9 px-0!" aria-label="關閉" title="關閉（Esc）" @click="select(null)"><MaterialIcon name="close" /></button>
        <component :is="DETAILS[selection.kind]" :key="key" :selection="selection" />
      </section>
    </Transition>

    <MapControls />

    <p
      v-if="toast"
      role="status"
      class="absolute bottom-28 left-1/2 z-40 -translate-x-1/2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-base-100 shadow-xl"
    >
      {{ toast }}
    </p>
  </main>
</template>
