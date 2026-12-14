import { addProtocol } from 'maplibre-gl'

/**
 * 地形來源：臺灣本島、澎湖、金門用內政部 20 公尺數值地形（scripts/build_terrain.py 產生）；
 * 其他地方（含馬祖，內政部未提供）用全球地形，並把海底壓平，兩者才不會在海上出現斷差。
 */
const LOCAL = `${import.meta.env.BASE_URL}terrain`
const WORLD = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
let index: Promise<Record<string, Set<string>>> | null = null

const loadIndex = () =>
  (index ??= fetch(`${LOCAL}/index.json`)
    .then((r) => r.json())
    .then((j: Record<string, string[]>) => Object.fromEntries(Object.entries(j).map(([z, list]) => [z, new Set(list)])))
    .catch((): Record<string, Set<string>> => ({})))

async function flattenSea(blob: Blob): Promise<ArrayBuffer> {
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0)
  const img = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i] < 128) img.data.set([128, 0, 0, 255], i)
  ctx.putImageData(img, 0, 0)
  return (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()
}

addProtocol('twdem', async ({ url }, abort) => {
  const [z, x, y] = url.replace('twdem://', '').split('/')
  const local = (await loadIndex())[z]?.has(`${x}/${y}`)
  const res = await fetch(local ? `${LOCAL}/${z}/${x}/${y}.webp` : `${WORLD}/${z}/${x}/${y}.png`, { signal: abort.signal })
  if (!res.ok) throw new Error(`地形圖磚讀取失敗（${res.status}）`)
  return { data: local ? await res.arrayBuffer() : await flattenSea(await res.blob()) }
})

export const TERRAIN_TILES = 'twdem://{z}/{x}/{y}'
