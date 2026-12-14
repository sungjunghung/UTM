/** 飛行前的環境條件：日出日落、風速、地點搜尋 */

/** NOAA 簡化式，誤差約一分鐘 */
export function sunTimes(date: Date, [lon, lat]: [number, number]): { sunrise: Date; sunset: Date } {
  const rad = Math.PI / 180
  const tw = new Date(date.getTime() + 8 * 3600e3)
  const start = Date.UTC(tw.getUTCFullYear(), 0, 0)
  const midnight = Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate())
  const g = ((2 * Math.PI) / 365) * (Math.floor((midnight - start) / 86400e3) - 1)
  const eq =
    229.18 *
    (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const dec =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const ha =
    Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec)) / rad
  const at = (h: number) => new Date(midnight + (720 - 4 * (lon + h) - eq) * 60e3)
  return { sunrise: at(ha), sunset: at(-ha) }
}

export interface Wind {
  speed: number
  gust: number
  from: number
}

export async function fetchWind([lon, lat]: [number, number]): Promise<Wind | null> {
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=ms`,
    )
    const c = (await res.json()).current
    return { speed: c.wind_speed_10m, gust: c.wind_gusts_10m, from: c.wind_direction_10m }
  } catch {
    return null
  }
}

export interface Place {
  name: string
  area: string
  coord: [number, number]
}

/** 座標直接解析；地名送出後才查 OpenStreetMap（依使用規範不做即時輸入查詢） */
export async function searchPlace(q: string): Promise<Place[]> {
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)\s*$/)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    const coord: [number, number] = a > 90 ? [a, b] : [b, a]
    return [{ name: '輸入的座標', area: '', coord }]
  }
  const params = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'tw', limit: '5', 'accept-language': 'zh-TW' })
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`)
  if (!res.ok) throw new Error('地點搜尋暫時無法使用')
  const list: Place[] = (await res.json()).map((r: any) => {
    const parts = String(r.display_name).split(', ').filter((s) => !/^\d+$/.test(s) && s !== '臺灣')
    return { name: r.name || parts[0], area: parts.slice(1).reverse().slice(0, 2).join(''), coord: [Number(r.lon), Number(r.lat)] }
  })
  // 同名同區的多筆結果只留第一筆
  return list.filter((p, i) => list.findIndex((o) => o.name === p.name && o.area === p.area) === i)
}
