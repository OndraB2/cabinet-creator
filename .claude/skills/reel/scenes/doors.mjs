// Feature: inset vs overlay doors. Two equal cabinets 600 x 720 x 560 with two shelves; overlay doors on the
// left, inset on the right (chosen in the Mounting list); the cut list shows the inset cabinet's shelves 20 mm shallower.
import { reel, endCard } from '../lib.mjs'

const r = await reel(import.meta.url, { project: 'Doors', flash: true })
const { tool, dlg, inputs, P, wait, page } = r
const AT = { overlay: [220, 700], inset: [740, 800] }
const INSET = 'inset between the sides'
const shelvesIn = () => dlg.locator('label', { hasText: 'Number of shelves' }).locator('input')
const mounting = () => dlg.locator('label', { hasText: 'Mounting' }).locator('select')
const doorSize = () => dlg.locator('table').last().locator('tr', { hasText: 'door' }).locator('td').nth(3).innerText()
async function cabinets() {
  for (const name of ['Overlay', 'Inset']) {
    await tool('Carcass').click()
    await inputs.nth(0).fill(name)
    for (const [i, v] of [[1, '600'], [2, '720'], [3, '560']]) { await inputs.nth(i).fill(v); await inputs.nth(i).press('Tab') }
    await dlg.locator('select').first().selectOption({ index: 1 })
    await shelvesIn().fill('2'); await shelvesIn().press('Tab')
    await dlg.locator('button.primary').click()
    await page.keyboard.press('Escape')
  }
  await r.jump(...P(540, 700))
  await r.zoomOut(3)
}
async function doors(at, inset) {
  await tool(/^Doors/).click()
  await page.mouse.click(...P(...at))
  await wait(300)
  if (inset) await mounting().selectOption({ label: INSET })
  await dlg.locator('button.primary').click()
  await page.keyboard.press('Escape')
}

// --- hook: both cabinets with their doors, open, built off camera ---
await r.nameProject()
await cabinets()
await doors(AT.overlay, false)
await doors(AT.inset, true)
await wait(600)
await r.jump(...P(540, 700))
await r.zoomOut(2)
await page.keyboard.press('o')
await r.hideCursor()
await wait(1500)

await r.startCast()
await r.caption('', 'Inset or overlay doors?<br>The shelves <em>adjust</em>.')
await r.resetApp(async () => { await cabinets(); await wait(500); await r.jump(...P(540, 1250)) })

await r.caption('Step 1', 'Overlay <em>doors</em>')
await r.clickEl(tool(/^Doors/), 400)
await r.moveTo(...P(...AT.overlay), 420)
await wait(350)
await r.clickHere()
await wait(500)
await r.moveTo(...(await r.at(mounting())), 380)
await r.caption('Overlay', `Door <em>${await doorSize()}</em>`)
await wait(1600)
await r.snap('overlay-dialog')
await r.clickEl(dlg.locator('button.primary'), 380)
await wait(200)
await page.keyboard.press('Escape')

await r.caption('Step 2', 'Inset <em>doors</em>')
await r.clickEl(tool(/^Doors/), 400)
await r.moveTo(...P(...AT.inset), 420)
await wait(350)
await r.clickHere()
await wait(600)
await r.choose(mounting(), INSET)
await wait(200)
await r.caption('Inset', `Door <em>${await doorSize()}</em>`)
await wait(900)
await r.moveTo(...(await r.at(dlg.getByText('Inset doors sit inside'))), 500)
await wait(1700)
await r.snap('inset-dialog')
await r.clickEl(dlg.locator('button.primary'), 380)
await wait(200)
await page.keyboard.press('Escape')

await r.caption('', 'Every part <em>fits</em>.')
await r.moveTo(...P(540, 700), 300)
await r.zoomOut(2)
await page.keyboard.press('o')
await wait(1600)
await r.snap('open')

await r.caption('Step 3', 'Check the <em>cut list</em>')
await r.clickEl(r.app.getByRole('tab', { name: 'Cut list' }), 420)
await wait(400)
// shelf depths from the cut list rows "Overlay – shelf …" and "Inset – shelf …" (marked for highlighting)
const depth = (who) => r.frame().evaluate((who) => {
  const row = [...document.querySelectorAll('tr')].find((x) => x.checkVisibility() && x.textContent.includes(who + ' – shelf'))
  row.dataset.rc = who
  const m = row.innerText.replace(/\s+/g, ' ').match(/mm (\d+) (\d+) 18/)
  return m && +m[2]
}, who)
const dOver = await depth('Overlay'), dIn = await depth('Inset')
console.log('shelf depth', dOver, dIn)
await r.zoomTo([0, 400], 1.7, 1100)
await wait(900)
await r.frame().evaluate(() => {
  for (const x of document.querySelectorAll('tr[data-rc]')) {
    x.style.transition = 'background .4s'
    x.style.background = x.dataset.rc === 'Inset' ? 'rgba(255,181,71,.45)' : 'rgba(62,134,255,.18)'
  }
})
await r.caption('Shelf depth', `Overlay <em>${dOver}</em> · Inset <em>${dIn}</em>`)
await r.moveTo(...P(410, 840), 500)
await wait(2200)
await r.snap('cutlist')
await r.caption('', `Door ${dOver - dIn - 2} mm + 2 mm gap.<br><em>Done for you.</em>`)
await wait(2200)
await r.finish(endCard('Inset or overlay.', 'The cut list knows.'))
