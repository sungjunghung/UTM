import type { Feature, FeatureCollection } from 'geojson'
import { Map as GLMap, MercatorCoordinate, setWorkerUrl, type StyleSpecification, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { TERRAIN_TILES } from './terrain'
import type { ZoneFeature, ZoneFilter } from '../services/airspace/types'
import { zoneCategory } from '../services/airspace/zoneInfo'

setWorkerUrl(workerUrl)

export type LonLat = [number, number]
export type BaseMap = 'satellite' | 'dark' | 'light'
export interface ScreenPoint {
  x: number
  y: number
}
export interface View {
  center: LonLat
  zoom: number
  pitch: number
  bearing: number
}

/** 垂直放大倍率：地形、空域體積與飛行高度一致 */
export const VERTICAL = 1.3
const DETAIL_ZOOM = 12
/** 建物圖磚只有這一級；縮得更遠就不畫 */
const BUILDING_ZOOM = 14
const RED = '#ff5a4f'
const AMBER = '#ffb340'

const CARTO_KEY = import.meta.env.VITE_CARTO_API_KEY as string | undefined
const carto = (style: string) =>
  `https://basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}@2x.png${CARTO_KEY ? `?key=${encodeURIComponent(CARTO_KEY)}` : ''}`

const empty: FeatureCollection = { type: 'FeatureCollection', features: [] }
const levelColor: any = ['match', ['get', 'level'], 'red', RED, AMBER]

const style: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false'],
      tileSize: 256,
      maxzoom: 18,
      attribution: '影像 © Esri, Maxar, Earthstar Geographics',
    },
    dark: { type: 'raster', tiles: [carto('dark_nolabels')], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap, © CARTO' },
    light: { type: 'raster', tiles: [carto('light_nolabels')], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap, © CARTO' },
    places: {
      type: 'raster',
      tiles: ['https://wmts.nlsc.gov.tw/wmts/EMAP2/default/GoogleMapsCompatible/{z}/{y}/{x}'],
      tileSize: 256,
      minzoom: 6,
      maxzoom: 18,
      bounds: [117.8, 21.4, 123.2, 26.6],
      attribution: '地名 © 內政部國土測繪中心',
    },
    dem: {
      type: 'raster-dem',
      tiles: [TERRAIN_TILES],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 13,
      attribution: '地形 © 內政部',
    },
    buildings: {
      type: 'vector',
      tiles: [`${new URL(import.meta.env.BASE_URL, location.href).href}buildings/{z}/{x}/{y}.pbf`],
      minzoom: BUILDING_ZOOM,
      maxzoom: BUILDING_ZOOM,
      bounds: [120.9, 24.68, 121.13, 24.88],
      attribution: '建物 © OpenStreetMap',
    },
    'zones-far': { type: 'geojson', data: empty },
    'zones-near': { type: 'geojson', data: empty },
    threat: { type: 'geojson', data: empty },
    plan: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#0c0f0e' } },
    {
      id: 'satellite',
      type: 'raster',
      source: 'satellite',
      paint: { 'raster-saturation': -0.62, 'raster-brightness-max': 0.62, 'raster-contrast': 0.12, 'raster-fade-duration': 200 },
    },
    { id: 'dark', type: 'raster', source: 'dark', layout: { visibility: 'none' }, paint: { 'raster-brightness-min': 0.04 } },
    { id: 'light', type: 'raster', source: 'light', layout: { visibility: 'none' } },
    { id: 'places', type: 'raster', source: 'places', paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.6, 9, 0.28, 11.5, 0.3, 13, 0.5], 'raster-saturation': -1 } },
    {
      id: 'buildings',
      type: 'fill-extrusion',
      source: 'buildings',
      'source-layer': 'building',
      minzoom: BUILDING_ZOOM,
      layout: { visibility: 'none' },
      paint: {
        'fill-extrusion-color': ['case', ['==', ['get', 'k'], 3], '#272c2a', ['interpolate', ['linear'], ['get', 'h'], 3, '#3a403d', 30, '#525956', 90, '#767e79']],
        'fill-extrusion-height': ['*', ['get', 'h'], VERTICAL],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], BUILDING_ZOOM, 0, BUILDING_ZOOM + 0.6, 0.94],
      },
    },
    { id: 'zones-far-fill', type: 'fill', source: 'zones-far', maxzoom: DETAIL_ZOOM, paint: { 'fill-color': levelColor, 'fill-opacity': 0.22 } },
    { id: 'zones-far-line', type: 'line', source: 'zones-far', minzoom: 9, maxzoom: DETAIL_ZOOM, paint: { 'line-color': levelColor, 'line-width': 0.8, 'line-opacity': 0.7 } },
    { id: 'zones-near-line', type: 'line', source: 'zones-near', minzoom: DETAIL_ZOOM, paint: { 'line-color': levelColor, 'line-width': 1, 'line-opacity': 0.6 } },
    {
      id: 'zones-near-fill',
      type: 'fill-extrusion',
      source: 'zones-near',
      minzoom: DETAIL_ZOOM,
      paint: {
        'fill-extrusion-color': levelColor,
        'fill-extrusion-opacity': 0.13,
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-vertical-gradient': false,
      },
    },
    { id: 'threat-line', type: 'line', source: 'threat', paint: { 'line-color': levelColor, 'line-width': 2.5 } },
    {
      id: 'threat-fill',
      type: 'fill-extrusion',
      source: 'threat',
      paint: { 'fill-extrusion-color': levelColor, 'fill-extrusion-opacity': 0.3, 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-vertical-gradient': false },
    },
    {
      id: 'plan-fill',
      type: 'fill-extrusion',
      source: 'plan',
      paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-opacity': 0.26, 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-vertical-gradient': false },
    },
    { id: 'plan-line', type: 'line', source: 'plan', paint: { 'line-color': ['get', 'color'], 'line-width': 1.6, 'line-dasharray': [3, 2] } },
  ],
  sky: { 'sky-color': '#0c0f0e', 'horizon-color': '#1b211e', 'fog-color': '#0c0f0e', 'fog-ground-blend': 0.6, 'horizon-fog-blend': 0.7, 'sky-horizon-blend': 0.9 },
}

/** 給地圖畫立體體積用的屬性：機場周邊黃區是「60 公尺以上禁止」，所以浮在空中 */
export function decorate(f: ZoneFeature): ZoneFeature {
  const category = zoneCategory(f.properties['空域類別名稱'])
  const level = f.properties['限制區'] === '紅區' ? 'red' : 'yellow'
  const floating = level === 'yellow' && category === 'airport'
  return {
    ...f,
    properties: { ...f.properties, level, category, base: (floating ? 60 : 0) * VERTICAL, top: 120 * VERTICAL },
  }
}

/**
 * 立體舞台：地形、影像、空域體積與鏡頭。
 * 會移動的目標由 overlay canvas 畫，透過 project() 取得真實高度的螢幕位置。
 */
export class Stage {
  public readonly map: GLMap
  public ready = false
  private matrix: ArrayLike<number> | null = null
  public flat = true
  private buildings = true
  private padding = { top: 0, right: 0, bottom: 0, left: 0 }

  constructor(container: HTMLElement, view: View) {
    this.map = new GLMap({
      container,
      style,
      ...view,
      minZoom: 5,
      maxZoom: 18,
      maxPitch: 0,
      pitchWithRotate: true,
      attributionControl: false,
      dragRotate: false,
    })
    this.map.touchZoomRotate.disableRotation()
    this.map.keyboard.disableRotation()
    this.map.once('style.load', () => {
      this.map.addLayer({
        id: 'camera-probe',
        type: 'custom',
        renderingMode: '3d',
        render: (_gl, o) => {
          this.matrix = o.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>
        },
      })
      this.ready = true
      this.volumes()
    })
  }

  /** altitude：海拔公尺（未放大） */
  public project(lon: number, lat: number, altitude = 0): ScreenPoint | null {
    const m = this.matrix
    if (!m) return null
    const c = MercatorCoordinate.fromLngLat([lon, lat], altitude * VERTICAL)
    const w = m[3] * c.x + m[7] * c.y + m[11] * c.z + m[15]
    if (w <= 0) return null
    const { clientWidth, clientHeight } = this.map.getCanvas()
    return {
      x: (((m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12]) / w) * 0.5 + 0.5) * clientWidth,
      y: (0.5 - ((m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13]) / w) * 0.5) * clientHeight,
    }
  }

  /** 地面海拔公尺（未放大） */
  public ground(lon: number, lat: number): number {
    return this.flat ? 0 : (this.map.queryTerrainElevation([lon, lat]) ?? 0) / VERTICAL
  }

  public setBase(base: BaseMap): void {
    for (const id of ['satellite', 'dark', 'light']) this.map.setLayoutProperty(id, 'visibility', id === base ? 'visible' : 'none')
    // 地名圖磚是深字白邊；深色底圖反轉成淺字
    const invert = base !== 'light'
    this.map.setPaintProperty('places', 'raster-brightness-min', invert ? 1 : 0)
    this.map.setPaintProperty('places', 'raster-brightness-max', invert ? 0 : 1)
  }

  public setPlaces(on: boolean): void {
    this.map.setLayoutProperty('places', 'visibility', on ? 'visible' : 'none')
  }

  public setBuildings(on: boolean): void {
    this.buildings = on
    this.volumes()
  }

  public setZones(on: boolean, f: ZoneFilter): void {
    const levels = [f.red && 'red', f.yellow && 'yellow'].filter(Boolean)
    const cats = (['airport', 'county', 'fir'] as const).filter((c) => f[c])
    const filter: any = ['all', ['in', ['get', 'level'], ['literal', levels]], ['in', ['get', 'category'], ['literal', cats]]]
    for (const id of ['zones-far-fill', 'zones-far-line', 'zones-near-line', 'zones-near-fill']) {
      this.map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
      this.map.setFilter(id, filter)
    }
  }

  public setData(source: 'zones-far' | 'zones-near' | 'threat' | 'plan', features: Feature[]): void {
    this.map.getSource<GeoJSONSource>(source)?.setData({ type: 'FeatureCollection', features })
  }

  public zoneAt(p: ScreenPoint): Record<string, any> | null {
    const layers = ['threat-fill', 'zones-near-fill', 'zones-far-fill'].filter((id) => this.map.getLayer(id))
    const hits = this.map.queryRenderedFeatures([p.x, p.y], { layers })
    return (hits.find((h) => h.properties.level === 'red') ?? hits[0])?.properties ?? null
  }

  /** 2D 畫平面範圍；3D 才畫出高度 */
  private volumes(): void {
    this.map.setLayoutProperty('buildings', 'visibility', this.buildings && !this.flat ? 'visible' : 'none')
    const h = (key: string): any => (this.flat ? 0 : ['get', key])
    for (const id of ['zones-near-fill', 'threat-fill', 'plan-fill']) {
      this.map.setPaintProperty(id, 'fill-extrusion-height', h('top'))
      if (id !== 'plan-fill') this.map.setPaintProperty(id, 'fill-extrusion-base', h('base'))
    }
  }

  /** 2D 正北朝上；3D 開啟地形與傾斜 */
  public setFlat(flat: boolean): void {
    this.flat = flat
    this.volumes()
    this.map.setTerrain(flat ? null : { source: 'dem', exaggeration: VERTICAL })
    if (flat) {
      this.map.dragRotate.disable()
      this.map.touchZoomRotate.disableRotation()
      this.map.easeTo({ pitch: 0, bearing: 0, duration: 500 })
      this.map.once('moveend', () => this.flat && this.map.setMaxPitch(0))
    } else {
      this.map.setMaxPitch(72)
      this.map.dragRotate.enable()
      this.map.touchZoomRotate.enableRotation()
      this.map.easeTo({ pitch: 55, bearing: -18, duration: 700 })
    }
  }

  public go(view: Partial<View>, duration = 1400): void {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const target = { ...view, ...(this.flat ? { pitch: 0, bearing: 0 } : {}), padding: this.padding }
    if (reduce) this.map.jumpTo(target)
    else this.map.flyTo({ ...target, duration, essential: true })
  }

  /** 面板佔掉的範圍。鏡頭正在移動時，由那次移動帶到新位置 */
  public setPadding(p: { top: number; right: number; bottom: number; left: number }, apply = true): void {
    this.padding = p
    if (apply && !this.map.isMoving()) this.map.easeTo({ padding: p, duration: 300 })
  }
}
