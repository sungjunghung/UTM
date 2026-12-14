<script setup lang="ts">
import { chime, layers, settings, task, type Layer } from '../core/app'
import type { BaseMap } from '../stage/Stage'
import MaterialIcon from '../components/MaterialIcon.vue'

defineEmits<{ close: [] }>()

const BASES: { id: BaseMap; name: string }[] = [
  { id: 'satellite', name: '空照' },
  { id: 'dark', name: '深色' },
  { id: 'light', name: '淺色' },
]
const LAYERS: { id: Layer; name: string }[] = [
  { id: 'zones', name: '禁限航區' },
  { id: 'drones', name: '無人機（模擬）' },
  { id: 'flights', name: '民航機' },
]
const MARKS = [
  { id: 'places', name: '道路與地名' },
  { id: 'zoneNames', name: '空域名稱' },
  { id: 'buildings', name: '建物（3D・新竹）' },
  { id: 'trails', name: '航跡' },
  { id: 'vectors', name: '一分鐘預測線' },
] as const
const ZONES = [
  { id: 'red', name: '紅區（禁航）' },
  { id: 'yellow', name: '黃區（限航）' },
  { id: 'airport', name: '機場周邊' },
  { id: 'county', name: '縣市與設施' },
  { id: 'fir', name: '飛航情報限航區' },
] as const
</script>

<template>
  <section class="pane absolute top-14 right-0 max-h-[calc(100dvh-6rem)] w-76 max-w-[calc(100vw-1rem)] overflow-y-auto bg-[#141816]! p-5" aria-label="顯示設定" @keydown.esc="$emit('close')">
    <div class="mb-4 flex items-center justify-between">
      <h2 class="text-lg font-light">顯示設定</h2>
      <button class="pill size-9 px-0!" aria-label="關閉" @click="$emit('close')"><MaterialIcon name="close" /></button>
    </div>

    <h3 class="head mb-2">底圖</h3>
    <div class="mb-5 grid grid-cols-3 rounded-full bg-white/6 p-1" role="group" aria-label="底圖">
      <button v-for="b in BASES" :key="b.id" class="pill h-8!" :aria-pressed="settings.base === b.id" @click="settings.base = b.id">{{ b.name }}</button>
    </div>

    <h3 class="head mb-1">這個工作區顯示</h3>
    <label v-for="l in LAYERS" :key="l.id" class="flex h-10 cursor-pointer items-center justify-between text-sm">
      {{ l.name }}<input v-model="layers[task][l.id]" type="checkbox" class="toggle toggle-sm checked:border-ink checked:bg-ink checked:text-base-100" />
    </label>

    <h3 class="head mt-4 mb-1">標示</h3>
    <label v-for="m in MARKS" :key="m.id" class="flex h-10 cursor-pointer items-center justify-between text-sm">
      {{ m.name }}<input v-model="settings[m.id]" type="checkbox" class="toggle toggle-sm checked:border-ink checked:bg-ink checked:text-base-100" />
    </label>

    <template v-if="layers[task].zones">
      <h3 class="head mt-4 mb-1">空域種類</h3>
      <label v-for="z in ZONES" :key="z.id" class="flex h-10 cursor-pointer items-center justify-between text-sm">
        {{ z.name }}<input v-model="settings.filter[z.id]" type="checkbox" class="toggle toggle-sm checked:border-ink checked:bg-ink checked:text-base-100" />
      </label>
    </template>

    <h3 class="head mt-4 mb-1">提醒</h3>
    <label class="flex h-10 cursor-pointer items-center justify-between text-sm">
      新違規時發出提示音<input v-model="settings.sound" type="checkbox" class="toggle toggle-sm checked:border-ink checked:bg-ink checked:text-base-100" @change="settings.sound && chime()" />
    </label>
  </section>
</template>
