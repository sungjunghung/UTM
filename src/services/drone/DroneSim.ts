import { DroneEntity } from './DroneEntity'
import { createFleet } from './fleetData'
import { calculateCpaRisk } from './collisionService'
import { checkAirspaceViolations } from './airspaceAlertService'
import type { CollisionRisk } from './collisionTypes'

/** 模擬機隊與風險偵測，不負責畫面 */
export class DroneSim {
  public readonly drones = new Map<string, DroneEntity>()
  public risks: CollisionRisk[] = []
  public drill = false
  private lastCheck = 0

  constructor() {
    this.seed()
  }

  private seed(): void {
    this.drones.clear()
    for (const d of createFleet()) this.drones.set(d.id, new DroneEntity(d))
  }

  /** 每個畫格呼叫；風險約每秒計算 10 次 */
  public step(dt: number, now: number): boolean {
    this.drones.forEach((d) => d.stepPhysics(dt))
    if (now - this.lastCheck < 100) return false
    this.lastCheck = now
    this.detect()
    return true
  }

  private detect(): void {
    const list = [...this.drones.values()]
    const risks: CollisionRisk[] = []
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const risk = calculateCpaRisk(list[i], list[j], 30)
        if (risk) risks.push({ ...risk, type: 'collision' })
      }
    }
    this.risks = [...risks, ...checkAirspaceViolations(list)]
  }

  /** 演練：讓兩組無人機迎面接近 */
  public startDrill(): void {
    const set = (id: string, at: [number, number], to: [number, number], speed: number, heading: number, alt: number) => {
      const d = this.drones.get(id)
      if (!d) return
      d.currentLonLat = [...at]
      d.speedKmh = speed
      d.cruiseKmh = speed
      d.heading = heading
      d.altitudeAglMeters = alt
      d.trail = []
      d.waypoints = [to, at]
      d.restartRoute(heading)
    }
    const a: [number, number] = [121.028, 24.742]
    const b: [number, number] = [121.049, 24.771]
    set('UAV-NCHC-01', [a[0] - 0.004, a[1] - 0.001], [a[0] + 0.004, a[1] + 0.001], 42, 75, 72)
    set('UAV-ITRI-02', [a[0] + 0.004, a[1] + 0.001], [a[0] - 0.004, a[1] - 0.001], 45, 255, 74)
    set('UAV-POLICE-08', [b[0] - 0.0025, b[1] - 0.003], [b[0] + 0.0025, b[1] + 0.003], 40, 37, 54)
    set('UAV-MED-06', [b[0] + 0.003, b[1] + 0.002], [b[0] - 0.003, b[1] - 0.002], 44, 234, 56)
    this.drill = true
  }

  public endDrill(): void {
    this.drill = false
    this.risks = []
    this.seed()
  }
}
