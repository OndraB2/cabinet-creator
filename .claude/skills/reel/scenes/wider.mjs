// Problem: the customer wants it 100 mm wider. A sideboard 800 x 720 x 560 (two drawers under the shelf, two
// doors above); double-click, width 800 → 900 in the properties panel; the cut list shows what changed.
import { reel, endCard } from '../lib.mjs'

const r = await reel(import.meta.url, { project: 'Sideboard' })
const { tool, dlg, inputs, P, wait, page } = r
const AT = { drawers: [400, 1000], doors: [400, 600], pick: [400, 800] }
async function sideboard() {
  await tool('Carcass').click()
  await inputs.nth(0).fill('Sideboard')
  for (const [i, v] of [[1, '800'], [2, '720'], [3, '560']]) { await inputs.nth(i).fill(v); await inputs.nth(i).press('Tab') }
  await dlg.locator('select').first().selectOption({ index: 1 })
  await dlg.locator('button.primary').click()
  await page.keyboard.press('Escape')
  await tool(/^Drawers/).click(); await page.mouse.click(...P(...AT.drawers)); await wait(400)
  const c = dlg.locator('label', { hasText: 'Number of drawers' }).locator('input'); await c.fill('2'); await c.press('Tab')
  await dlg.locator('button.primary').click()
  await tool(/^Doors/).click(); await page.mouse.click(...P(...AT.doors)); await wait(400)
  await dlg.locator('button.primary').click()
  await page.keyboard.press('Escape')
}
// cut sizes [length, width] of bottom/top/shelf, drawer fronts and doors (rows marked for highlighting)
const sizes = () => r.frame().evaluate(() => {
  const get = (re) => {
    const row = [...document.querySelectorAll('tr')].find((x) => x.checkVisibility() && re.test(x.textContent))
    if (!row) return null
    row.dataset.rc = '1'
    const m = row.innerText.replace(/\s+/g, ' ').match(/mm (\d+) (\d+) 18/)
    return m && [+m[1], +m[2]]
  }
  return { bottom: get(/Sideboard – bottom,/), fronts: get(/drawer 1 – front,/), doors: get(/door 1,/) }
})
const widthIn = () => r.app.locator('.cabinet-size input').first()

// --- hook: the finished sideboard, built off camera; its sizes read from the cut list ---
await r.nameProject()
await sideboard()
await r.app.getByRole('tab', { name: 'Cut list' }).click()
await wait(400)
const before = await sizes()
await r.app.getByRole('tab', { name: 'Design' }).click()
await wait(600)
await r.jump(...P(540, 1300))
await r.hideCursor()
await wait(1200)

await r.startCast()
await r.caption('', 'Customer wants it<br><em>100 mm wider?</em>')
await wait(300)
await r.resetApp(async () => { await sideboard(); await wait(500); await r.jump(...P(540, 1300)) })
await r.caption('', 'No problem.')
await wait(900)

await r.caption('Step 1', 'Double-click the <em>cabinet</em>')
await r.moveTo(...P(...AT.pick), 500)
await wait(200)
await page.mouse.dblclick(r.mouse.x, r.mouse.y)
await wait(300)
await r.props(true)
await wait(400)
await page.keyboard.press('f') // the panel narrows the view: fit again and step back so the growth shows
await wait(300)
await r.zoomOut(4)
await wait(700)
await r.snap('picked')

await r.caption('Step 2', 'Width <em>800 → 900</em>')
// zoom on the width field (the panel text is small on a phone), type, zoom back, then Enter: the cabinet grows
const wb = await widthIn().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })
await r.zoomTo([1060, wb[1]], 2.2)
await wait(850)
const [fx, fy] = P(...wb)
await r.clickAt(fx, fy, 450)
await r.moveTo(fx + 60, fy + 70, 200)
await page.keyboard.press('Control+A')
await page.keyboard.type('900', { delay: 120 })
await wait(500)
await r.snap('typed')
await r.zoomTo([540, 675], 1)
await wait(900)
await page.keyboard.press('Enter')
await r.caption('', 'Everything <em>follows</em>.')
await wait(1800)
await r.snap('wider')

await r.props(false)
await page.keyboard.press('Escape')
await wait(400)
await page.keyboard.press('f')
await r.jump(...P(540, 700))
await r.zoomOut(6)
await wait(200)
await page.keyboard.press('o')
await r.caption('', 'Drawers & doors <em>resized</em>.')
await wait(1800)
await r.snap('open')

await r.caption('Step 3', 'Check the <em>cut list</em>')
await r.clickEl(r.app.getByRole('tab', { name: 'Cut list' }), 420)
await wait(400)
const after = await sizes()
console.log('sizes', JSON.stringify({ before, after }))
/** "before → after" of the cut size the resize changed (length or width). */
const ch = (k) => { const i = before[k][0] !== after[k][0] ? 0 : 1; return `${before[k][i]} → ${after[k][i]}` }
await r.zoomTo([0, 300], 1.6, 1100)
await wait(900)
await r.frame().evaluate(() => {
  for (const x of document.querySelectorAll('tr[data-rc]')) { x.style.transition = 'background .4s'; x.style.background = 'rgba(255,181,71,.45)' }
})
await r.moveTo(...P(475, 830), 500)
await r.caption('Bottom, top & shelf', `<em>${ch('bottom')}</em>`)
await wait(1700)
await r.caption('Drawer fronts · doors', `<em>${ch('fronts')}</em> · <em>${ch('doors')}</em>`)
await wait(1900)
await r.snap('cutlist')
await r.caption('', 'One number changed.<br><em>Nothing to redo.</em>')
await wait(1900)
await r.finish(endCard('Change one number.', 'Everything follows.'))
