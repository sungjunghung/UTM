// 一鏡到底錄介紹影片：node film.mjs（先開著 npm run dev）；DRAFT=1 只取樣看構圖
import fs from 'node:fs'
import { open } from './rig.mjs'
const FEED = 'http://localhost:5173/api/adsb/v2/point/23.8/121/250', real = []
// 錄影比實際時間慢，先用正常速度收一段真實航班，錄的時候照原速放
for (let i = 0; i < 9; i++) { const r = await fetch(FEED); if (r.ok) real.push(await r.text()); await new Promise((r) => setTimeout(r, 3000)) }
console.log('航班快照', real.length, '份，每份', real.map((r) => JSON.parse(r).ac?.length).join(' '))
let turn = 0
const f = await open('#/monitor', 'take.mp4', (ctx) => ctx.route('**/api/adsb/**', (r) => r.fulfill({ contentType: 'application/json', body: real[Math.min(turn++, real.length - 1)] })))
const p = f.page, btn = (name) => p.getByRole('button', { name, exact: true }).first()
const go = async (loc, s, dx = 0) => { const [x, y] = await f.at(loc); await f.move(x + dx, y, s) }
// 等網路回應，影片時間不走
const hold = async (loc) => { for (let i = 0; i < 80 && !(await loc.count()); i++) { await p.waitForTimeout(100); await f.step(1) } }
f.x = 1010; f.y = 620; await f.ready(3000); await p.waitForTimeout(3000); await f.step(1)

const tab = (name) => p.locator('header').getByText(name, { exact: true }).first()

// 1 先看哪裡有事
f.mark('list'); await f.wait(2.0); const rows = p.locator('button.row')
await go(rows.nth(0), 1.2, 60); await f.wait(1.6); const row = rows.filter({ hasText: '竹科物流12號' }).first(); await go(row, 0.6, 40); await f.wait(1.7); await f.click()
// 2 快闖進去，先通知
f.mark('warn'); await f.wait(2.0); const done = p.getByRole('button', { name: /標記已通報/ }); await f.move(1330, 300, 1.0); await f.wait(2.6); await go(done, 0.9); await f.wait(0.6); await f.click(); await f.wait(2.2)
// 3 切 3D 看高度
f.mark('tall'); await go(btn('3D'), 1.0); await f.wait(0.2); await f.click(); await f.wait(1.0); await f.move(960, 470, 0.5)
let k = 0; await f.wait(1.2, async () => { if (k++ % 4 === 0) await p.mouse.wheel(0, -38) })
await p.mouse.down({ button: 'right' }); await f.move(790, 478, 3.0, { bend: 0 }); await p.mouse.up({ button: 'right' }); await f.wait(0.9)
// 4 塔台看附近航班
await go(btn('2D'), 0.6); await f.click(); await f.wait(0.3)
f.mark('tower'); await go(tab('塔台輔助'), 0.8); await f.click(); const jets = p.locator('button.row').filter({ hasText: '呎' }); await hold(jets); await f.wait(2.6)
await go(jets.first(), 0.8); await f.wait(0.4); await f.click(); await f.wait(3.2)
// 5 問一個地方能不能飛
f.mark('ask'); await go(tab('快速查詢'), 0.7); await f.click(); await f.wait(1.8)
await go(rows.filter({ hasText: '新竹科學園區' }).first(), 0.7, -60); await f.wait(0.2); await f.click(); await f.wait(0.6)
await go(rows.filter({ hasText: '查地點' }).first(), 0.5, -40); await f.wait(0.25); await f.click()
// 收合空域細節：裡面有承辦人姓名與信箱，影片不拍
const fold = p.locator('button[aria-expanded=true]'); await hold(fold); await fold.first().evaluate((e) => e.click()); await p.waitForTimeout(3000)
await f.wait(1.6); await f.move(1240, 330, 1.0); await f.wait(5.0)
console.log((await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 700))
await f.end(); fs.writeFileSync('marks.json', JSON.stringify({ ...f.marks, end: f.n / 60 }, null, 1))
