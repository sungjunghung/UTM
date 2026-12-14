import type { Feature, MultiPolygon, Polygon } from 'geojson'

/** 民航局遙控無人機空域圖資 (UAV_fs_ryg) */
export type ZoneLevel = 'red' | 'yellow'
export type ZoneCategory = 'airport' | 'county' | 'fir'

export interface Zone {
  id: string
  name: string
  level: ZoneLevel
  category: ZoneCategory
  /** 機場周邊黃區：200 呎 (60 公尺) 以上禁止 */
  capped60: boolean
  /** 官方說明標註「有條件開放」 */
  conditional: boolean
  description: string | null
  authority: string | null
  consult: string | null
  contact: string | null
  penalty: string | null
  validFrom: string | null
  validTo: string | null
}

export type ZoneFeature = Feature<Polygon | MultiPolygon, Record<string, any>>

export interface ZoneFilter {
  red: boolean
  yellow: boolean
  airport: boolean
  county: boolean
  fir: boolean
}
