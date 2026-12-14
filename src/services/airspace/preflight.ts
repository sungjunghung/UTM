import { fetchZonesInBox } from './airspaceService'
import { distanceToZone, offset } from './geo'
import { toZone } from './zoneInfo'
import type { Zone, ZoneFeature } from './types'

export type Verdict = 'clear' | 'check' | 'stop' | 'unknown'

export interface ZoneHit {
  zone: Zone
  inside: boolean
  meters: number
  bearing: number
  verdict: Exclude<Verdict, 'unknown'>
  why: string
}

export interface PreflightResult {
  verdict: Verdict
  headline: string
  reason: string
  hits: ZoneHit[]
  /** 活動範圍外最近的禁航區 */
  nearest: ZoneHit | null
}

/** 一般空域法定高度上限 400 呎（民航法第 99 條之 14） */
export const GENERAL_LIMIT_M = 120
export const CAPPED_LIMIT_M = 60
const SEARCH_M = 5000
const TAIWAN: [number, number, number, number] = [117.9, 21.5, 122.6, 26.6]

export const inServiceArea = ([lon, lat]: [number, number]) =>
  lon >= TAIWAN[0] && lon <= TAIWAN[2] && lat >= TAIWAN[1] && lat <= TAIWAN[3]

export async function loadAround(spot: [number, number]): Promise<ZoneFeature[]> {
  const [w, s] = offset(spot, -SEARCH_M, -SEARCH_M)
  const [e, n] = offset(spot, SEARCH_M, SEARCH_M)
  return fetchZonesInBox([w, s, e, n])
}

function judge(zone: Zone, altitude: number): Pick<ZoneHit, 'verdict' | 'why'> {
  if (zone.capped60) {
    return altitude <= CAPPED_LIMIT_M
      ? { verdict: 'clear', why: `機場周邊，${CAPPED_LIMIT_M} 公尺以下不受此區限制` }
      : { verdict: 'stop', why: `機場周邊，超過 ${CAPPED_LIMIT_M} 公尺禁止` }
  }
  if (zone.conditional) return { verdict: 'check', why: '有條件開放，請看官方說明的時段與高度' }
  if (zone.level === 'yellow') return { verdict: 'check', why: '限航區，依官方說明辦理' }
  return { verdict: 'stop', why: '禁航區，須先取得同意' }
}

const RANK = { clear: 0, check: 1, stop: 2 } as const

export function evaluate(
  features: ZoneFeature[],
  spot: [number, number],
  altitude: number,
  radius: number,
): PreflightResult {
  const all = features.map((f): ZoneHit => {
    const zone = toZone(f.properties)
    return { zone, ...distanceToZone(spot, f), ...judge(zone, altitude) }
  })
  const hits = all
    .filter((h) => h.meters <= radius)
    .sort((a, b) => RANK[b.verdict] - RANK[a.verdict] || a.meters - b.meters)
  const nearest =
    all.filter((h) => h.meters > radius && h.zone.level === 'red').sort((a, b) => a.meters - b.meters)[0] ?? null

  const worst = hits[0]
  if (worst?.verdict === 'stop') {
    const others = hits.filter((h) => h.verdict === 'stop').length - 1
    const where = worst.inside ? '位在' : '活動範圍會碰到'
    return {
      verdict: 'stop',
      headline: '不能直接飛',
      reason: `${where}${worst.zone.name}${others > 0 ? `等 ${others + 1} 處` : ''}。${worst.why}。`,
      hits,
      nearest,
    }
  }
  if (worst?.verdict === 'check') {
    return {
      verdict: 'check',
      headline: '有條件開放',
      reason: `${worst.zone.name}限制了時段或高度，符合官方說明才能飛。`,
      hits,
      nearest,
    }
  }
  return {
    verdict: 'clear',
    headline: '不在禁限航區',
    reason: worst
      ? `${worst.why}。仍須遵守一般飛航規定。`
      : `活動範圍內沒有公告的禁限航區，高度上限 ${GENERAL_LIMIT_M} 公尺。`,
    hits,
    nearest,
  }
}

export const UNKNOWN: PreflightResult = {
  verdict: 'unknown',
  headline: '無法判斷',
  reason: '現在取不到民航局空域資料，請勿以此作為起飛依據。',
  hits: [],
  nearest: null,
}
