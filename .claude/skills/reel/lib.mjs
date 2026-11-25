// Shared recorder for Kerfmate reels: a 1080x1920 stage (captions, timer, bottom bar, end card) with the app in
// an iframe below the captions, captured by a CDP screencast. A scene script drives it:
//
//   const r = await reel(import.meta.url, { project: 'Wardrobe' })
//   ...build the hook off camera...
//   await r.startCast()
//   await r.caption('', 'Hook text')  ...  await r.resetApp(async () => { ...off-camera setup... })
//   ...the show...
//   await r.finish(endCardHtml)
//
// `node scenes/x.mjs --dry` runs without recording and saves snapshots (r.snap) to out/x/shots for checking.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const SKILL = path.dirname(new URL(import.meta.url).pathname)
export const APP = process.env.REEL_APP ?? 'http://localhost:5199'
/** The app iframe starts this far below the stage top (the caption area). */
export const TOP = 330

/**
 * Open the stage. Options: project (name shown in the cut list title), flash (parts-table cells that change
 * flash orange), headed.
 */
export async function reel(sceneUrl, { project = 'Project', flash = false } = {}) {
  const name = path.basename(new URL(sceneUrl).pathname, '.mjs')
  const OUT = path.join(SKILL, 'out', name)
  const FRAMES = path.join(OUT, 'frames')
  const RECORD = !process.argv.includes('--dry')
  fs.rmSync(FRAMES, { recursive: true, force: true })
  fs.mkdirSync(FRAMES, { recursive: true })
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true })

  const browser = await chromium.launch({
    headless: !process.argv.includes('--headed'),
    channel: 'chromium',
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
  })
  const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 }, locale: 'en-US' })

  // Inside the app iframe: no side panels (html.props shows the properties panel), a drawn cursor and click ripples.
  await ctx.addInitScript(() => {
    if (window === window.top) return
    const css = `
      .workspace:not(.workspace--single) { grid-template-columns: 0 1fr 0 !important }
      .workspace:not(.workspace--single) > *:not(:nth-child(2)) { overflow: hidden !important; visibility: hidden }
      html.props .workspace:not(.workspace--single) { grid-template-columns: 0 1fr 320px !important }
      html.props .workspace:not(.workspace--single) > *:nth-child(3) { visibility: visible !important; overflow: auto !important }
      .tool .tool__text { display: inline !important }
      .tool--secondary, .toolbar__group--end, .toolbar__label, .view-buttons, .selection-bar { display: none !important }
      .modal:not(.modal--drawer):not(.modal--wide) { zoom: 1.5 }
      [data-tip]::after, [data-tip]::before, .tooltip { display: none !important }
      #rc-cursor { position: fixed; left: 0; top: 0; width: 44px; height: 44px; z-index: 2147483647; pointer-events: none;
                   transform: translate(-6px, -4px); filter: drop-shadow(0 3px 4px rgba(0,0,0,.45)) }
      .rc-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 24px; height: 24px; margin: -12px 0 0 -12px;
                   border-radius: 50%; border: 5px solid #ffb547; animation: rc .5s ease-out forwards }
      @keyframes rc { to { transform: scale(3.2); opacity: 0 } }
      * { cursor: none !important }`
    addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style')
      st.textContent = css
      document.head.append(st)
      const c = document.createElement('div')
      c.id = 'rc-cursor'
      c.innerHTML = `<svg viewBox="0 0 24 24" width="44" height="44"><path d="M4 2 L4 19 L8.6 14.8 L11.6 21.5 L14.6 20.2 L11.7 13.6 L18 13.4 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`
      document.body.append(c)
      const move = (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px' }
      addEventListener('pointermove', move, true)
      addEventListener('pointerdown', (e) => {
        move(e)
        const r = document.createElement('div')
        r.className = 'rc-ripple'
        r.style.left = e.clientX + 'px'
        r.style.top = e.clientY + 'px'
        document.body.append(r)
        setTimeout(() => r.remove(), 600)
      }, true)
    })
  })
  if (flash) {
    // A parts-table cell that changes flashes orange, so the viewer sees what was recalculated.
    await ctx.addInitScript(() => {
      if (window === window.top) return
      addEventListener('DOMContentLoaded', () => {
        new MutationObserver((ms) => {
          const cells = new Set()
          for (const m of ms) {
            const el = m.target.nodeType === 1 ? m.target : m.target.parentElement
            const td = el?.closest?.('.modal table td')
            if (td) cells.add(td)
            if (m.type === 'childList' && el?.closest?.('.modal table')) for (const n of m.addedNodes) if (n.nodeType === 1) n.querySelectorAll?.('td').forEach((c) => cells.add(c))
          }
          for (const td of cells) td.animate([{ background: 'rgba(255,181,71,.6)', color: '#0e1014' }, { background: 'transparent' }], { duration: 1100, easing: 'ease-out' })
        }).observe(document.body, { subtree: true, childList: true, characterData: true })
      })
    })
  }

  const page = await ctx.newPage()
  // a known harmless React warning in the app; anything else is worth seeing
  page.on('pageerror', (e) => e.message.includes('removeChild') || console.log('pageerror', e.message))
  await page.route(`${APP}/__reel`, (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(SKILL, 'stage.html')) }))
  await page.goto(`${APP}/__reel`)
  await page.waitForTimeout(2500)

  const app = page.frameLocator('#app')
  const frame = () => page.frames().find((f) => f !== page.mainFrame())
  const wait = (ms) => page.waitForTimeout(ms)
  const dlg = app.locator('.modal')
  const inputs = dlg.locator('input:not([type=checkbox])')
  /** A toolbar button by its label, e.g. tool(/^Drawers/) or tool('Carcass'). */
  const tool = (name) => app.locator('.toolbar').getByRole('button', { name: typeof name === 'string' ? new RegExp('^' + name) : name })

  // --- the mouse: moves are eased, the drawn cursor in the iframe follows ---
  const mouse = { x: 700, y: 1500 }
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
  async function moveTo(x, y, ms = 450) {
    const [x0, y0] = [mouse.x, mouse.y]
    const t0 = Date.now()
    for (;;) {
      const k = ease(Math.min(1, (Date.now() - t0) / ms))
      await page.mouse.move(x0 + (x - x0) * k, y0 + (y - y0) * k)
      if (k >= 1) break
      await wait(8)
    }
    mouse.x = x
    mouse.y = y
  }
  /** Put the mouse somewhere without a visible move (off camera). */
  async function jump(x, y) {
    await page.mouse.move(x, y)
    mouse.x = x
    mouse.y = y
  }
  async function clickAt(x, y, ms) {
    await moveTo(x, y, ms)
    await wait(120)
    await page.mouse.down()
    await wait(70)
    await page.mouse.up()
  }
  const clickHere = () => clickAt(mouse.x, mouse.y, 60)

  // --- coordinates: app-iframe px to stage px, through the current zoom of the iframe ---
  let zoom = { o: [540, 675], s: 1 }
  const P = (x, y) => [zoom.o[0] + (x - zoom.o[0]) * zoom.s, TOP + zoom.o[1] + (y - zoom.o[1]) * zoom.s]
  /** Centre of an element inside the app, in stage px. */
  async function at(loc) {
    const c = await loc.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
    return P(...c)
  }
  async function clickEl(loc, ms) { await clickAt(...(await at(loc)), ms) }
  /** Zoom the app iframe (a CSS transform on the stage); s = 1 zooms back. Wait `ms` before the next click. */
  async function zoomTo(origin, s, ms = 800) {
    zoom = { o: origin, s }
    await page.evaluate(([o, s, ms]) => {
      const f = document.getElementById('app')
      f.style.transition = `transform ${ms}ms cubic-bezier(.4,0,.2,1)`
      f.style.transformOrigin = `${o[0]}px ${o[1]}px`
      f.style.transform = s === 1 ? '' : `scale(${s})`
    }, [origin, s, ms])
  }

  // --- stage ---
  const caption = (step, html) => page.evaluate(([s, h]) => window.caption(s, h), [step, html])
  const timerStart = () => page.evaluate(() => window.timerStart())
  /** Stops the timer; returns the milliseconds. */
  const timerStop = () => page.evaluate(() => window.timerStop())
  let shot = 0
  const snap = async (label) => { if (!RECORD) await page.screenshot({ path: path.join(OUT, 'shots', `${++shot}-${label}.png`) }) }
  const hideCursor = () => app.locator('#rc-cursor').evaluate((el) => (el.style.display = 'none'))

  // --- app helpers ---
  /** Project name, for the cut list title. */
  async function nameProject(name = project) {
    const n = app.locator('.project-name')
    await n.fill(name)
    await n.press('Enter')
    await n.evaluate((el) => el.blur())
  }
  async function zoomOut(ticks = 5) {
    for (let i = 0; i < ticks; i++) { await page.mouse.wheel(0, 25); await wait(30) }
  }
  /** Show or hide the properties panel (cabinet size, etc.). */
  const props = (on) => frame().evaluate((on) => document.documentElement.classList.toggle('props', on), on)
  /**
   * Choose in a <select> as a viewer would see it: the browser's own popup doesn't show in the screencast, so a
   * list is drawn under the select (at the dialog's zoom), the cursor points at the option and clicks it.
   */
  async function choose(sel, label) {
    await moveTo(...(await at(sel)), 320)
    await wait(120)
    await sel.evaluate((s) => {
      const r = s.getBoundingClientRect()
      const z = r.width / s.offsetWidth
      const ripple = document.createElement('div')
      ripple.className = 'rc-ripple'
      ripple.style.left = r.x + r.width / 2 + 'px'
      ripple.style.top = r.y + r.height / 2 + 'px'
      document.body.append(ripple)
      setTimeout(() => ripple.remove(), 600)
      const list = document.createElement('div')
      list.id = 'rc-dd'
      Object.assign(list.style, {
        position: 'fixed', left: r.x + 'px', top: r.bottom + 2 + 'px', width: r.width + 'px', zIndex: 2147483000,
        background: '#24282e', border: '1px solid #444b54', borderRadius: '4px', padding: '3px 0',
        boxShadow: '0 8px 22px rgba(0,0,0,.5)', font: `${13 * z}px system-ui, sans-serif`, color: '#e4e7eb',
      })
      for (const o of s.options) {
        const it = document.createElement('div')
        it.textContent = (o.selected ? '✓ ' : ' ') + o.text
        Object.assign(it.style, { padding: `${6 * z}px ${10 * z}px`, whiteSpace: 'nowrap' })
        it.onpointerenter = () => (it.style.background = '#2b63d6')
        it.onpointerleave = () => (it.style.background = '')
        list.append(it)
      }
      list.addEventListener('click', () => list.remove())
      document.body.append(list)
    })
    await wait(450)
    await moveTo(...(await at(app.locator('#rc-dd > div', { hasText: label }).first())), 380)
    await wait(300)
    await snap('dropdown')
    await page.mouse.down(); await wait(70); await page.mouse.up()
    await sel.selectOption({ label })
  }

  // --- recording: frames, cuts (dropped spans) and fast parts ---
  const frames = []
  const cut = []
  const speed = []
  let cdp
  async function startCast() {
    cdp = await ctx.newCDPSession(page)
    cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
      const file = path.join(FRAMES, `f${String(frames.length).padStart(5, '0')}.jpg`)
      fs.writeFileSync(file, Buffer.from(data, 'base64'))
      frames.push({ file, t: metadata.timestamp })
      await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    if (RECORD) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 })
  }
  const now = () => Date.now() / 1000
  /** Run fn off camera: what happens meanwhile is cut from the video. */
  async function offCamera(fn) {
    cut.push(now())
    await fn()
    cut.push(now())
  }
  /**
   * The hook ends: zoom in slightly on what was built, then a fresh app (storage cleared, reloaded) and `setup`
   * done off camera, e.g. naming the project.
   */
  async function resetApp(setup) {
    await zoomTo([540, 675], 1.07, 1600)
    await wait(1500)
    await offCamera(async () => {
      await page.evaluate(async () => {
        const f = document.getElementById('app')
        const load = () => new Promise((r) => (f.onload = r))
        f.contentWindow.localStorage.clear()
        f.src = 'about:blank'
        await load()
        localStorage.clear()
        f.src = '/'
        await load()
      })
      await zoomTo([540, 675], 1, 0)
      await wait(1800)
      await nameProject()
      if (setup) await setup()
      await page.mouse.move(mouse.x, mouse.y)
    })
  }
  /** Badge shown in the corner while the part plays `factor` times faster. */
  async function fast(on, factor = 3) {
    if (on) speed.push([now()])
    else speed.at(-1).push(now(), factor)
    await page.evaluate(([on, f]) => {
      let b = document.getElementById('speed')
      if (!b) {
        b = document.createElement('div')
        b.id = 'speed'
        Object.assign(b.style, { position: 'absolute', left: '28px', top: '356px', zIndex: 5, background: 'rgba(14,16,20,.92)',
          border: '3px solid #ffb547', borderRadius: '999px', padding: '6px 22px', font: "800 42px 'Fira Sans', sans-serif", color: '#ffb547' })
        document.body.append(b)
      }
      b.textContent = `${f}×`
      b.style.display = on ? 'block' : 'none'
    }, [on, factor])
  }
  /** End card, then stop and save the frame timings for build.cjs. */
  async function finish(endCard) {
    await page.evaluate((h) => window.endCard(h), endCard)
    await wait(2000)
    if (RECORD) await cdp.send('Page.stopScreencast')
    await wait(200)
    fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify({ frames, cut, speed }))
    console.log('frames', frames.length, 'span', frames.length && (frames.at(-1).t - frames[0].t).toFixed(1), 's')
    await browser.close()
  }

  return {
    page, app, frame, dlg, inputs, tool, wait, mouse, moveTo, jump, clickAt, clickHere, clickEl, at, P, zoomTo,
    caption, timerStart, timerStop, snap, hideCursor, nameProject, zoomOut, props, choose,
    startCast, offCamera, resetApp, fast, finish,
  }
}

/** The usual end card: logo, name, a two-line message and the link. */
export const endCard = (line1, line2, link = 'Try it: app.kerfmate.com') => `
  <div class="logo"></div>
  <div class="big">Kerf<em>mate</em></div>
  <div class="t">${line1}<br>${line2}</div>
  <div class="s">${link}</div>`
