import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { Stage, VERTICAL, decorate, type BaseMap, type LonLat } from '../stage/Stage'
import { Overlay } from '../stage/Overlay'
import { DroneSim } from '../services/drone/DroneSim'
import type { DroneInfo } from '../services/drone/types'
import { FlightFeed, type FeedStatus } from '../services/aircraft/FlightFeed'
import type { AircraftInfo } from '../services/aircraft/types'
import { fetchOverviewZones, fetchZoneById, fetchZonesInBox } from '../services/airspace/airspaceService'
import type { Zone, ZoneFeature, ZoneFilter } from '../services/airspace/types'
import { toZone } from '../services/airspace/zoneInfo'
import { circle, distanceMeters, offset } from '../services/airspace/geo'
import monitored from '../services/airspace/monitoredZonesGeoJson.json'
import { AIRPORTS, NM, TOWER_RANGE_NM, type Airport } from './airports'
import { IncidentBook, type Incident } from './incidents'

export type Task = 'monitor' | 'tower' | 'lookup'
export type Layer = 'zones' | 'drones' | 'flights'
export type Selection =
  | { kind: 'incident'; id: number }
  | { kind: 'drone'; id: string }
  | { kind: 'flight'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'spot'; coord: LonLat; name: string }

const TASKS: Task[] = ['monitor', 'tower', 'lookup']
const STORE = 'utm:settings:v2'

// ── 設定（會記住） ─────────────────────────────
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}')
  } catch {
    return {}
  }
})()

export const settings = reactive({
  base: (saved.base ?? 'satellite') as BaseMap,
  places: saved.places ?? true,
  zoneNames: saved.zoneNames ?? true,
  buildings: saved.buildings ?? true,
  trails: saved.trails ?? true,
  vectors: saved.vectors ?? true,
  sound: saved.sound ?? false,
  airport: (saved.airport ?? 'RCPO') as string,
  pinned: (saved.pinned ?? []) as string[],
  filter: { red: true, yellow: true, airport: true, county: true, fir: true, ...saved.filter } as ZoneFilter,
})

/** 每個工作區自帶圖層，不必手動開關 */
export const layers = reactive<Record<Task, Record<Layer, boolean>>>({
  monitor: { zones: true, drones: true, flights: false },
  tower: { zones: false, drones: true, flights: true },
  lookup: { zones: true, drones: true, flights: true },
})

// ── 畫面狀態 ────────────────────────────────
const fromHash = (): Task => {
  const t = location.hash.replace('#/', '') as Task
  return TASKS.includes(t) ? t : 'monitor'
}
export const task = ref<Task>(fromHash())
export const selection = shallowRef<Selection | null>(null)
export const following = ref(false)
export const flat = ref(true)
export const ready = ref(false)
export const pointer = shallowRef<LonLat | null>(null)
export const toast = ref('')
export const query = ref('')
export const searchTick = ref(0)
export const shown = computed(() => layers[task.value])
export const airport = computed<Airport>(() => AIRPORTS.find((a) => a.code === settings.airport) ?? AIRPORTS[0])

// ── 資料 ───────────────────────────────────
export const drones = shallowRef<DroneInfo[]>([])
export const flights = shallowRef<AircraftInfo[]>([])
export const flightStatus = ref<FeedStatus>('off')
export const open = shallowRef<Incident[]>([])
export const closed = shallowRef<Incident[]>([])
export const drill = ref(false)
export const zoneStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
export const overview = shallowRef<{ id: string; name: string; level: string; coord: LonLat }[]>([])
export const zone = shallowRef<Zone | null>(null)

const sim = new DroneSim()
const book = new IncidentBook()
const feed = new FlightFeed(() => {
  flightStatus.value = feed.status
  flights.value = [...feed.flights.values()].map((f) => f.getInfo())
})
const near = new Map<string, ZoneFeature>()
let nearAt: LonLat | null = null
let stage: Stage | null = null
let overlay: Overlay | null = null
let toastTimer = 0

const VIEWS = {
  monitor: { center: [121.033, 24.748] as LonLat, zoom: 12.4 },
  taiwan: { center: [120.9, 23.75] as LonLat, zoom: 7.2 },
}

export function say(text: string): void {
  toast.value = text
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (toast.value = ''), 2400)
}

// ── 啟動 ───────────────────────────────────
export function mount(el: HTMLElement, canvas: HTMLCanvasElement): () => void {
  ready.value = false
  nearAt = null
  overview.value = []
  threatKey = ''
  const first = task.value === 'tower' ? { center: airport.value.coord, zoom: 9.6 } : VIEWS[task.value === 'lookup' ? 'taiwan' : 'monitor']
  stage = new Stage(el, { ...first, pitch: 0, bearing: 0 })
  overlay = new Overlay(canvas, stage, {
    drones: sim.drones,
    flights: feed.flights,
    state: () => ({
      task: task.value,
      layers: shown.value,
      selection: selection.value,
      incidents: open.value,
      trails: settings.trails,
      vectors: settings.vectors,
      zoneNames: settings.zoneNames && shown.value.zones,
      airport: airport.value,
    }),
    zones: near,
  })
  const map = stage.map
  if (import.meta.env.DEV) (window as any).__utm = { stage, sim, feed, select }

  map.once('style.load', () => {
    ready.value = true
    applyBase()
    applyLayers()
    sizePadding()
    loadNear()
  })
  map.on('mousemove', (e) => {
    pointer.value = [e.lngLat.lng, e.lngLat.lat]
    const hit = overlay!.hitAt(e.point)
    overlay!.hover = hit?.id ?? null
    map.getCanvas().style.cursor = hit ? 'pointer' : task.value === 'lookup' ? 'crosshair' : ''
  })
  map.on('mouseout', () => (pointer.value = null))
  map.on('click', (e) => {
    const hit = overlay!.hitAt(e.point)
    if (hit) return select({ kind: hit.kind, id: hit.id })
    if (task.value === 'lookup') return askSpot([e.lngLat.lng, e.lngLat.lat])
    const z = shown.value.zones ? stage!.zoneAt(e.point) : null
    select(z ? { kind: 'zone', id: String(z.objectid) } : null, false)
  })
  map.on('contextmenu', (e) => askSpot([e.lngLat.lng, e.lngLat.lat]))
  map.on('moveend', loadNear)
  map.on('dragstart', () => (following.value = false))

  let raf = 0
  let last = performance.now()
  let lastPublish = 0
  const loop = (t: number) => {
    const dt = Math.min((t - last) / 1000, 0.1)
    last = t
    if (sim.step(dt, t)) {
      const fresh = book.update(sim.risks, drill.value)
      if (fresh.length && settings.sound) chime()
    }
    feed.step(dt)
    if (t - lastPublish > 250) {
      lastPublish = t
      drones.value = [...sim.drones.values()].map((d) => d.getInfo())
      open.value = book.open.map((i) => ({ ...i })) // 複本才會觸發畫面更新
      if (closed.value !== book.closed) closed.value = book.closed
      if (feed.flights.size && shown.value.flights) flights.value = [...feed.flights.values()].map((f) => f.getInfo())
    }
    if (following.value && !map.isMoving()) {
      const at = positionOf(selection.value)
      if (at) map.setCenter(at)
    }
    overlay!.draw()
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)

  const onHash = () => (task.value = fromHash())
  window.addEventListener('hashchange', onHash)
  const onResize = () => sizePadding()
  window.addEventListener('resize', onResize)
  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('hashchange', onHash)
    window.removeEventListener('resize', onResize)
    feed.setActive(false)
    map.remove()
  }
}

// ── 鏡頭與圖層 ──────────────────────────────
function sizePadding(apply = true): void {
  const wide = window.innerWidth >= 900
  stage?.setPadding(
    wide
      ? { top: 72, bottom: 40, left: 372, right: selection.value ? 392 : 0 }
      : { top: 168, bottom: Math.round(window.innerHeight * 0.46), left: 0, right: 0 },
    apply,
  )
}

function applyBase(): void {
  stage?.setBase(settings.base)
  stage?.setPlaces(settings.places)
  stage?.setBuildings(settings.buildings)
}

function applyLayers(): void {
  if (!ready.value || !stage) return
  stage.setZones(shown.value.zones, settings.filter)
  if (shown.value.zones) loadOverview()
  feed.setActive(shown.value.flights)
}

export function home(): void {
  following.value = false
  sizePadding(false)
  if (task.value === 'tower') stage?.go({ center: airport.value.coord, zoom: 9.6 })
  else stage?.go(VIEWS[task.value === 'lookup' ? 'taiwan' : 'monitor'])
}

export const zoom = (d: number) => stage?.map.easeTo({ zoom: stage.map.getZoom() + d, duration: 220 })

export function setFlat(v: boolean): void {
  flat.value = v
  stage?.setFlat(v)
}

export function scale(): { meters: number; px: number } {
  if (!stage) return { meters: 0, px: 0 }
  const c = stage.map.getCenter()
  const mpp = (40075016.7 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** stage.map.getZoom())
  const raw = mpp * 110
  const unit = 10 ** Math.floor(Math.log10(raw))
  const meters = [5, 2, 1].find((n) => n * unit <= raw)! * unit
  return { meters, px: meters / mpp }
}
export const onMove = (cb: () => void) => stage?.map.on('move', cb)

// ── 選取 ───────────────────────────────────
function positionOf(s: Selection | null): LonLat | null {
  if (!s) return null
  if (s.kind === 'drone') return sim.drones.get(s.id)?.currentLonLat ?? null
  if (s.kind === 'flight') return feed.flights.get(s.id)?.currentLonLat ?? null
  if (s.kind === 'spot') return s.coord
  if (s.kind === 'incident') {
    const it = findIncident(s.id)
    return it ? (sim.drones.get(it.risk.droneAId)?.currentLonLat ?? it.risk.cpaCoordinate) : null
  }
  return null
}

export const findIncident = (id: number) => [...book.open, ...book.closed].find((i) => i.id === id) ?? null

export function select(s: Selection | null, move = true): void {
  following.value = false
  selection.value = s
  sizePadding(false)
  if (s?.kind === 'zone') openZone(s.id)
  if (s?.kind !== 'spot') stage?.setData('plan', [])
  const at = move ? positionOf(s) : null
  if (!at || !s) return
  const z = stage!.map.getZoom()
  const min = s.kind === 'flight' ? 9 : s.kind === 'spot' ? 14 : s.kind === 'incident' ? 14.4 : 13.6
  // 航機移動快，拉太近會失去周邊關係
  const zoom = s.kind === 'flight' ? Math.min(Math.max(z, min), 10.5) : Math.max(z, min)
  stage!.go({ center: [...at] as LonLat, zoom }, 900)
}

export function goTask(t: Task): void {
  if (t === task.value) return home()
  location.hash = `#/${t}`
  task.value = t
}

export function openIncident(id: number): void {
  if (task.value !== 'monitor') {
    skipHome = true
    goTask('monitor')
  }
  select({ kind: 'incident', id })
}
let skipHome = false

async function openZone(id: string): Promise<void> {
  zone.value = null
  const known = near.get(id)
  if (known) {
    zone.value = toZone(known.properties)
    return
  }
  try {
    const f = await fetchZoneById(id)
    if (f && selection.value?.kind === 'zone' && selection.value.id === id) zone.value = toZone(f.properties)
  } catch {
    say('取不到這個空域的說明，請再試一次')
    if (selection.value?.kind === 'zone') selection.value = null
  }
}

export function gotoZone(id: string, coord: LonLat): void {
  select({ kind: 'zone', id }, false)
  stage?.go({ center: coord, zoom: 14 }, 900)
}

export const askSpot = (coord: LonLat, name = '地圖選點') => select({ kind: 'spot', coord, name })

export function drawPlan(coord: LonLat, radius: number, altitude: number, color: string): void {
  stage?.setData('plan', [
    { type: 'Feature', properties: { color, top: altitude * VERTICAL }, geometry: { type: 'Polygon', coordinates: [circle(coord, radius)] } },
  ])
}

// ── 空域資料 ────────────────────────────────
let overviewLoading = false
async function loadOverview(): Promise<void> {
  if (overview.value.length || overviewLoading) return
  overviewLoading = true
  zoneStatus.value = 'loading'
  try {
    const list = (await fetchOverviewZones()).filter((f) => f.geometry)
    stage?.setData('zones-far', list.map(decorate))
    overview.value = list.map((f) => ({
      id: String(f.properties.objectid),
      name: String(f.properties['空域名稱'] ?? ''),
      level: f.properties['限制區'] === '紅區' ? 'red' : 'yellow',
      coord: middle(f),
    }))
    zoneStatus.value = 'ready'
  } catch {
    zoneStatus.value = 'error'
  } finally {
    overviewLoading = false
  }
}

export function retryZones(): void {
  nearAt = null
  loadOverview()
  loadNear()
}

export function middle(f: ZoneFeature): LonLat {
  const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]) as LonLat[]
  let [w, s, e, n] = [180, 90, -180, -90]
  for (const [x, y] of ring) [w, s, e, n] = [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)]
  return [(w + e) / 2, (s + n) / 2]
}

async function loadNear(): Promise<void> {
  if (!stage || !ready.value || !shown.value.zones || stage.map.getZoom() < 11.5) return
  const c = stage.map.getCenter()
  const at: LonLat = [c.lng, c.lat]
  if (nearAt && distanceMeters(nearAt, at) < 5000) return
  const prev = nearAt
  nearAt = at
  const R = 14000
  const [w, s] = offset(at, -R, -R)
  const [e, n] = offset(at, R, R)
  try {
    for (const f of await fetchZonesInBox([w, s, e, n])) if (f.geometry) near.set(String(f.properties.objectid), f)
    stage.setData('zones-near', [...near.values()].map(decorate))
    if (zoneStatus.value === 'error' && overview.value.length) zoneStatus.value = 'ready'
  } catch {
    nearAt = prev
    zoneStatus.value = 'error'
  }
}

// ── 警示操作 ────────────────────────────────
export function markNotified(id: number): void {
  book.markNotified(id)
  open.value = book.open.map((i) => ({ ...i }))
  closed.value = book.closed
}

export function startDrill(): void {
  sim.startDrill()
  drill.value = true
  select(null)
  stage?.go({ center: [121.038, 24.757], zoom: 13.1 }, 700)
}

export function endDrill(): void {
  sim.endDrill()
  book.dropDrill()
  drill.value = false
  select(null)
  say('演練結束，已恢復原本航線')
}

let audio: AudioContext | null = null
export function chime(): void {
  audio ??= new AudioContext()
  const at = audio.currentTime
  for (const [i, hz] of [880, 660].entries()) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, at + i * 0.18)
    gain.gain.exponentialRampToValueAtTime(0.14, at + i * 0.18 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.18 + 0.17)
    osc.connect(gain).connect(audio.destination)
    osc.start(at + i * 0.18)
    osc.stop(at + i * 0.18 + 0.18)
  }
}

// ── 塔台：以機場為中心 ─────────────────────────
export type Leg = 'in' | 'out' | 'ground' | 'pass'
export const LEG_LABEL: Record<Leg, string> = { in: '進場', out: '離場', ground: '地面', pass: '通過' }

export const traffic = computed(() => {
  const c = airport.value.coord
  return flights.value
    .map((f) => {
      const at: LonLat = [f.longitude, f.latitude]
      const nm = distanceMeters(c, at) / NM
      const toward = (Math.atan2((c[0] - at[0]) * Math.cos((at[1] * Math.PI) / 180), c[1] - at[1]) * 180) / Math.PI
      const off = Math.abs(((f.heading - toward + 540) % 360) - 180)
      let leg: Leg = 'pass'
      if (f.isGround) leg = 'ground'
      else if (f.altitude < 12000 && f.verticalRate < -250 && off < 100) leg = 'in'
      else if (f.altitude < 4000 && nm < 12 && off < 60 && f.verticalRate < 100) leg = 'in'
      else if (f.altitude < 15000 && f.verticalRate > 400 && off > 60) leg = 'out'
      return { ...f, nm, leg }
    })
    .filter((f) => f.nm <= (f.isGround ? 3 : TOWER_RANGE_NM))
    .sort((a, b) => a.nm - b.nm)
})

export const nearbyDrones = computed(() =>
  drones.value
    .map((d) => ({ ...d, nm: distanceMeters(airport.value.coord, [d.longitude, d.latitude]) / NM }))
    .filter((d) => d.nm <= 10)
    .sort((a, b) => a.nm - b.nm),
)

// ── 連動 ───────────────────────────────────
watch(task, () => {
  if (skipHome) skipHome = false
  else {
    selection.value = null
    stage?.setData('plan', [])
    home()
  }
  query.value = ''
})
watch([layers, () => settings.filter, task], applyLayers, { deep: true })
watch(() => [settings.base, settings.places, settings.buildings], applyBase)
watch(() => settings.airport, () => task.value === 'tower' && (select(null), home()))
watch(settings, () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings))
  } catch {
    // 無痕模式：不記住設定
  }
})
watch(() => !!selection.value, () => sizePadding())

/** 受影響的空域邊界加粗顯示 */
const ALIAS: Record<string, string> = { 'CAA-RED-BAOSHAN-WATER': '寶山淨水廠', 'CAA-RED-SUBSTATION': '竹園超高壓', 'CAA-YELLOW-ERCHONG': '竹縣32' }
let threatKey = ''
watch(open, (list) => {
  if (!ready.value) return
  const names = [...new Set(list.filter((i) => i.phase !== 'watch').map((i) => ALIAS[i.key.split(':')[2]]).filter(Boolean))].sort()
  const key = names.join() + shown.value.drones
  if (key === threatKey) return
  threatKey = key
  const feats = (monitored.features as unknown as ZoneFeature[]).filter((f) => names.some((n) => f.properties['空域名稱']?.includes(n)))
  stage?.setData('threat', shown.value.drones ? feats.map(decorate) : [])
})
