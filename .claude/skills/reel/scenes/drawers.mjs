// Feature: drawer runner systems. A base unit 600 x 720 x 560; in the drawer dialog the runner system is
// switched (Hettich Quadro → Blum → ball-bearing → Blum) and the inside width follows; then 3 → 4 drawers.
import { reel, endCard } from '../lib.mjs'

const r = await reel(import.meta.url, { project: 'Base unit', flash: true })
const { tool, dlg, inputs, P, wait, page } = r
const SIZE = [[1, '600'], [2, '720'], [3, '560']]
const IN = [540, 700]
const shelves = () => dlg.locator('label', { hasText: 'Number of shelves' }).locator('input')
const runner = () => dlg.locator('label', { hasText: 'Runner system' }).locator('select')
const countIn = () => dlg.locator('label', { hasText: 'Number of drawers' }).locator('input')
async function base() {
  await tool('Carcass').click()
  await inputs.nth(0).fill('Base unit')
  for (const [i, v] of SIZE) { await inputs.nth(i).fill(v); await inputs.nth(i).press('Tab') }
  await dlg.locator('select').first().selectOption({ index: 1 })
  await shelves().fill('0'); await shelves().press('Tab')
  await dlg.locator('button.primary').click()
  await page.keyboard.press('Escape')
}
/** Inside drawer width = width of the bottom in the parts table. */
const inside = () => dlg.locator('table').last().locator('tr', { hasText: 'bottom' }).locator('td').nth(3).innerText().then((t) => t.split('×')[0].trim())
async function pick(label, name) {
  await r.choose(runner(), label)
  await wait(150)
  await r.caption(name, `Inside width <em>${await inside()} mm</em>`)
  await wait(1700)
}

// --- hook: the unit with four Blum drawers, open, built off camera ---
await r.nameProject()
await base()
await tool(/^Drawers/).click()
await page.mouse.click(...P(...IN))
await runner().selectOption({ label: 'Blum TANDEM / MOVENTO' })
// Enter in a dialog field confirms the dialog – Tab out of fields instead
await countIn().fill('4'); await countIn().press('Tab')
await dlg.locator('button.primary').click()
await page.keyboard.press('Escape')
await wait(900)
await r.jump(...P(540, 700))
await r.zoomOut()
await page.keyboard.press('o')
await r.hideCursor()
await wait(1500)

await r.startCast()
await r.caption('', 'Blum or Hettich?<br>Drawers sized <em>right</em>.')
await r.resetApp(base)

await r.caption('Step 1', 'Click → <em>drawers</em>')
await r.clickEl(tool(/^Drawers/), 380)
await r.moveTo(...P(...IN), 400)
await wait(400)
await r.clickHere()
await wait(500)
// zoom on the dialog: count, runner system and parts table in view
await r.zoomTo([140, 770], 1.4)
await wait(900)
await r.snap('dialog')

await r.caption('Hettich Quadro', `Inside width <em>${await inside()} mm</em>`)
await r.moveTo(...(await r.at(runner())), 400)
await wait(1500)
await pick('Blum TANDEM / MOVENTO', 'Blum TANDEM / MOVENTO')
await pick('Ball-bearing side mount (13 mm clearance)', 'Ball-bearing runners')
await pick('Blum TANDEM / MOVENTO', 'Blum TANDEM / MOVENTO')

await r.caption('Step 2', 'Change the <em>count</em>')
await r.clickEl(countIn(), 380)
await page.keyboard.press('Control+A')
await page.keyboard.type('4', { delay: 60 })
await page.keyboard.press('Tab')
await wait(300)
await r.caption('Step 2', 'Fronts <em>resize</em> too')
await wait(1500)
await r.snap('count')

await r.zoomTo([540, 675], 1)
await wait(950) // the zoom must settle before clicking, or the click lands beside the button
await r.clickEl(dlg.locator('button.primary'), 380)
await wait(250)
await page.keyboard.press('Escape')
await r.caption('', 'Every drawer <em>fits</em>.')
await r.moveTo(...P(540, 700), 300)
await r.zoomOut()
await page.keyboard.press('o')
await wait(1700)
await r.snap('open')

await r.caption('Step 3', 'One click → <em>cut list</em>')
await r.clickEl(r.app.getByRole('tab', { name: 'Cut list' }), 420)
await wait(400)
await r.caption('', 'Sized for your runners.<br><em>Ready to cut.</em>')
await r.zoomTo([0, 0], 1.6, 1100)
await r.moveTo(...P(350, 475), 500)
await wait(1900)
await r.snap('cutlist')
await r.finish(endCard('Blum & Hettich', 'built in.'))
