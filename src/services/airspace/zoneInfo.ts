import type { Zone, ZoneCategory } from './types'

const text = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]{2,}/g, ' ').trim() : ''
  return s || null
}

export function zoneCategory(name: unknown): ZoneCategory {
  const s = String(name ?? '')
  if (s.includes('機場')) return 'airport'
  if (s.includes('情報')) return 'fir'
  return 'county'
}

/** 官方原始欄位 → 介面用資料。缺漏就留空，不代填法規內容。 */
export function toZone(p: Record<string, any>): Zone {
  const category = zoneCategory(p['空域類別名稱'])
  const level = p['限制區'] === '紅區' ? 'red' : 'yellow'
  const description = text(p['空域說明'])
  return {
    id: String(p['objectid'] ?? p['空域名稱'] ?? ''),
    name: text(p['空域名稱']) ?? (level === 'red' ? '禁航區' : '限航區'),
    level,
    category,
    capped60: level === 'yellow' && category === 'airport',
    conditional: !!description?.includes('有條件開放'),
    description,
    authority: text(p['主管機關名稱']),
    consult: text(p['會商機關名稱']),
    contact: text(p['聯絡方式']),
    penalty: text(p['罰則']),
    validFrom: text(p['有效日期起']),
    validTo: text(p['有效日期迄']),
  }
}
