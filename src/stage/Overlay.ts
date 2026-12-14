import type { Stage, ScreenPoint, LonLat } from './Stage'
import type { DroneEntity } from '../services/drone/DroneEntity'
import type { AircraftEntity } from '../services/aircraft/AircraftEntity'
import type { ZoneFeature } from '../services/airspace/types'
import type { Incident, Phase } from '../core/incidents'
import type { Layer, Selection, Task } from '../core/app'
import { NM, RINGS_NM, type Airport } from '../core/airports'
import { circle, offset } from '../services/airspace/geo'

const INK = '#f3f5f1'
const DARK = 'rgba(12,15,14,.82)'
const PHASE: Record<Phase, string> = { now: '#ff6a5f', soon: '#ffb340', watch: '#ffd58f' }
const FONT = '"Geist Variable", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif'

interface State {
  task: Task
  layers: Record<Layer, boolean>
  selection: Selection | null
  incidents: Incident[]
  trails: boolean
  vectors: boolean
  zoneNames: boolean
  airport: Airport
}
interface Sources {
  drones: Map<string, DroneEntity>
  flights: Map<string, AircraftEntity>
  zones: Map<string, ZoneFeature>
  state: () => State
}
interface Hit extends ScreenPoint {
  kind: 'drone' | 'flight'
  id: string
}
interface Tag {
  at: ScreenPoint
  lines: [string, string]
  color: string
  rank: number
  solid: boolean
}
type Box = [number, number, number, number]

/** 會移動的目標：標牌、一分鐘預測線、航跡、距離圈 */
export class Overlay {
  public hover: string | null = null
  private canvas: HTMLCanvasElement
  private stage: Stage
  private src: Sources
  private ctx: CanvasRenderingContext2D
  private hits: Hit[] = []
  private labelAt = new Map<string, { at: LonLat; span: number }>()

  constructor(canvas: HTMLCanvasElement, stage: Stage, src: Sources) {
    this.canvas = canvas
    this.stage = stage
    this.src = src
    this.ctx = canvas.getContext('2d')!
  }

  public hitAt(p: ScreenPoint): Hit | null {
    let best: Hit | null = null
    let min = 18
    for (const h of this.hits) {
      const d = Math.hypot(h.x - p.x, h.y - p.y)
      if (d < min) [min, best] = [d, h]
    }
    return best
  }

  public draw(): void {
    const { canvas, ctx, stage } = this
    const dpr = window.devicePixelRatio || 1
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    this.hits = []
    if (!stage.ready) return

    const s = this.src.state()
    const tags: Tag[] = []
    const boxes: Box[] = w >= 900 ? [[0, 0, 362, h], [0, 0, w, 72]] : [[0, 0, w, 168], [0, h * 0.54, w, h]]
    if (s.task === 'tower') this.rings(s.airport)
    if (s.layers.flights) this.flights(s, tags, boxes)
    if (s.layers.drones) {
      this.incidents(s)
      this.drones(s, tags, boxes)
    }
    if (s.selection?.kind === 'spot') this.pin(s.selection.coord)
    this.tags(tags, boxes, w, h)
    if (s.zoneNames && stage.map.getZoom() >= 13) this.zoneNames(boxes, w, h)
  }

  private path(points: (ScreenPoint | null)[]): void {
    const { ctx } = this
    ctx.beginPath()
    let pen = false
    for (const p of points) {
      if (!p) {
        pen = false
        continue
      }
      pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)
      pen = true
    }
  }

  private line(points: (ScreenPoint | null)[], color: string, width: number, dash: number[] = []): void {
    const { ctx } = this
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.setLineDash(dash)
    this.path(points)
    ctx.stroke()
    ctx.setLineDash([])
  }

  private rings(a: Airport): void {
    const { ctx } = this
    const c = this.stage.project(...a.coord)
    if (!c) return
    for (const nm of RINGS_NM) {
      this.line(circle(a.coord, nm * NM, 96).map((p) => this.stage.project(...p)), 'rgba(243,245,241,.34)', 1, [2, 5])
      const top = this.stage.project(...offset(a.coord, 0, nm * NM))
      if (top) this.text(`${nm} 浬`, top.x, top.y - 6, 11, 'rgba(243,245,241,.75)', 'center', 450)
    }
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(c.x - 7, c.y)
    ctx.lineTo(c.x + 7, c.y)
    ctx.moveTo(c.x, c.y - 7)
    ctx.lineTo(c.x, c.y + 7)
    ctx.stroke()
    this.text(`${a.name} ${a.code}`, c.x, c.y + 22, 12, INK, 'center', 500)
  }

  private screenAngle(at: LonLat, heading: number, altitude: number, p: ScreenPoint): number {
    const rad = (heading * Math.PI) / 180
    const ahead = offset(at, Math.sin(rad) * 400, Math.cos(rad) * 400)
    const q = this.stage.project(ahead[0], ahead[1], altitude)
    return q ? Math.atan2(q.x - p.x, p.y - q.y) : 0
  }

  private flights(s: State, tags: Tag[], boxes: Box[]): void {
    const { ctx, stage } = this
    const z = stage.map.getZoom()
    for (const f of this.src.flights.values()) {
      if (s.task === 'tower' && !f.isGround && f.altitude > 24000 && s.selection?.kind !== 'flight') continue
      const alt = stage.flat ? 0 : f.altitude * 0.3048
      const at = f.currentLonLat
      const p = stage.project(at[0], at[1], alt)
      if (!p || p.x < -40 || p.y < -40 || p.x > ctx.canvas.clientWidth + 40 || p.y > ctx.canvas.clientHeight + 40) continue
      const selected = s.selection?.kind === 'flight' && s.selection.id === f.hex
      const hot = selected || this.hover === f.hex
      // 監控重點在低空：越高越淡
      const dim = hot ? 1 : f.isGround ? 0.5 : f.altitude < 10000 ? 0.95 : f.altitude < 24000 ? 0.65 : 0.42
      const ink = `rgba(243,245,241,${dim})`
      if (!stage.flat) this.line([p, stage.project(at[0], at[1], stage.ground(...at))], `rgba(243,245,241,${dim * 0.3})`, 1)
      if (s.trails && (hot || (s.task === 'tower' && f.altitude < 15000 && !f.isGround)))
        this.line([...f.trail.slice(-40).map((t) => stage.project(t[0], t[1], alt)), p], `rgba(243,245,241,${hot ? 0.6 : 0.24})`, hot ? 1.6 : 1)
      if (s.vectors && !f.isGround && f.speed > 40 && (z > 8.4 || hot)) {
        const r = (f.liveHeading * Math.PI) / 180
        const m = f.speed * 0.514444 * 60
        const q = offset(at, Math.sin(r) * m, Math.cos(r) * m)
        this.line([p, stage.project(q[0], q[1], alt)], `rgba(243,245,241,${dim * 0.6})`, 1)
      }
      ctx.save()
      ctx.translate(p.x, p.y)
      if (selected) this.ring(15)
      ctx.rotate(this.screenAngle(at, f.liveHeading, alt, p))
      const k = hot ? 1.15 : 0.95
      ctx.scale(k, k)
      ctx.beginPath()
      for (const [i, [x, y]] of PLANE.entries()) i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
      ctx.closePath()
      ctx.fillStyle = ink
      ctx.strokeStyle = DARK
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fill()
      ctx.restore()
      this.hits.push({ ...p, kind: 'flight', id: f.hex })
      boxes.push([p.x - 8, p.y - 8, p.x + 8, p.y + 8])
      const wants = hot || (s.task === 'tower' ? f.altitude < 15000 && !f.isGround : z > 8.6 && !f.isGround)
      if (!wants) continue
      const arrow = f.verticalRate > 250 ? '↑' : f.verticalRate < -250 ? '↓' : ''
      const level = f.isGround ? '地面' : `${String(Math.round(f.altitude / 100)).padStart(3, '0')}${arrow}`
      tags.push({ at: p, lines: [f.flight, `${level}  ${Math.round(f.speed)}`], color: ink, rank: selected ? 9 : hot ? 8 : 2 - f.altitude / 50000, solid: hot })
    }
  }

  private drones(s: State, tags: Tag[], boxes: Box[]): void {
    const { ctx, stage } = this
    const z = stage.map.getZoom()
    const phase = new Map<string, Phase>()
    for (const it of [...s.incidents].reverse())
      for (const id of [it.risk.droneAId, it.risk.droneBId]) if (id) phase.set(id, it.phase)
    const focus = s.selection?.kind === 'incident' ? s.incidents.find((i) => s.selection?.kind === 'incident' && i.id === s.selection.id) : null

    for (const d of this.src.drones.values()) {
      const at = d.currentLonLat
      const ground = stage.ground(...at)
      const alt = stage.flat ? 0 : ground + d.altitudeAglMeters
      const p = stage.project(at[0], at[1], alt)
      if (!p) continue
      const ph = phase.get(d.id)
      const color = ph ? PHASE[ph] : INK
      const selected = (s.selection?.kind === 'drone' && s.selection.id === d.id) || focus?.risk.droneAId === d.id || focus?.risk.droneBId === d.id
      const hot = selected || this.hover === d.id
      if (z < 10.5 && !hot) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(p.x, p.y, 2.6, 0, 7)
        ctx.fill()
        this.hits.push({ ...p, kind: 'drone', id: d.id })
        continue
      }
      const lift = (a: number) => (stage.flat ? 0 : ground + a)
      if (selected)
        this.line(
          [...d.waypoints, d.waypoints[0]].map((q) => stage.project(q[0], q[1], lift(q[2] ?? d.altitudeAglMeters))),
          'rgba(243,245,241,.55)', 1.4, [4, 5],
        )
      if (s.trails) this.line([...d.trail.map((t) => stage.project(t[0], t[1], lift(t[2]))), p], ph ? `${color}aa` : `rgba(243,245,241,${hot ? 0.7 : 0.3})`, hot ? 1.8 : 1.2)
      if (!stage.flat) {
        const g = stage.project(at[0], at[1], ground)
        this.line([p, g], 'rgba(243,245,241,.55)', 1)
        if (g) {
          ctx.fillStyle = 'rgba(243,245,241,.7)'
          ctx.fillRect(g.x - 1.5, g.y - 1.5, 3, 3)
        }
      }
      if (s.vectors && d.speedKmh > 3) {
        const r = (d.liveHeading * Math.PI) / 180
        const m = (d.speedKmh / 3.6) * 60
        const q = offset(at, Math.sin(r) * m, Math.cos(r) * m)
        this.line([p, stage.project(q[0], q[1], alt)], ph ? color : 'rgba(243,245,241,.5)', 1)
      }
      ctx.save()
      ctx.translate(p.x, p.y)
      if (selected) this.ring(17)
      ctx.beginPath()
      ctx.arc(0, 0, 9, 0, 7)
      ctx.fillStyle = selected ? INK : ph ? color : DARK
      ctx.fill()
      ctx.strokeStyle = ph ? color : INK
      ctx.lineWidth = 1.3
      ctx.stroke()
      ctx.rotate(this.screenAngle(at, d.liveHeading, alt, p))
      ctx.beginPath()
      ctx.moveTo(0, -5)
      ctx.lineTo(3.8, 4)
      ctx.lineTo(0, 2)
      ctx.lineTo(-3.8, 4)
      ctx.closePath()
      ctx.fillStyle = selected || ph ? '#111513' : INK
      ctx.fill()
      ctx.restore()
      this.hits.push({ ...p, kind: 'drone', id: d.id })
      boxes.push([p.x - 11, p.y - 11, p.x + 11, p.y + 11])
      if (z < 11.6 && !hot && !ph) continue
      const arrow = d.verticalRateMps > 0.5 ? '↑' : d.verticalRateMps < -0.5 ? '↓' : ''
      tags.push({
        at: p,
        lines: [d.callsign, `${Math.round(d.altitudeAglMeters)} m${arrow}  ${Math.round(d.speedKmh)} km/h`],
        color,
        rank: selected ? 10 : hot ? 9 : ph === 'now' ? 7 : ph ? 6 : 4,
        solid: hot || !!ph,
      })
    }
  }

  /** 預測線：從目標指向預計闖入或最接近的位置 */
  private incidents(s: State): void {
    const { stage, ctx } = this
    if (stage.map.getZoom() < 10.5) return
    for (const it of s.incidents) {
      const r = it.risk
      const t = r.timeToCpaSeconds
      if (t === undefined || it.phase === 'watch') continue
      const color = PHASE[it.phase]
      const g = stage.ground(...r.cpaCoordinate)
      const q = stage.project(...r.cpaCoordinate, stage.flat ? 0 : g + (r.cpaAltitudeMeters ?? 0))
      if (!q) continue
      for (const id of [r.droneAId, r.droneBId]) {
        const d = id && this.src.drones.get(id)
        if (!d) continue
        const p = stage.project(...d.currentLonLat, stage.flat ? 0 : stage.ground(...d.currentLonLat) + d.altitudeAglMeters)
        this.line([p, q], color, 2, [5, 4])
      }
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(q.x - 6, q.y - 6)
      ctx.lineTo(q.x + 6, q.y + 6)
      ctx.moveTo(q.x + 6, q.y - 6)
      ctx.lineTo(q.x - 6, q.y + 6)
      ctx.stroke()
      this.text(`${Math.ceil(t)} 秒`, q.x, q.y + 24, 13, color, 'center', 600)
    }
  }

  private ring(r: number): void {
    const { ctx } = this
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, 7)
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.4
    ctx.setLineDash([3, 3])
    ctx.stroke()
    ctx.setLineDash([])
  }

  private pin(coord: LonLat): void {
    const { ctx, stage } = this
    const p = stage.project(...coord, stage.ground(...coord))
    if (!p) return
    ctx.beginPath()
    ctx.arc(p.x, p.y, 5, 0, 7)
    ctx.fillStyle = INK
    ctx.fill()
    ctx.strokeStyle = '#111513'
    ctx.lineWidth = 2
    ctx.stroke()
  }

  private text(t: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign, weight = 450): void {
    const { ctx } = this
    ctx.font = `${weight} ${size}px ${FONT}`
    ctx.textAlign = align
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(10,13,12,.8)'
    ctx.lineWidth = 3
    ctx.strokeText(t, x, y)
    ctx.fillStyle = color
    ctx.fillText(t, x, y)
  }

  /** 標牌避讓：重要的先放，放不下就不顯示 */
  private tags(tags: Tag[], boxes: Box[], w: number, h: number): void {
    const { ctx } = this
    tags.sort((a, b) => b.rank - a.rank)
    const clash = (b: Box) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])
    for (const t of tags) {
      ctx.font = `500 12px ${FONT}`
      const tw = Math.ceil(Math.max(ctx.measureText(t.lines[0]).width, ctx.measureText(t.lines[1]).width))
      const bw = tw + 12
      const bh = 34
      let placed: Box | null = null
      for (const [dx, dy] of [[18, -18 - bh], [18, 14], [-18 - bw, -18 - bh], [-18 - bw, 14]]) {
        const box: Box = [t.at.x + dx, t.at.y + dy, t.at.x + dx + bw, t.at.y + dy + bh]
        if (box[0] < 0 || box[1] < 0 || box[2] > w || box[3] > h) continue
        if (!clash(box)) {
          placed = box
          break
        }
      }
      if (!placed && t.rank >= 6) placed = [t.at.x + 18, t.at.y - 18 - bh, t.at.x + 18 + bw, t.at.y - 18]
      if (!placed) continue
      boxes.push(placed)
      const [x0, y0, x1, y1] = placed
      const lx = x0 > t.at.x ? x0 : x1
      const ly = y0 < t.at.y ? y1 : y0
      const a = Math.atan2(ly - t.at.y, lx - t.at.x)
      this.line([{ x: t.at.x + Math.cos(a) * 10, y: t.at.y + Math.sin(a) * 10 }, { x: lx, y: ly }], 'rgba(243,245,241,.45)', 1)
      if (t.solid) {
        ctx.beginPath()
        ctx.roundRect(x0, y0, bw, bh, 7)
        ctx.fillStyle = 'rgba(15,18,17,.88)'
        ctx.fill()
      }
      this.text(t.lines[0], x0 + 6, y0 + 14, 12, t.color, 'left', 550)
      this.text(t.lines[1], x0 + 6, y0 + 28, 12, t.solid ? INK : t.color, 'left', 420)
    }
  }

  private zoneNames(boxes: Box[], w: number, h: number): void {
    const { ctx } = this
    for (const [id, f] of this.src.zones) {
      let c = this.labelAt.get(id)
      if (!c) {
        const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]) as LonLat[]
        const xs = ring.map((p) => p[0])
        const ys = ring.map((p) => p[1])
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
        c = { at: [(x0 + x1) / 2, (y0 + y1) / 2], span: Math.min(x1 - x0, y1 - y0) }
        this.labelAt.set(id, c)
      }
      // 範圍在畫面上夠大才標名稱
      if ((c.span / 360) * 512 * 2 ** this.stage.map.getZoom() < 46) continue
      const p = this.stage.project(...c.at, this.stage.ground(...c.at))
      if (!p || p.x < 0 || p.y < 60 || p.x > w || p.y > h) continue
      const name = String(f.properties['空域名稱'] ?? '')
      ctx.font = `450 11px ${FONT}`
      const tw = ctx.measureText(name).width / 2
      const box: Box = [p.x - tw - 4, p.y - 10, p.x + tw + 4, p.y + 5]
      if (boxes.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue
      boxes.push(box)
      this.text(name, p.x, p.y, 11, f.properties['限制區'] === '紅區' ? '#ffb3ad' : '#ffd9a0', 'center', 450)
    }
  }
}

const PLANE: [number, number][] = [
  [0, -9], [1.5, -4], [8.5, 1], [8.5, 3], [1.5, 1], [1.2, 5.5], [3.6, 7.5], [3.6, 9], [0, 8],
  [-3.6, 9], [-3.6, 7.5], [-1.2, 5.5], [-1.5, 1], [-8.5, 3], [-8.5, 1], [-1.5, -4],
]
