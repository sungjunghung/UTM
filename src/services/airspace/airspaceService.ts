import type { ZoneFeature } from './types'
import { apiUrl } from '../apiBase'

const DIRECT = 'https://dronegis.caa.gov.tw/server/rest/services/Hosted/UAV_fs_ryg/FeatureServer/0'
const PAGE = 2000 // 官方單次查詢上限
const DETAIL_FIELDS =
  'objectid,限制區,空域名稱,空域類別名稱,空域說明,主管機關名稱,會商機關名稱,聯絡方式,罰則,有效日期起,有效日期迄'

async function fetchPage(params: URLSearchParams): Promise<any> {
  for (const base of [apiUrl('/api/caa'), DIRECT]) {
    try {
      const res = await fetch(`${base}/query?${params}`, { headers: { Accept: 'application/json' } })
      if (!res.ok) continue
      const data = await res.json()
      if (data?.type === 'FeatureCollection') return data
    } catch {
      // 換下一個來源
    }
  }
  throw new Error('無法取得民航局空域資料')
}

/** 取完所有分頁。任何一頁失敗就整體失敗，避免把不完整的資料當成「沒有限制」。 */
async function fetchAll(extra: Record<string, string>): Promise<ZoneFeature[]> {
  const out: ZoneFeature[] = []
  for (let offset = 0; ; offset += PAGE) {
    const data = await fetchPage(
      new URLSearchParams({
        where: "限制區 IN ('紅區','黃區')",
        f: 'geojson',
        returnGeometry: 'true',
        orderByFields: 'objectid',
        resultOffset: String(offset),
        resultRecordCount: String(PAGE),
        ...extra,
      }),
    )
    out.push(...data.features)
    if (!(data.properties?.exceededTransferLimit || data.exceededTransferLimit)) return out
  }
}

/** 全台概覽：簡化邊界，只供遠距檢視，不作為判斷依據 */
export function fetchOverviewZones(): Promise<ZoneFeature[]> {
  return fetchAll({
    outFields: 'objectid,限制區,空域名稱,空域類別名稱',
    maxAllowableOffset: '0.0006',
    geometryPrecision: '5',
  })
}

/** 指定範圍：完整邊界與說明 */
export function fetchZonesInBox(box: [number, number, number, number]): Promise<ZoneFeature[]> {
  return fetchAll({
    geometry: box.map((n) => n.toFixed(5)).join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: DETAIL_FIELDS,
    geometryPrecision: '6',
  })
}

export async function fetchZoneById(id: string): Promise<ZoneFeature | null> {
  const list = await fetchAll({ where: `objectid=${Number(id)}`, outFields: DETAIL_FIELDS, geometryPrecision: '6' })
  return list[0] ?? null
}
