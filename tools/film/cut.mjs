// 加字幕：node cut.mjs（先跑 film.mjs）
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'
import { open } from './rig.mjs'
const M = JSON.parse(fs.readFileSync('marks.json')), T = M.end
const caps = [
  [0.4, M.warn + 0.1, '值班第一眼，先看到哪裡有事'],
  [M.warn + 0.4, M.warn + 5.6, '還沒闖進禁航區，就先倒數提醒'],
  [M.warn + 5.9, M.tall + 0.2, '通報過的標記起來，剩下的一眼就知道'],
  [M.tall + 0.5, M.tower - 0.1, '切到 3D，看它飛多高、旁邊有什麼建物'],
  [M.tower + 0.2, M.ask - 0.1, '塔台輔助：<b>真實航班</b>，加上附近的無人機'],
  [M.ask + 0.2, M.ask + 4.6, '全台禁限航區都在圖上，問一個地方就好'],
  [M.ask + 4.9, T, '直接回答<b>能不能飛</b>，還有原因'],
]
const f = await open('#/monitor'), p = f.page; await p.waitForTimeout(1500)
await p.setViewportSize({ width: 1620, height: 101 })
for (const [i, c] of caps.entries()) {
  await p.evaluate((x) => { document.documentElement.style.background = document.body.style.background = 'transparent'; document.body.innerHTML = x }, `<style>b{color:#ffb340;font-weight:500}</style><div style="height:101px;display:flex;align-items:center;justify-content:center;font-size:35px;font-weight:350;letter-spacing:.03em;color:#f2f4ee">${c[2]}</div>`)
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250); await p.screenshot({ path: `c${i}.png`, omitBackground: true })
}
await f.end()
const n = (v) => v.toFixed(3), inputs = ['-i', 'take.mp4']; let g = '[0]pad=1920:1080:0:0:0x0c0f0e[k0]'
caps.forEach(([s, e], i) => { inputs.push('-loop', '1', '-framerate', '60', '-t', n(e - s), '-i', `c${i}.png`); g += `;[${i + 1}]scale=1920:120,format=rgba,fade=in:st=0:d=0.3:alpha=1,fade=out:st=${n(e - s - 0.3)}:d=${i === caps.length - 1 ? 0.001 : 0.3}:alpha=1,setpts=PTS+${n(s)}/TB[t${i}];[k${i}][t${i}]overlay=0:960:eof_action=${i === caps.length - 1 ? 'repeat' : 'pass'}[k${i + 1}]` })
const dir = '../../影片/'; fs.mkdirSync(dir, { recursive: true })
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', g.replace(new RegExp(`,fade=out:st=[\\d.]+:d=0.001:alpha=1`), ''), '-map', `[k${caps.length}]`, '-t', n(T), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', dir + '介紹影片.mp4'], { stdio: 'inherit' })
console.log('總長', n(T), '段落', JSON.stringify(M))
