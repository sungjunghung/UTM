<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import SettingsPanel from './SettingsPanel.vue'
import { drill, goTask, open, openIncident, searchTick, task, type Task } from '../core/app'
import { clock } from './format'

const TABS: { id: Task; name: string; hint: string }[] = [
  { id: 'monitor', name: '空域監控', hint: '警示處理與無人機動態' },
  { id: 'tower', name: '塔台輔助', hint: '機場周邊航機與無人機' },
  { id: 'lookup', name: '快速查詢', hint: '地點能不能飛、這架是誰、找誰聯絡' },
]

const top = computed(() => open.value.find((i) => !i.notifiedAt && i.phase !== 'watch') ?? null)
const rest = computed(() => open.value.filter((i) => !i.notifiedAt && i.phase !== 'watch').length - 1)
const showSettings = ref(false)
const now = ref(Date.now())
const timer = setInterval(() => (now.value = Date.now()), 1000)
const menu = ref<HTMLElement>()
const outside = (e: PointerEvent) => !menu.value?.contains(e.target as Node) && (showSettings.value = false)
const esc = (e: KeyboardEvent) => e.key === 'Escape' && (showSettings.value = false)
window.addEventListener('pointerdown', outside)
window.addEventListener('keydown', esc)
onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('pointerdown', outside)
  window.removeEventListener('keydown', esc)
})

function search() {
  goTask('lookup')
  searchTick.value++
}
</script>

<template>
  <header class="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-3 p-4 max-[900px]:flex-wrap max-[900px]:gap-2 max-[900px]:p-2">
    <nav class="pane pointer-events-auto flex h-12 items-center gap-1 rounded-full! pr-1.5 pl-5 max-sm:pl-1.5" aria-label="工作區">
      <span class="mr-3 text-[17px] font-light tracking-[0.18em] max-sm:hidden">UTM</span>
      <a
        v-for="t in TABS"
        :key="t.id"
        class="pill max-sm:px-2.5!"
        :href="`#/${t.id}`"
        :title="t.hint"
        :aria-current="task === t.id ? 'page' : undefined"
        @click.prevent="goTask(t.id)"
        >{{ t.name }}</a
      >
    </nav>

    <!-- 不分工作區：目前最急、還沒通報的一件 -->
    <button
      v-if="top"
      class="pointer-events-auto flex h-12 min-w-0 cursor-pointer items-center gap-3 rounded-full px-5 text-sm max-[900px]:order-last max-[900px]:h-11 max-[900px]:basis-full font-medium text-[#1b0f0d] transition-colors"
      :class="top.phase === 'now' ? 'bg-stop hover:bg-[#ff8379]' : 'bg-hold hover:bg-[#ffc266]'"
      :title="'前往處理'"
      @click="openIncident(top.id)"
    >
      <MaterialIcon name="warning" :size="20" />
      <span class="whitespace-nowrap">{{ top.title }}</span>
      <span class="truncate font-normal">{{ top.risk.droneACallsign }}</span>
      <span v-if="top.phase === 'soon' && top.risk.timeToCpaSeconds" class="w-11 text-right whitespace-nowrap">{{ Math.ceil(top.risk.timeToCpaSeconds) }} 秒</span>
      <span v-if="rest > 0" class="ml-auto font-normal whitespace-nowrap">另有 {{ rest }} 件</span>
    </button>
    <p v-else class="pane flex h-12 items-center gap-2.5 rounded-full! px-5 text-sm text-soft max-lg:hidden">
      <span class="size-2 rounded-full bg-go" />沒有待處理的警示
    </p>
    <p v-if="drill" class="flex h-12 items-center rounded-full border border-dashed border-ink/60 bg-base-100/80 px-5 text-sm max-md:hidden">演練中</p>

    <div ref="menu" class="pane pointer-events-auto relative ml-auto flex h-12 items-center gap-1 rounded-full! px-1.5">
      <button class="pill max-sm:hidden" title="快速查詢（按 / 開啟）" @click="search">
        <MaterialIcon name="search" /><span class="max-xl:hidden">查詢</span><kbd class="rounded border border-white/20 px-1.5 text-xs max-xl:hidden">/</kbd>
      </button>
      <button class="pill" :aria-pressed="showSettings" title="顯示設定" @click="showSettings = !showSettings">
        <MaterialIcon name="tune" /><span class="max-xl:hidden">顯示設定</span>
      </button>
      <time class="px-3 text-sm font-light tabular-nums max-md:hidden" title="臺北時間">{{ clock(now) }}</time>
      <SettingsPanel v-if="showSettings" @close="showSettings = false" />
    </div>
  </header>
</template>
