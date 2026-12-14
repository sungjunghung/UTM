<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import MaterialIcon from '../components/MaterialIcon.vue'
import { VERTICAL } from '../stage/Stage'
import { flat, home, onMove, pointer, ready, scale, setFlat, settings, zoom } from '../core/app'

const bar = ref({ meters: 0, px: 0 })
const refresh = () => (bar.value = scale())
onMounted(() => watch(ready, (r) => r && (refresh(), onMove(refresh)), { immediate: true }))

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen().catch(() => {})
}
const CREDIT = { satellite: '影像 © Esri, Maxar', dark: '底圖 © OpenStreetMap, CARTO', light: '底圖 © OpenStreetMap, CARTO' }
</script>

<template>
  <div class="pane pointer-events-auto absolute bottom-10 left-1/2 z-20 flex h-12 -translate-x-1/2 items-center gap-1 rounded-full! px-1.5 max-[900px]:top-28 max-[900px]:right-2 max-[900px]:bottom-auto max-[900px]:left-auto max-[900px]:translate-x-0">
    <button class="pill" :aria-pressed="flat" @click="setFlat(true)">2D</button>
    <button class="pill" :aria-pressed="!flat" :title="`看高度關係（垂直放大 ${VERTICAL} 倍）`" @click="setFlat(false)">3D</button>
    <span class="mx-1 h-5 w-px bg-white/12" />
    <button class="pill size-9 px-0!" aria-label="縮小" title="縮小" @click="zoom(-1)"><MaterialIcon name="remove" /></button>
    <button class="pill size-9 px-0!" aria-label="放大" title="放大" @click="zoom(1)"><MaterialIcon name="add" /></button>
    <button class="pill size-9 px-0!" aria-label="回到工作範圍" title="回到工作範圍" @click="home"><MaterialIcon name="filter_center_focus" /></button>
    <button class="pill size-9 px-0! max-sm:hidden" aria-label="全螢幕" title="全螢幕" @click="fullscreen"><MaterialIcon name="fullscreen" /></button>
  </div>

  <footer class="pointer-events-none absolute inset-x-5 bottom-3 z-10 flex items-center justify-between gap-6 text-xs text-ink/80 [text-shadow:0_1px_3px_rgb(0_0_0/.9)] max-[900px]:hidden">
    <span>空域 © 民航局・航班 © adsb.lol・{{ CREDIT[settings.base] }}・地名 © 國土測繪中心<template v-if="!flat">・地形 © 內政部<template v-if="settings.buildings">・建物 © OpenStreetMap（樓高多為推估）</template></template></span>
    <span class="flex items-center gap-5">
      <span v-if="!flat">垂直放大 {{ VERTICAL }} 倍</span>
      <span v-if="pointer">{{ pointer[1].toFixed(4) }}°N　{{ pointer[0].toFixed(4) }}°E</span>
      <span class="flex items-center gap-2">
        {{ bar.meters >= 1000 ? `${bar.meters / 1000} 公里` : `${bar.meters} 公尺` }}
        <span class="h-1.5 border-x border-b border-ink/80" :style="{ width: `${bar.px}px` }" />
      </span>
    </span>
  </footer>
</template>
