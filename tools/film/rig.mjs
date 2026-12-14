import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
// 用 npx 快取裡的 playwright-core，專案不必多裝套件；沒有時先執行 npx playwright --version
const cache = join(homedir(), '.npm/_npx')
const hit = readdirSync(cache).find((d) => existsSync(join(cache, d, 'node_modules/playwright-core')))
if (!hit) throw new Error('找不到 playwright-core，請先執行 npx playwright --version')
const require = createRequire(join(cache, hit, 'node_modules/'))
const { chromium } = require('playwright-core')
export const W = 1620, H = 810, S = 1920 / 1620, FPS = 60, EVERY = process.env.DRAFT ? 15 : 1
const CLOCK = () => {
  const R = { wait: setTimeout.bind(window), raf: requestAnimationFrame.bind(window), now: performance.now.bind(performance), date: Date.now.bind(Date) }
  let t = R.now(), live = true, id = 1e6, last = t; const base = R.date() - t, rafs = new Map(), timers = new Map()
  performance.now = () => t; Date.now = () => base + t
  window.requestAnimationFrame = (f) => { rafs.set(++id, f); return id }; window.cancelAnimationFrame = (i) => rafs.delete(i)
  window.setTimeout = (f, d = 0, ...a) => { timers.set(++id, { at: t + (+d || 0), f, a }); return id }; window.clearTimeout = (i) => timers.delete(i)
  window.setInterval = (f, d = 0, ...a) => { timers.set(++id, { at: t + Math.max(1, +d || 0), f, a, every: Math.max(1, +d || 0) }); return id }; window.clearInterval = (i) => timers.delete(i)
  const seen = new WeakSet()
  const advance = (dt, css) => {
    t += dt
    for (const [i, m] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (m.at <= t && timers.has(i)) { if (m.every) m.at = t + m.every; else timers.delete(i); typeof m.f === 'function' && m.f(...m.a) }
    const q = [...rafs]; rafs.clear(); for (const [, f] of q) f(t)
    if (css) for (const a of document.getAnimations()) {
      try { if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime = 0; continue } const e = a.effect.getComputedTiming().endTime, n = Number(a.currentTime) + dt; if (n >= e) a.finish(); else a.currentTime = n } catch { /* 已經結束 */ }
    }
  }
  const loop = (n) => { if (live) advance(Math.min(100, Math.max(0, n - last)), false); last = n; R.raf(loop) }
  R.raf(loop)
  window.__film = { sleep: (ms) => new Promise((r) => R.wait(r, ms)), advance: (dt) => advance(dt, true), live: (on) => { live = on } }
}
export async function open(url, out, setup) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb'] })
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: S, locale: 'zh-TW', timezoneId: 'Asia/Taipei' }); await ctx.addInitScript(CLOCK)
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); page.on('pageerror', (e) => console.log('頁面錯誤', e.message))
  if (setup) await setup(ctx, page)
  await page.goto('http://localhost:5173/' + url); const f = new Film(page, cdp, browser); if (out) f.to(out); return f
}
const ease = (k) => k * k * k * (k * (6 * k - 15) + 10)
export class Film {
  x = 1100; y = 930; n = 0; rate = 1; marks = {}; cursor = true
  constructor(page, cdp, browser) { Object.assign(this, { page, cdp, browser }) }
  to(file) { this.ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS / EVERY), '-i', '-', '-vf', 'scale=1920:960:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', file], { stdio: ['pipe', 'inherit', 'inherit'] }); this.ended = new Promise((r) => this.ff.on('close', r)) }
  async ready(ms = 2500) { await this.page.waitForTimeout(ms); await this.page.evaluate(() => { __film.live(false)
    const c = document.createElement('div'); c.id = 'cur'; c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;width:0;height:0'
    c.innerHTML = '<i style="position:absolute;left:-26px;top:-26px;width:52px;height:52px;border-radius:50%;border:2.5px solid #e2f267;opacity:0"></i><svg width="30" height="36" viewBox="0 0 30 36" style="position:absolute;left:-3px;top:-2px;filter:drop-shadow(0 2px 5px rgb(0 0 0/.6))"><path d="M3 2v25l6.2-5.6 4.3 10 4.6-2-4.3-9.8H22z" fill="#fff" stroke="#14170f" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    document.documentElement.append(c) }); await this.put() }
  mark(k) { this.marks[k] = this.n / FPS }
  async put(press = 0) { await this.page.evaluate(([x, y, p, on]) => { const c = document.getElementById('cur'); if (!c) return; c.style.display = on ? '' : 'none'; c.style.transform = `translate(${x}px,${y}px)`; const i = c.firstChild; i.style.opacity = p ? String(1 - p) : '0'; i.style.transform = `scale(${0.35 + p * 0.9})` }, [this.x, this.y, press, this.cursor]) }
  async shot() { const { data } = await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 97, optimizeForSpeed: true }); const b = Buffer.from(data, 'base64'); if (this.ff && !this.ff.stdin.write(b)) await new Promise((r) => this.ff.stdin.once('drain', r)); return b }
  async frame() { await this.step(1000 / FPS * this.rate); if (this.n++ % EVERY === 0) await this.shot() }
  // 先推進一格，再等這一格需要的圖磚到齊才拍，畫面就不會缺塊
  async step(dt, max = 1500) { await this.page.evaluate(async ([d, lim]) => { __film.advance(d); const m = window.__utm?.stage.map; if (!m) return; for (let i = 0; i < lim / 10 && !m.areTilesLoaded(); i++) await __film.sleep(10) }, [dt, max]) }
  async skip(s) { for (let i = 0; i < s * 20; i++) await this.step(50, 0) }
  async wait(s, each) { const n = Math.round(s * FPS); for (let i = 1; i <= n; i++) { if (each) await each(i / n); if (this.press) { this.press += 1 / (FPS * 0.5); if (this.press >= 1) this.press = 0; await this.put(this.press) } await this.frame() } }
  async move(x, y, s = 0.8, o = {}) { const a = this.x, b = this.y, bend = o.bend ?? 0.06, dx = x - a, dy = y - b; await this.wait(s, async (k) => { const e = (o.ease ?? ease)(k), w = Math.sin(Math.PI * e) * bend; this.x = a + dx * e - dy * w; this.y = b + dy * e + dx * w; await this.page.mouse.move(this.x, this.y); await this.put(this.press || 0) }) }
  async click() { await this.page.mouse.down(); await this.page.mouse.up(); this.press = 0.01 }
  async at(loc) { const l = typeof loc === 'string' ? this.page.locator(loc).first() : loc, b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
  async end() { if (this.ff) { this.ff.stdin.end(); await this.ended } await this.browser.close(); console.log('格數', this.n, '秒', (this.n / FPS).toFixed(1), JSON.stringify(this.marks)) }
}
