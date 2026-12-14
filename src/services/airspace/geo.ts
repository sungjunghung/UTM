import type { ZoneFeature } from './types'

type LonLat = [number, number]
const M_LAT = 111320
const DIRS = ['北方', '東北方', '東方', '東南方', '南方', '西南方', '西方', '西北方']

const mLon = (lat: number) => M_LAT * Math.cos((lat * Math.PI) / 180)

export function distanceMeters(a: LonLat, b: LonLat): number {
  return Math.hypot((b[0] - a[0]) * mLon((a[1] + b[1]) / 2), (b[1] - a[1]) * M_LAT)
}

export function offset(p: LonLat, east: number, north: number): LonLat {
  return [p[0] + east / mLon(p[1]), p[1] + north / M_LAT]
}

export function circle(center: LonLat, radius: number, steps = 72): LonLat[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2
    return offset(center, Math.sin(a) * radius, Math.cos(a) * radius)
  })
}

export function compass(deg: number): string {
  return DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
}

/** 點到空域邊界的距離；在空域內時 inside 為 true、距離為 0 */
export function distanceToZone(p: LonLat, f: ZoneFeature): { inside: boolean; meters: number; bearing: number } {
  const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as LonLat[][][]
  const kx = mLon(p[1])
  let best = Infinity
  let bx = 0
  let by = 0
  let inside = false
  for (const poly of polys) {
    let inPoly = false
    for (const ring of poly) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const ax = (ring[j][0] - p[0]) * kx
        const ay = (ring[j][1] - p[1]) * M_LAT
        const cx = (ring[i][0] - p[0]) * kx
        const cy = (ring[i][1] - p[1]) * M_LAT
        if (ay > 0 !== cy > 0 && (-ay * (cx - ax)) / (cy - ay) + ax > 0) inPoly = !inPoly
        const dx = cx - ax
        const dy = cy - ay
        const len = dx * dx + dy * dy
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0
        const qx = ax + t * dx
        const qy = ay + t * dy
        const d = Math.hypot(qx, qy)
        if (d < best) [best, bx, by] = [d, qx, qy]
      }
    }
    inside ||= inPoly
  }
  return { inside, meters: inside ? 0 : best, bearing: (Math.atan2(bx, by) * 180) / Math.PI }
}
