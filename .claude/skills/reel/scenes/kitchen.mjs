// Problem: how many m² of board for a kitchen? Three base units (drawers, double doors, door) built live at 3×,
// three wall units added in a cut, then the material summary and the number of 2800 x 2070 sheets.
import { reel, endCard } from '../lib.mjs'

const r = await reel(import.meta.url, { project: 'Kitchen' })
const { tool, dlg, inputs, P, wait, page } = r
const BASE = [['Base 1', '600', '0'], ['Base 2', '800', '1'], ['Base 3', '600', '1']]
const WALL = [['Wall 1', '600'], ['Wall 2', '800'], ['Wall 3', '600']]
const AT = { drawers: [295, 950], base2: [500, 1000], base3: [745, 1040], wall1: [320, 450], wall2: [545, 470], wall3: [810, 500] }
const shelvesIn = () => dlg.locator('label', { hasText: 'Number of shelves' }).locator('input')

/** A niche room as wide as the units: while the room is shown, new cabinets go side by side with no gap. */
async function room() {
  await r.app.locator('.toolbar button', { hasText: 'Room' }).evaluate((e) => e.click()) // the button is hidden in reels
  await wait(300)
  for (const [i, v] of [[0, '2000'], [1, '650'], [2, '2400']]) { await inputs.nth(i).fill(v); await inputs.nth(i).press('Tab') }
  await dlg.locator('button.primary').click()
}
async function carcass(name, w, h, d, shelves, live) {
  if (live) await r.clickEl(tool('Carcass'), 300)
  else await tool('Carcass').click()
  await inputs.nth(0).fill(name)
  for (const [i, v] of [[1, w], [2, h], [3, d]]) {
    if (live) { await r.clickEl(inputs.nth(i), 160); await page.keyboard.press('Control+A'); await page.keyboard.type(v, { delay: 35 }) }
    else { await inputs.nth(i).fill(v); await inputs.nth(i).press('Tab') }
  }
  await page.keyboard.press('Tab')
  await dlg.locator('select').first().selectOption({ index: 1 })
  if (live) { await r.clickEl(shelvesIn(), 180); await page.keyboard.press('Control+A'); await page.keyboard.type(shelves, { delay: 35 }) }
  else await shelvesIn().fill(shelves)
  await page.keyboard.press('Tab')
  if (live) await r.clickEl(dlg.locator('button.primary'), 220)
  else await dlg.locator('button.primary').click()
  await page.keyboard.press('Escape')
}
async function front(kind, at, hinge, live) {
  const btn = tool(kind)
  if (live) { await r.clickEl(btn, 300); await r.moveTo(...P(...at), 320); await wait(150); await r.clickHere() }
  else { await btn.click(); await page.mouse.click(...P(...at)) }
  await wait(live ? 350 : 250)
  if (hinge) await dlg.locator('select').first().selectOption({ label: hinge })
  if (live) await r.clickEl(dlg.locator('button.primary'), 250)
  else await dlg.locator('button.primary').click()
  await page.keyboard.press('Escape')
}
/** Wall units: the app builds them on the floor beside the base line; the saved project lifts them 1450 mm onto the wall. */
async function wallUnits() {
  for (const [n, w] of WALL) await carcass(n, w, '720', '350', '1')
  await wait(800)
  await page.evaluate(async () => {
    const f = document.getElementById('app')
    const ls = f.contentWindow.localStorage
    const pr = JSON.parse(ls.getItem('kerfmate:project'))
    for (const q of pr.panels) if (q.name.startsWith('Wall ')) { q.pos.x -= 2000; q.pos.y += 1450 }
    ls.setItem('kerfmate:project', JSON.stringify(pr))
    const load = () => new Promise((res) => (f.onload = res))
    f.contentWindow.location.reload()
    await load()
  })
  await wait(1500)
  await page.keyboard.press('f')
  await front('Doors', AT.wall1, null)
  await front('Doors', AT.wall2, null)
  await front('Doors', AT.wall3, 'right')
}
async function baseFronts(live) {
  await front('Drawers', AT.drawers, null, live)
  await front('Doors', AT.base2, null, live)
  await front('Doors', AT.base3, 'right', live)
}

// --- hook: the finished kitchen, open, built off camera ---
await r.nameProject()
await room()
for (const [n, w, s] of BASE) await carcass(n, w, '720', '560', s)
await baseFronts(false)
await wallUnits()
await wait(600)
await r.jump(...P(540, 700))
await page.keyboard.press('o')
await r.hideCursor()
await wait(1500)

await r.startCast()
await r.caption('', 'How many m² of board<br>for a <em>kitchen</em>?')
await wait(500)
await r.resetApp(room)

await r.caption('Step 1', '3 base units')
await r.fast(true, 3)
for (const [n, w, s] of BASE) await carcass(n, w, '720', '560', s, true)
await r.caption('Step 2', 'Drawers & <em>doors</em>')
await baseFronts(true)
await r.fast(false, 3)
await wait(300)
await r.snap('base')

await r.offCamera(async () => {
  await wallUnits()
  await r.jump(...P(540, 1300))
  await r.caption('Step 3', '+ 3 wall <em>units</em>')
  await wait(300)
})
await wait(1500)
await r.snap('kitchen')

await r.caption('', 'Every part <em>fits</em>.')
await r.moveTo(...P(540, 700), 300)
await page.keyboard.press('o')
await wait(1500)

await r.caption('Step 4', 'One click → <em>cut list</em>')
await r.clickEl(r.app.getByRole('tab', { name: 'Cut list' }), 420)
await wait(500)
// totals from the cut list's material summary, e.g. "Chipboard oak 18 mm | 51 pcs | 12.59 m²"
const sum = await r.frame().evaluate(() => {
  const rows = [...document.querySelectorAll('tr')].filter((x) => x.checkVisibility() && /m²/.test(x.textContent) && /pcs/.test(x.textContent))
  const num = (s) => parseFloat(s.replace(',', '.'))
  const pick = (re) => { const x = rows.find((y) => re.test(y.textContent)); if (!x) return null; const t = x.textContent; return { pcs: num(t.match(/(\d+)\s*pcs/)[1]), m2: num(t.match(/([\d.,]+)\s*m²/)[1]) } }
  const lm = [...document.querySelectorAll('*')].find((e) => !e.children.length && e.checkVisibility() && /^[\d.,]+\s*lm$/.test(e.textContent.trim()))
  return { dtd: pick(/Chipboard/), hdf: pick(/HDF/), edging: lm ? num(lm.textContent) : null }
})
console.log('summary', JSON.stringify(sum))
const SHEET = 2.8 * 2.07
const sheets = Math.ceil((sum.dtd.m2 * 1.1) / SHEET) // + 10 % waste; the app doesn't nest parts on sheets
await r.zoomTo([0, 1130], 1.6, 1100)
await r.caption('Chipboard 18 mm', `<em>${sum.dtd.m2.toFixed(1)} m²</em> · ${sum.dtd.pcs} parts`)
await r.moveTo(...P(500, 1230), 500)
await wait(2000)
await r.snap('summary')
await r.caption(`+ HDF ${sum.hdf.m2.toFixed(1)} m² · edging ${Math.round(sum.edging)} m`, `≈ <em>${sheets} sheets</em> 2800 × 2070`)
await wait(2400)
await r.finish(endCard('Stop guessing.', 'Get the cut list.'))
