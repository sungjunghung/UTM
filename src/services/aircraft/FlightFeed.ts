import { AircraftEntity } from './AircraftEntity'
import type { AdsbResponse } from './types'
import { apiUrl } from '../apiBase'

export type FeedStatus = 'off' | 'loading' | 'live' | 'error'

/** 臺灣周邊即時 ADS-B 航班 */
export class FlightFeed {
  public readonly flights = new Map<string, AircraftEntity>()
  public status: FeedStatus = 'off'
  public updatedAt = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private busy = false
  private cooldownUntil = 0

  private onChange: () => void

  constructor(onChange: () => void) {
    this.onChange = onChange
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.timer) this.fetchNow()
    })
  }

  public setActive(on: boolean): void {
    if (on === !!this.timer) return
    if (on) {
      this.status = this.flights.size ? 'live' : 'loading'
      this.timer = setInterval(() => !document.hidden && this.fetchNow(), 3000)
      this.fetchNow()
    } else {
      clearInterval(this.timer!)
      this.timer = null
      this.status = 'off'
    }
    this.onChange()
  }

  public step(dt: number): void {
    if (this.timer) this.flights.forEach((f) => f.stepPhysics(dt))
  }

  private async fetchNow(): Promise<void> {
    if (this.busy || Date.now() < this.cooldownUntil) return
    this.busy = true
    try {
      const res = await fetch(apiUrl('/api/adsb/v2/point/23.8/121/250'))
      if (res.status === 429) {
        this.cooldownUntil = Date.now() + 5000
        return
      }
      if (!res.ok) throw new Error(String(res.status))
      this.ingest((await res.json()) as AdsbResponse)
      this.status = 'live'
      this.updatedAt = Date.now()
    } catch {
      // 短暫失敗時保留上一批，超過 30 秒才算中斷
      if (Date.now() - this.updatedAt > 30000) this.status = 'error'
    } finally {
      this.busy = false
      if (!this.timer) this.status = 'off'
      this.onChange()
    }
  }

  private ingest(data: AdsbResponse): void {
    for (const raw of data.ac ?? []) {
      if (!raw.hex || raw.lat === undefined || raw.lon === undefined) continue
      const known = this.flights.get(raw.hex)
      if (known) known.updateData(raw)
      else this.flights.set(raw.hex, new AircraftEntity(raw))
    }
    const now = Date.now()
    this.flights.forEach((f, hex) => {
      if (now - f.lastSeen > 60000) this.flights.delete(hex)
    })
  }
}
