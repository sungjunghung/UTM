import type { CollisionRisk } from '../services/drone/collisionTypes'

/** 急迫程度：正在發生 › 即將發生 › 注意 */
export type Phase = 'now' | 'soon' | 'watch'
export const PHASE_LABEL: Record<Phase, string> = { now: '正在發生', soon: '即將發生', watch: '注意' }
const RANK: Record<Phase, number> = { now: 2, soon: 1, watch: 0 }

export interface Incident {
  id: number
  key: string
  phase: Phase
  title: string
  risk: CollisionRisk
  openedAt: number
  /** 進入目前狀態的時間，例如真正闖入的那一刻；openedAt 則從「即將」就開始 */
  stateAt: number
  seenAt: number
  closedAt: number | null
  notifiedAt: number | null
  drill: boolean
  /** 同一架、同一標的第幾次 */
  nth: number
  log: { at: number; text: string }[]
}

const CLOSE_AFTER = 2500 // 判斷值在門檻附近跳動時，不要反覆開關案件
const KEEP = 100

function phaseOf(r: CollisionRisk): Phase {
  if (r.stage === 'breached' || r.severity === 'critical') return 'now'
  return r.severity === 'warning' ? 'soon' : 'watch'
}

export function titleOf(r: CollisionRisk): string {
  if (r.type === 'no-fly-zone') return r.stage === 'breached' ? '已闖入禁航區' : '即將闖入禁航區'
  if (r.type === 'altitude-violation') return r.stage === 'breached' ? '超過核准高度' : '接近核准高度'
  return r.severity === 'critical' ? '碰撞危險' : r.severity === 'warning' ? '兩機接近' : '航跡交會'
}

/** 把每秒 10 次的風險計算，整理成有開始、有經過、有結束的案件 */
export class IncidentBook {
  public open: Incident[] = []
  public closed: Incident[] = []
  private nextId = 1

  /** 回傳這次新進入「正在發生」的案件 */
  public update(risks: CollisionRisk[], drill: boolean, now = Date.now()): Incident[] {
    const escalated: Incident[] = []
    for (const risk of risks) {
      const phase = phaseOf(risk)
      const title = titleOf(risk)
      let it = this.open.find((i) => i.key === risk.id)
      if (!it) {
        const nth = this.closed.filter((i) => i.key === risk.id).length + 1
        it = {
          id: this.nextId++, key: risk.id, phase, title, risk, openedAt: now, stateAt: now, seenAt: now,
          closedAt: null, notifiedAt: null, drill, nth, log: [{ at: now, text: title }],
        }
        this.open.push(it)
        if (phase === 'now') escalated.push(it)
      } else {
        if (title !== it.title) {
          it.log.push({ at: now, text: title })
          it.stateAt = now
        }
        if (phase === 'now' && it.phase !== 'now') escalated.push(it)
        Object.assign(it, { phase, title, risk, seenAt: now })
      }
    }
    for (const it of this.open) {
      if (now - it.seenAt > CLOSE_AFTER) {
        it.closedAt = it.seenAt
        it.log.push({ at: it.seenAt, text: '解除' })
      }
    }
    const done = this.open.filter((i) => i.closedAt)
    if (done.length) {
      this.open = this.open.filter((i) => !i.closedAt)
      this.closed = [...done.reverse(), ...this.closed].slice(0, KEEP)
    }
    this.open.sort((a, b) => RANK[b.phase] - RANK[a.phase] || a.openedAt - b.openedAt)
    return escalated
  }

  public markNotified(id: number, now = Date.now()): void {
    const it = [...this.open, ...this.closed].find((i) => i.id === id)
    if (!it || it.notifiedAt) return
    it.notifiedAt = now
    it.log.push({ at: now, text: '已通報操作單位' })
    this.closed = this.closed.map((i) => (i.id === id ? { ...i } : i))
  }

  /** 結束演練：演練案件不留在正式紀錄 */
  public dropDrill(): void {
    this.open = []
    this.closed = this.closed.filter((i) => !i.drill)
  }
}
