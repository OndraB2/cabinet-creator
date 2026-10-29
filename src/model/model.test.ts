import { afterEach, describe, expect, it } from 'vitest'
import type { Drawer, Panel, Project } from './types'
import { DEFAULT_ROOM, emptyProject, makePanel } from './defaults'
import { openingProblem } from './room'
import { createCarcass, DEFAULT_CARCASS, type CarcassOptions } from './templates'
import { joinPanels, solve, swapJoint } from './joints'
import { insertBetween } from './insert'
import { buildCutList, cutPart } from './cutlist'
import { centerInRoom, snapDelta, movedProject } from './snapping'
import { clearGaps } from './measure'
import { evalExpr } from './expr'
import { copyInside, pasteInside, planAt, type ClipItem, type InsideKind } from './place'
import { allUnits, buildDrawer, cabinetSpan, defaultDrawer, shownPanels, extensionShare, findCompartment, hingeOf, unitOf } from './drawers'
import { carcassOf, partName, renameCabinet, wholeCabinet } from './names'
import { drawerPartName, groupParts, shortName } from './groups'
import { duplicatePanels } from './duplicate'
import { drawerSection, readableScale } from './drawerSection'
import { extractCabinet, insertCabinet, isCabinetTemplate } from './cabinetFile'
import { cabinetSize, resizeCabinet } from './resize'
import { rotatePanel, vec } from './geometry'
import { setLang } from '../i18n'

// The names and messages below are the Czech ones (Node would pick English from its locale).
setLang('cs')

const carcass = (o: Partial<CarcassOptions> = {}): Project => {
  const r = createCarcass(
    emptyProject(),
    { ...DEFAULT_CARCASS, back: 'none', shelves: 0, frontBandId: undefined, name: '', ...o },
    vec(0, 0, 0),
  )
  if (typeof r === 'string') throw new Error(r)
  return r
}
/** Drawers as they were before the Hettich default: overlay fronts, ball runners, bottom underneath. */
const CLASSIC: Partial<Drawer> = {
  front: 'overlay',
  runner: 'ball',
  sideClearance: 13,
  bottom: 'under',
  sideInset: undefined,
  bottomRaise: undefined,
  boxGap: undefined,
  overhang: undefined,
  runnerPreset: undefined,
}
const classicDrawer = (p: Project, refs: Parameters<typeof defaultDrawer>[1], prefs: Partial<Drawer> = {}) =>
  defaultDrawer(p, refs, { ...CLASSIC, ...prefs })
const byName = (p: Project, name: string): Panel => {
  const panel = p.panels.find((x) => x.name.toLowerCase() === name.toLowerCase())
  if (!panel) throw new Error(`no panel ${name}`)
  return panel
}
const finished = (p: Project, name: string) => {
  const c = cutPart(p, byName(p, name))
  return [c.length, c.width]
}
const cut = (p: Project, name: string) => {
  const c = cutPart(p, byName(p, name))
  return [c.cutLength, c.cutWidth]
}
const ok = <T>(r: T | string): T => {
  if (typeof r === 'string') throw new Error(r)
  return r
}

describe('carcass 600×720×560, DTD 18', () => {
  it('bottom and top between the sides', () => {
    const p = carcass()
    expect(finished(p, 'bok levý')).toEqual([720, 560])
    expect(finished(p, 'bok pravý')).toEqual([720, 560])
    expect(finished(p, 'dno')).toEqual([564, 560])
    expect(finished(p, 'strop')).toEqual([564, 560])
    expect(byName(p, 'dno').pos.x).toBe(18)
    expect(byName(p, 'strop').pos.y).toBe(702)
  })

  it('deducts ABS 2 mm on the front edge', () => {
    const p = carcass({ frontBandId: 'b_abs2' })
    expect(cut(p, 'bok levý')).toEqual([720, 558])
    expect(cut(p, 'dno')).toEqual([564, 558])
    expect(finished(p, 'dno')).toEqual([564, 560])
  })

  it('banding a finished carcass shrinks the board, not the carcass', () => {
    const p = carcass()
    const side = byName(p, 'bok levý')
    side.edges['z+'] = 'b_abs1'
    side.edges['y+'] = 'b_abs2'
    const q = solve(p).project
    expect(byName(q, 'bok levý').size).toEqual({ x: 18, y: 720, z: 560 })
    expect(cut(q, 'bok levý')).toEqual([718, 559])
  })

  it('sides standing on the bottom / under the top', () => {
    const p = carcass({ bottom: 'over', top: 'over' })
    expect(finished(p, 'bok levý')).toEqual([684, 560])
    expect(finished(p, 'dno')).toEqual([600, 560])
    expect(finished(p, 'strop')).toEqual([600, 560])
  })

  it('swapping every corner gives the same result as building it that way', () => {
    let p = carcass()
    const ids = (n: string) => byName(p, n).id
    for (const side of ['bok levý', 'bok pravý']) {
      for (const flat of ['dno', 'strop']) p = ok(swapJoint(p, ids(side), ids(flat)))
    }
    expect(finished(p, 'bok levý')).toEqual([684, 560])
    expect(finished(p, 'bok pravý')).toEqual([684, 560])
    expect(finished(p, 'dno')).toEqual([600, 560])
    expect(byName(p, 'bok pravý').pos).toEqual({ x: 582, y: 18, z: 0 })
    // and back again
    p = ok(swapJoint(p, ids('bok levý'), ids('dno')))
    expect(finished(p, 'dno')).toEqual([582, 560])
    expect(byName(p, 'dno').pos.x).toBe(18)
  })

  it('moving the right side to width 800 resizes bottom, top and shelves', () => {
    const p0 = carcass({ shelves: 2 })
    const right = byName(p0, 'bok pravý')
    const p = movedProject(p0, [right.id], vec(200, 0, 0))
    expect(finished(p, 'dno')).toEqual([764, 560])
    expect(finished(p, 'police 1')).toEqual([764, 560])
  })

  it('changing the material thickness ripples through', () => {
    const p0 = carcass()
    p0.materials.find((m) => m.id === 'm_dtd_white')!.thickness = 25
    const p = solve(p0).project
    // outer width stays 600: 600 − 2×25 (no grain → longer side first)
    expect(finished(p, 'dno')).toEqual([560, 550])
    expect(byName(p, 'bok pravý').pos.x).toBe(575)
  })
})

describe('insert between', () => {
  it('spreads shelves evenly between bottom and top', () => {
    const p = carcass({ shelves: 2 })
    const s1 = byName(p, 'police 1')
    const s2 = byName(p, 'police 2')
    // free space 18..702 = 684, minus 2×18 → 3 gaps of 216
    expect(s1.pos.y).toBe(234)
    expect(s2.pos.y).toBe(468)
    expect(finished(p, 'police 1')).toEqual([564, 560])
  })

  it('shelves stop at an inset back and honour the front setback', () => {
    const p = carcass({ back: 'inset', shelves: 1, shelfSetback: 20 })
    const back = byName(p, 'záda')
    expect(back.size).toEqual({ x: 564, y: 684, z: 3 })
    expect(back.pos).toEqual({ x: 18, y: 18, z: 0 })
    const shelf = byName(p, 'police')
    expect(shelf.pos.z).toBe(3)
    expect(shelf.size.z).toBe(560 - 3 - 20)
  })

  it('overlay back is 3 mm short of every outer edge and shortens the depth', () => {
    const p = carcass({ back: 'overlay' })
    expect(byName(p, 'záda').size).toEqual({ x: 594, y: 714, z: 3 })
    expect(byName(p, 'záda').pos).toEqual({ x: 3, y: 3, z: 0 })
    expect(finished(p, 'bok levý')).toEqual([720, 557])
  })

  it('overlay back follows the carcass', () => {
    const p0 = carcass({ back: 'overlay', bottom: 'over', top: 'over' })
    const p = movedProject(p0, [byName(p0, 'bok pravý').id], vec(200, 0, 0))
    expect(byName(p, 'záda').size.x).toBe(794)
    const q = movedProject(p, [byName(p, 'strop').id], vec(0, 100, 0))
    expect(byName(q, 'záda').size.y).toBe(814)
  })

  it('back inset is configurable and cannot be swapped like a corner', () => {
    const p = carcass({ back: 'overlay', backInset: 0 })
    expect(byName(p, 'záda').size).toEqual({ x: 600, y: 720, z: 3 })
    expect(typeof swapJoint(p, byName(p, 'záda').id, byName(p, 'bok levý').id)).toBe('string')
  })

  it('partition between bottom and top', () => {
    const p0 = carcass()
    const r = ok(
      insertBetween(p0, byName(p0, 'dno').id, byName(p0, 'strop').id, {
        name: 'příčka',
        materialId: 'm_dtd_white',
        thicknessAxis: 'x',
        count: 1,
        placement: 'even',
        setbackStart: 0,
        setbackEnd: 0,
      }),
    )
    const part = byName(r.project, 'příčka')
    expect(part.size).toEqual({ x: 18, y: 684, z: 560 })
    expect(part.pos.x).toBe(291)
  })

  it('rejects non-parallel panels', () => {
    const p = carcass()
    expect(typeof insertBetween(p, byName(p, 'dno').id, byName(p, 'bok levý').id, {} as never)).toBe('string')
  })
})

describe('placing shelves and partitions by pointing into the cabinet', () => {
  const place = (p: Project, point: [number, number, number], kind: InsideKind, setback = 0) => {
    const plan = planAt(p, vec(...point), kind, { count: 1, setback, bandId: undefined })
    if (!plan) throw new Error('no compartment')
    return ok(insertBetween(p, plan.a, plan.b, plan.options)).project
  }

  it('a partition below a shelf goes between bottom and shelf, in the middle', () => {
    const p0 = carcass({ shelves: 1, frontBandId: 'b_abs1' }) // shelf at 351..369
    const p = place(p0, [300, 100, 300], 'partition')
    const part = byName(p, 'příčka')
    expect(part.size).toEqual({ x: 18, y: 333, z: 560 })
    expect(part.pos).toEqual({ x: 291, y: 18, z: 0 })
    expect(part.edges['z+']).toBe('b_abs1') // front band follows the cabinet
  })

  it('a shelf in a side compartment spans to the partition and follows the carcass', () => {
    const p1 = place(carcass({ shelves: 1 }), [300, 100, 300], 'partition')
    const p = place(p1, [100, 100, 300], 'shelf', 10)
    const shelf = byName(p, 'police 2')
    expect(shelf.size).toEqual({ x: 273, y: 18, z: 550 })
    expect(shelf.pos.y).toBe(175.5)
    // the existing shelf moves up → partition grows; the new shelf stays at its height
    const moved = movedProject(p, [byName(p, 'police').id], vec(0, 100, 0))
    expect(byName(moved, 'příčka').size.y).toBe(433)
  })

  it('a shelf above an existing one fills the free space above it', () => {
    const p = place(carcass({ shelves: 1 }), [300, 500, 300], 'shelf')
    // free 369..702 → middle
    expect(byName(p, 'police 2').pos.y).toBe(369 + (333 - 18) / 2)
  })

  it('several shelves at once are spread evenly over the compartment and named in sequence', () => {
    const p0 = carcass({ name: 'Skříňka', shelves: 1 }) // existing 'Skříňka – police' at 351..369
    const plan = planAt(p0, vec(300, 100, 300), 'shelf', { count: 3, setback: 0, bandId: undefined })!
    const p = ok(insertBetween(p0, plan.a, plan.b, plan.options)).project
    const added = ['Skříňka – police 2', 'Skříňka – police 3', 'Skříňka – police 4'].map((n) => byName(p, n))
    // free 18..351 = 333, minus 3×18 → 4 gaps of 69.75
    expect(added.map((x) => x.pos.y)).toEqual([87.75, 175.5, 263.25])
    expect(added.every((x) => x.size.x === 564)).toBe(true)
  })

  it('outside the cabinet there is nothing to place into', () => {
    expect(planAt(carcass(), vec(-50, 100, 300), 'shelf', { count: 1, setback: 0, bandId: undefined })).toBeNull()
    expect(planAt(carcass(), vec(300, 100, 700), 'shelf', { count: 1, setback: 0, bandId: undefined })).toBeNull()
  })
})

describe('joining free panels', () => {
  it('a corner joint pulls the butt panel onto the over panel', () => {
    const side = makePanel('bok', 'm_dtd_white', 'x', vec(0, 0, 0), vec(18, 700, 400))
    const shelf = makePanel('deska', 'm_dtd_white', 'y', vec(40, 0, 0), vec(300, 18, 400))
    const p = ok(joinPanels({ ...emptyProject(), panels: [side, shelf] }, side.id, shelf.id))
    const s = byName(p, 'deska')
    expect(s.pos.x).toBe(18)
    expect(s.size.x).toBe(322)
  })

  it('a snapped T-joint keeps the geometry', () => {
    const side = makePanel('bok', 'm_dtd_white', 'x', vec(0, 0, 0), vec(18, 700, 400))
    const shelf = makePanel('deska', 'm_dtd_white', 'y', vec(18, 300, 0), vec(300, 18, 400))
    const p = ok(joinPanels({ ...emptyProject(), panels: [side, shelf] }, side.id, shelf.id))
    expect(byName(p, 'bok').size.y).toBe(700)
    expect(byName(p, 'deska').pos).toEqual({ x: 18, y: 300, z: 0 })
    expect(p.joints).toHaveLength(1)
  })
})

describe('cut list', () => {
  it('groups equal parts and sums area and banding', () => {
    const p = carcass({ frontBandId: 'b_abs2' })
    const list = buildCutList(p)
    expect(list.groups).toHaveLength(2)
    const sides = list.groups.find((g) => g.cutLength === 720)!
    expect(sides.count).toBe(2)
    expect(list.bandLength[0].metres).toBeCloseTo((2 * 720 + 2 * 564) / 1000) // front edge of a side is 720 long
    expect(list.materialArea[0].area).toBeCloseTo((2 * 720 * 560 + 2 * 564 * 560) / 1e6)
  })

  it('length follows the grain even when it is the shorter side', () => {
    const p = carcass({ materialId: 'm_dtd_oak' })
    // bottom grain runs along x (564), depth 560 – fine; make a wide-but-short panel
    const panel = makePanel('lišta', 'm_dtd_oak', 'z', vec(0, 0, 0), vec(100, 800, 18), 'x')
    const c = cutPart({ ...p, panels: [panel] }, panel)
    expect([c.length, c.width]).toEqual([100, 800])
  })

  it('premill allowance adds material per banded edge', () => {
    const p = carcass({ frontBandId: 'b_abs2' })
    p.settings.premillAllowance = 1
    expect(cut(p, 'dno')).toEqual([564, 559])
  })
})

describe('helpers', () => {
  it('snaps a dragged panel onto a nearby face', () => {
    const a = makePanel('a', 'm_dtd_white', 'x', vec(0, 0, 0), vec(18, 700, 400))
    const b = makePanel('b', 'm_dtd_white', 'x', vec(500, 0, 0), vec(18, 700, 400))
    const p = { ...emptyProject(), panels: [a, b] }
    expect(snapDelta(p, [b.id], vec(-475, 0, 0), 15).x).toBe(-482)
    expect(snapDelta(p, [b.id], vec(-300.4, 0, 0), 15).x).toBe(-300)
  })

  it('measures clear gaps between shelves', () => {
    const p = carcass({ shelves: 1 })
    const gaps = clearGaps(p, byName(p, 'police')).map((g) => g.value)
    expect(gaps).toEqual([333, 333])
  })

  it('evaluates dimension expressions', () => {
    expect(evalExpr('600-2*18')).toBe(564)
    expect(evalExpr('(720 - 36) / 3')).toBe(228)
    expect(evalExpr('12,5')).toBe(12.5)
    expect(evalExpr('12+')).toBeNull()
    expect(evalExpr('alert(1)')).toBeNull()
  })

  it('rotating a panel swaps its axes around the centre', () => {
    const p = makePanel('a', 'm_dtd_white', 'x', vec(0, 0, 0), vec(18, 700, 400), 'y')
    p.edges['z+'] = 'b_abs2'
    const r = rotatePanel(p, 'z')
    expect(r.thicknessAxis).toBe('y')
    expect(r.size).toEqual({ x: 700, y: 18, z: 400 })
    expect(r.pos).toEqual({ x: 9 - 350, y: 350 - 9, z: 0 })
    expect(r.grainAxis).toBe('x')
    expect(r.edges['z+']).toBe('b_abs2')
  })
})

describe('25 mm boards', () => {
  it('a 25 mm carcass deducts 2×25 between the sides', () => {
    const p = carcass({ materialId: 'm_dtd_white25', shelves: 1 })
    expect(finished(p, 'bok levý')).toEqual([720, 560])
    expect(finished(p, 'dno')).toEqual([560, 550])
    expect(byName(p, 'dno').size.y).toBe(25)
    expect(finished(p, 'police')).toEqual([560, 550])
  })

  it('older saved projects get the 25 mm materials once', async () => {
    const { normalizeProject } = await import('../store/projectStore')
    const old = { ...emptyProject(), version: undefined, materials: emptyProject().materials.slice(0, 2) }
    const p = normalizeProject(old)
    expect(p.materials.map((m) => m.thickness)).toContain(25)
    expect(p.version).toBe(2)
    // a current project where the user deleted them stays as it is
    const current = normalizeProject({ ...p, materials: p.materials.filter((m) => m.thickness !== 25) })
    expect(current.materials.map((m) => m.thickness)).not.toContain(25)
  })
})

describe('drawers', () => {
  const withDrawers = (o: Partial<CarcassOptions>, d: Partial<Drawer> = {}) => {
    const p0 = carcass({ back: 'overlay', shelves: 0, frontBandId: 'b_abs2', ...o })
    const refs = findCompartment(p0, vec(300, 300, 300))
    if (!refs) throw new Error('no compartment')
    const drawer = classicDrawer(p0, refs, { name: 'Šuplík', ...d })
    return solve({ ...p0, drawers: [drawer] }).project
  }
  const part = (p: Project, name: string) => cutPart(p, byName(p, name))

  it('three overlay drawers on ball runners', () => {
    const p = withDrawers({})
    // fronts: 600 − 3 wide, 720 / 3 − 3 high, banded all round with ABS 2
    const front = part(p, 'Šuplík 1 – čelo')
    expect([front.length, front.width]).toEqual([597, 237])
    expect([front.cutLength, front.cutWidth]).toEqual([593, 233])
    expect(byName(p, 'Šuplík 1 – čelo').pos).toEqual({ x: 1.5, y: 481.5, z: 560 })
    // box: 564 − 2×13 wide, front height − 40, runner 550 (depth 557 available)
    const side = part(p, 'Šuplík 1 – bočnice')
    expect([side.length, side.width]).toEqual([550, 194]) // 197 − 3 mm bottom underneath
    const wall = part(p, 'Šuplík 1 – přední stěna')
    expect([wall.length, wall.width]).toEqual([502, 194]) // 538 − 2×18
    const bottom = part(p, 'Šuplík 1 – dno')
    expect([bottom.length, bottom.width, bottom.thickness]).toEqual([550, 538, 3])
    expect(p.panels.filter((x) => x.drawerId)).toHaveLength(3 * 6)
  })

  it('inset fronts, grooved bottom, under-mount runners', () => {
    const p = withDrawers({}, { front: 'inset', bottom: 'groove', runner: 'under', sideClearance: 5, count: 2 })
    const front = part(p, 'Šuplík 1 – čelo')
    // opening 564 × 684, gap 3 all round and between
    expect([front.length, front.width]).toEqual([558, 337.5])
    // box behind the 18 mm front: 557 − 18 = 539 → 500 runner; width 564 − 10 = 554
    const side = part(p, 'Šuplík 1 – bočnice')
    expect([side.length, side.width]).toEqual([500, 297.5])
    const bottom = part(p, 'Šuplík 1 – dno')
    // in the side and front grooves; at the back under the back wall, which stands on it
    expect([bottom.length, bottom.width]).toEqual([518 + 14, 500 - 18 + 7])
  })

  it('sides reach below a grooved or inside bottom by the set amount', () => {
    const lift = (d: Partial<Drawer>) => {
      const p = withDrawers({}, { count: 1, ...d })
      return byName(p, 'Šuplík – dno').pos.y - byName(p, 'Šuplík – bočnice').pos.y
    }
    // defaults: 10 in a groove, flush between the walls
    expect(lift({ bottom: 'groove' })).toBe(10)
    expect(lift({ bottom: 'inside' })).toBe(0)
    expect(lift({ bottom: 'groove', bottomRaise: 14 })).toBe(14)
    expect(lift({ bottom: 'inside', bottomRaise: 25 })).toBe(25)
    // nailed underneath: no lift, whatever is set
    expect(lift({ bottom: 'under', bottomRaise: 25 })).toBe(-3)
  })

  it('under-mount runners: the inner face of the drawer side at a set distance from the wall', () => {
    const p = withDrawers({}, { count: 1, runner: 'under', sideInset: 21 })
    const side = byName(p, 'Šuplík – bočnice')
    // compartment wall at x 18: inner face of the left drawer side at 18 + 21, whatever its thickness
    expect(side.pos.x + side.size.x).toBe(18 + 21)
    const thin = withDrawers({}, { count: 1, runner: 'under', sideInset: 21, boxMaterialId: 'm_hdf' })
    const s2 = byName(thin, 'Šuplík – bočnice')
    expect(s2.pos.x + s2.size.x).toBe(18 + 21)
    // side-mounted runners keep the clearance
    const ball = byName(withDrawers({}, { count: 1, runner: 'ball', sideClearance: 13, sideInset: 21 }), 'Šuplík – bočnice')
    expect(ball.pos.x).toBe(18 + 13)
  })

  it('runner presets: Blum / Hettich fill in the maker numbers', async () => {
    const { RUNNER_PRESETS, applyPreset, matchPreset } = await import('./runners')
    const preset = (id: string) => RUNNER_PRESETS.find((p) => p.id === id)!
    const p0 = carcass({ back: 'overlay', shelves: 0 })
    const refs = findCompartment(p0, vec(300, 300, 300))!
    const plain = classicDrawer(p0, refs, { name: 'Šuplík', count: 1 })
    const blum = applyPreset(plain, preset('blum-tandem'))
    // a nailed-on bottom cannot be recessed: switched to a groove
    expect([blum.runner, blum.sideInset, blum.bottom, blum.bottomRaise]).toEqual(['under', 21, 'groove', 13])
    const p = solve({ ...p0, drawers: [blum] }).project
    const side = byName(p, 'Šuplík – bočnice')
    // inner width = opening 564 − 42; bottom 13 above the lower edge of the sides
    expect(byName(p, 'Šuplík – přední stěna').size.x).toBe(564 - 42)
    expect(byName(p, 'Šuplík – dno').pos.y - side.pos.y).toBe(13)

    // same numbers, told apart by the choice; an edit leaves the preset
    expect(matchPreset(blum)?.id).toBe('blum-tandem')
    expect(matchPreset(applyPreset(plain, preset('hettich-quadro-21')))?.id).toBe('hettich-quadro-21')
    expect(matchPreset({ ...blum, sideInset: 22 })).toBeUndefined()
    // back to ball runners: the inner-face setting goes
    expect(applyPreset(blum, preset('ball')).sideInset).toBeUndefined()
  })

  it('new drawers: Hettich Quadro IW 23, inset fronts, bottom between the walls 27,5 above the floor', () => {
    const p0 = carcass({ back: 'overlay', shelves: 0 })
    const d = defaultDrawer(p0, findCompartment(p0, vec(300, 300, 300))!, { name: 'Šuplík', count: 1 })
    expect(d).toMatchObject({
      front: 'inset',
      runner: 'under',
      runnerPreset: 'hettich-quadro-23',
      sideInset: 23,
      bottom: 'inside',
      bottomRaise: 13,
      boxGap: 27.5,
      overhang: 'sides',
    })
    const p = solve({ ...p0, drawers: [d] }).project
    const [side, front, bottom] = ['bočnice', 'přední stěna', 'dno'].map((n) => byName(p, `Šuplík – ${n}`))
    expect(side.pos.x + side.size.x).toBe(18 + 23)
    expect(bottom.pos.y).toBe(18 + 27.5)
    expect(side.pos.y).toBe(18 + 27.5 - 13)
    // the front wall stands on the bottom
    expect(front.pos.y).toBe(bottom.pos.y + bottom.size.y)
    // doors are not drawers: they keep overlay fronts
    expect(defaultDrawer(p0, findCompartment(p0, vec(300, 300, 300))!, {}, 'doors').front).toBe('overlay')
  })

  it('space under the box: centred unless set', () => {
    const lowest = (d: Partial<Drawer>) => {
      const p = withDrawers({}, { count: 1, ...d })
      // the bottom is nailed underneath: the lowest drawer's is the lowest part
      return Math.min(...p.panels.filter((x) => x.name.endsWith('– dno') && x.drawerId).map((x) => x.pos.y))
    }
    // opening 18…702, box 717 − 40 = 677 high: centred 3.5 above the carcass bottom
    expect(lowest({})).toBe(18 + 3.5)
    expect(lowest({ boxGap: 12 })).toBe(18 + 12)
    expect(lowest({ boxGap: 0 })).toBe(18)
    // inset fronts: the lowest cell starts half a gap above the carcass bottom; the space under
    // the box still counts from the carcass bottom
    expect(lowest({ front: 'inset', boxGap: 27.5 })).toBe(18 + 27.5)
    expect(lowest({ front: 'inset', boxGap: 27.5, count: 2 })).toBe(18 + 27.5)
    // a raised bottom: the space counts to the underside of the drawer's bottom, the sides reach lower
    const p = withDrawers({}, { count: 1, front: 'inset', bottom: 'groove', bottomRaise: 10, boxGap: 27.5 })
    expect(byName(p, 'Šuplík – dno').pos.y).toBe(18 + 27.5)
    expect(byName(p, 'Šuplík – bočnice').pos.y).toBe(18 + 17.5)
    // the sides never go below the floor: then the space under the bottom is the overhang
    const q = withDrawers({}, { count: 1, bottom: 'groove', bottomRaise: 10, boxGap: 4 })
    expect(byName(q, 'Šuplík – bočnice').pos.y).toBe(18)
    expect(byName(q, 'Šuplík – dno').pos.y).toBe(28)
  })

  it('back wall stands on a raised bottom; the front wall too when only the sides reach down', () => {
    const box = (d: Partial<Drawer>) => {
      const p = withDrawers({}, { count: 1, bottom: 'inside', bottomRaise: 20, ...d })
      const [side, front, back, bottom] = ['bočnice', 'přední stěna', 'zadní stěna', 'dno'].map((n) => byName(p, `Šuplík – ${n}`))
      return { side, front, back, bottom }
    }
    const a = box({})
    // sides and front reach 20 below the bottom; the back stands on it (20 + 3 higher, as much shorter)
    expect(a.front.pos.y).toBe(a.side.pos.y)
    expect(a.back.pos.y).toBe(a.side.pos.y + 23)
    expect(a.back.size.y).toBe(a.side.size.y - 23)
    // the bottom runs from the back wall's outer face to the front wall's inner face
    expect(a.bottom.pos.z).toBe(a.back.pos.z)
    expect(a.bottom.pos.z + a.bottom.size.z).toBe(a.front.pos.z)

    const b = box({ overhang: 'sides' })
    expect(b.front.pos.y).toBe(b.side.pos.y + 23)
    expect(b.bottom.pos.z + b.bottom.size.z).toBe(b.front.pos.z + b.front.size.z)

    // no lift: everything flush as before, the bottom between all four walls
    const c = box({ bottomRaise: 0 })
    expect([c.front.pos.y, c.back.pos.y]).toEqual([c.side.pos.y, c.side.pos.y])
    expect(c.bottom.pos.z).toBe(c.back.pos.z + c.back.size.z)
  })

  it('box band goes on the top edges only, not on the front edges of the sides', () => {
    const p = withDrawers({}, { boxBandId: 'b_abs05' })
    const side = byName(p, 'Šuplík 1 – bočnice')
    expect(side.edges).toEqual({ 'y+': 'b_abs05' })
    expect(byName(p, 'Šuplík 1 – přední stěna').edges).toEqual({ 'y+': 'b_abs05' })
    // 550 long side: the top edge band narrows the height, the length stays
    expect([part(p, 'Šuplík 1 – bočnice').cutLength, part(p, 'Šuplík 1 – bočnice').cutWidth]).toEqual([550, 193.5])
  })

  it('front heights from the top, the rest share the remainder', () => {
    const p = withDrawers({}, { frontHeights: [150] })
    expect(part(p, 'Šuplík 1 – čelo').width).toBe(150)
    expect(part(p, 'Šuplík 2 – čelo').width).toBe((720 - 153) / 2 - 3)
  })

  it('follows the carcass and disappears with its compartment', () => {
    const p = withDrawers({})
    const wider = movedProject(p, [byName(p, 'bok pravý').id], vec(100, 0, 0))
    expect(part(wider, 'Šuplík 1 – čelo').length).toBe(697)
    expect(part(wider, 'Šuplík 1 – přední stěna').length).toBe(602)
    const gone = solve({ ...p, panels: p.panels.filter((x) => x.name !== 'Dno') }).project
    expect(gone.drawers).toHaveLength(0)
    expect(gone.panels.some((x) => x.drawerId)).toBe(false)
  })

  it('auto runner length respects an inset back', () => {
    const p = withDrawers({ back: 'inset' })
    expect(part(p, 'Šuplík 1 – bočnice').length).toBe(550) // 560 − 3 back = 557 → 550
  })
})

describe('names follow the cabinet', () => {
  it('shelf next to an unprefixed partition still gets the cabinet prefix', () => {
    const p0 = carcass({ name: 'Skříňka', shelves: 0 })
    // a partition added without prefix (e.g. renamed by hand)
    const r = ok(
      insertBetween(p0, byName(p0, 'Skříňka – dno').id, byName(p0, 'Skříňka – strop').id, {
        name: 'Příčka',
        materialId: 'm_dtd_white',
        thicknessAxis: 'x',
        count: 1,
        placement: 'even',
        setbackStart: 0,
        setbackEnd: 0,
      }),
    ).project
    const plan = planAt(r, vec(450, 300, 300), 'shelf', { count: 1, setback: 0, bandId: undefined })!
    expect(r.panels.find((x) => x.id === plan.a)!.name).toBe('Příčka')
    expect(plan.options.name).toBe('Skříňka – police')
    expect(partName(r, plan.a, 'příčka')).toBe('Skříňka – příčka')
  })

  it('a cabinet without a prefix is not named after its drawers', () => {
    const p0 = carcass({ shelves: 0 })
    const p = solve({ ...p0, drawers: [classicDrawer(p0, findCompartment(p0, vec(300, 300, 300))!)] }).project
    expect(groupParts(p).cabinets[0].label).toBe('Skříňka 1')
    expect(partName(p, byName(p, 'dno').id, 'police')).toBe('Police')
  })

  it('drawers get the cabinet prefix too', () => {
    const p = carcass({ name: 'Kuchyň', shelves: 0 })
    const d = classicDrawer(p, findCompartment(p, vec(300, 300, 300))!)
    expect(d.name).toBe('Kuchyň – šuplík')
  })

  it('renaming a cabinet renames all its panels and drawers', () => {
    const p0 = carcass({ shelves: 1 })
    const d = classicDrawer(p0, findCompartment(p0, vec(300, 100, 300))!)
    const p = solve({ ...renameCabinet({ ...p0, drawers: [d] }, byName(p0, 'bok levý').id, 'Komoda'), drawers: [] }).project
    expect(p.panels.map((x) => x.name)).toEqual([
      'Komoda – bok levý',
      'Komoda – bok pravý',
      'Komoda – dno',
      'Komoda – strop',
      'Komoda – police',
    ])
    const q = solve(renameCabinet(solve({ ...p0, drawers: [d] }).project, byName(p0, 'dno').id, 'Komoda')).project
    expect(q.drawers[0].name).toBe('Komoda – šuplík')
    expect(q.panels.some((x) => x.name === 'Komoda – šuplík 1 – čelo')).toBe(true)
  })
})

describe('parts list groups', () => {
  it('groups by cabinet with drawers, unnamed cabinets get a number, loose panels apart', () => {
    let p = carcass({ name: 'Komoda', shelves: 1 })
    const d = classicDrawer(p, findCompartment(p, vec(300, 100, 300))!)
    p = ok(createCarcass({ ...p, drawers: [d] }, { ...DEFAULT_CARCASS, name: '', back: 'none', shelves: 0 }))
    const loose = makePanel('Deska', 'm_dtd_white', 'y', vec(5000, 0, 0), vec(400, 18, 300))
    p = solve({ ...p, panels: [...p.panels, loose] }).project

    const g = groupParts(p)
    expect(g.cabinets.map((c) => c.label)).toEqual(['Komoda', 'Skříňka 1'])
    const komoda = g.cabinets[0]
    expect(komoda.panels.map((x) => shortName(x.name, komoda.prefix))).toEqual([
      'Bok levý',
      'Bok pravý',
      'Dno',
      'Strop',
      'Police',
    ])
    expect(komoda.drawers).toHaveLength(1)
    expect(komoda.drawers[0].panels).toHaveLength(3 * 6)
    expect(shortName(komoda.drawers[0].drawer.name, komoda.prefix)).toBe('Šuplík')
    expect(komoda.size).toEqual({ x: 600, y: 720, z: 560 })
    expect(g.cabinets[1].panels).toHaveLength(4)
    expect(g.loose.map((x) => x.name)).toEqual(['Deska'])
    expect(komoda.drawers[0].panels.slice(0, 2).map((x) => drawerPartName(x.name, 'Komoda – šuplík'))).toEqual([
      '1. čelo',
      '1. bočnice',
    ])
    expect(drawerPartName('Šuplík – dno', 'Šuplík')).toBe('Dno')
    expect(drawerPartName('Komoda – dvířka 2', 'Komoda – dvířka')).toBe('Křídlo 2')
    expect(drawerPartName('Komoda – dvířka', 'Komoda – dvířka')).toBe('Dvířka')
  })
})

describe('duplicating', () => {
  it('a whole cabinet with drawers stays intact and gets its own name', () => {
    const p0 = carcass({ name: 'Komoda', back: 'overlay', shelves: 1 })
    const d = classicDrawer(p0, findCompartment(p0, vec(300, 100, 300))!)
    const p1 = solve({ ...p0, drawers: [d] }).project
    const ids = p1.panels.filter((x) => !x.drawerId).map((x) => x.id)
    const { project: p, newIds } = duplicatePanels(p1, ids)

    expect(newIds).toHaveLength(ids.length)
    const copy = p.panels.filter((x) => newIds.includes(x.id))
    // same shape, shifted right of the original as one block
    for (const [i, c] of copy.entries()) {
      const o = p1.panels.find((x) => x.id === ids[i])!
      expect(c.size).toEqual(o.size)
      expect(c.pos.y).toBe(o.pos.y)
      expect(c.pos.z).toBe(o.pos.z)
      expect(c.pos.x - o.pos.x).toBe(600 + 200)
    }
    expect(copy.map((x) => x.name)).toContain('Komoda 2 – bok levý')
    expect(p.joints).toHaveLength(p1.joints.length * 2)
    expect(p.drawers.map((x) => x.name)).toEqual(['Komoda – šuplík', 'Komoda 2 – šuplík'])
    expect(p.panels.filter((x) => x.drawerId)).toHaveLength(2 * 3 * 6)
    expect(groupParts(p).cabinets.map((c) => c.label)).toEqual(['Komoda', 'Komoda 2'])

    // the copy is still a working cabinet: moving its right side resizes its bottom only
    const right2 = p.panels.find((x) => x.name === 'Komoda 2 – bok pravý')!
    const moved = movedProject(p, [right2.id], vec(100, 0, 0))
    expect(finished(moved, 'Komoda 2 – dno')[0]).toBe(664)
    expect(finished(moved, 'Komoda – dno')[0]).toBe(564)
  })

  it('copying shelves keeps them in their cabinet, joined to its sides', () => {
    const p0 = carcass({ name: 'Skříň 3', shelves: 3 })
    const shelves = p0.panels.filter((x) => x.name.includes('police'))
    const { project: p, newIds } = duplicatePanels(p0, shelves.map((x) => x.id))
    const copies = p.panels.filter((x) => newIds.includes(x.id))
    expect(copies.map((x) => x.name)).toEqual(['Skříň 3 – police 4', 'Skříň 3 – police 5', 'Skříň 3 – police 6'])
    expect(copies.every((x) => x.size.x === 564)).toBe(true)
    expect(copies[0].pos.y).toBe(shelves[0].pos.y + 68)
    // still part of the cabinet, not loose boards
    const g = groupParts(p)
    expect(g.loose).toHaveLength(0)
    expect(g.cabinets).toHaveLength(1)
    expect(g.cabinets[0].label).toBe('Skříň 3')
    // and they follow the carcass
    const wider = movedProject(p, [byName(p, 'Skříň 3 – bok pravý').id], vec(100, 0, 0))
    expect(finished(wider, 'Skříň 3 – police 4')[0]).toBe(664)
  })

  it('a single loose board is marked as a copy', () => {
    const b = makePanel('Deska', 'm_dtd_white', 'y', vec(0, 0, 0), vec(400, 18, 300))
    const { project } = duplicatePanels({ ...emptyProject(), panels: [b] }, [b.id])
    expect(project.panels.map((x) => x.name)).toEqual(['Deska', 'Deska (kopie)'])
  })

  it('with a base point: a whole cabinet moves by exactly the picked offset', () => {
    const p0 = carcass({ name: 'Komoda', shelves: 1 })
    const ids = p0.panels.map((x) => x.id)
    const { project, newIds } = duplicatePanels(p0, ids, vec(600, 0, -50))
    const copies = project.panels.filter((x) => newIds.includes(x.id))
    expect(copies).toHaveLength(ids.length)
    for (const c of copies) {
      const o = p0.panels.find((x) => x.name === c.name.replace('Komoda 2', 'Komoda'))!
      expect([c.pos.x - o.pos.x, c.pos.y - o.pos.y, c.pos.z - o.pos.z]).toEqual([600, 0, -50])
      expect(c.size).toEqual(o.size)
    }
  })

  it('with a base point: a shelf moved up stays joined, moved sideways it is a loose board', () => {
    const p0 = carcass({ name: 'Komoda', shelves: 1 })
    const shelf = byName(p0, 'Komoda – police')
    const up = duplicatePanels(p0, [shelf.id], vec(0, 150, 0))
    const upCopy = up.project.panels.find((x) => up.newIds.includes(x.id))!
    expect(upCopy.pos.y).toBe(shelf.pos.y + 150)
    expect(up.project.joints.filter((j) => j.butt === upCopy.id)).toHaveLength(2)

    const aside = duplicatePanels(p0, [shelf.id], vec(1000, 0, 0))
    const asideCopy = aside.project.panels.find((x) => aside.newIds.includes(x.id))!
    expect(asideCopy.pos.x).toBe(shelf.pos.x + 1000)
    expect(asideCopy.size).toEqual(shelf.size)
    expect(aside.project.joints.some((j) => j.butt === asideCopy.id)).toBe(false)
  })
})

describe('copying shelves into another cabinet', () => {
  const two = () => {
    const a = carcass({ name: 'Skříň 1', width: 900, height: 2200, depth: 600, shelves: 3, shelfSetback: 20, frontBandId: 'b_abs1' })
    return ok(createCarcass(a, { ...DEFAULT_CARCASS, name: 'Skříň 2', width: 600, height: 2200, depth: 600, shelves: 0, frontBandId: 'b_abs2' }))
  }

  it('pasted shelves keep their height, fit the target width and stay joined', () => {
    const p0 = two()
    const shelves = p0.panels.filter((x) => x.name.startsWith('Skříň 1 – police'))
    const clip = copyInside(p0, shelves.map((x) => x.id))
    if (typeof clip === 'string') throw new Error(clip)
    expect(clip.map((c) => c.setback)).toEqual([20, 20, 20])

    const b = p0.panels.find((x) => x.name === 'Skříň 2 – bok levý')!
    const r = pasteInside(p0, vec(b.pos.x + 300, 1000, 300), clip)
    if (typeof r === 'string') throw new Error(r)
    const pasted = r.project.panels.filter((x) => r.newIds.includes(x.id))
    expect(pasted.map((x) => x.name)).toEqual(['Skříň 2 – police', 'Skříň 2 – police 2', 'Skříň 2 – police 3'])
    expect(pasted.map((x) => x.pos.y)).toEqual(shelves.map((x) => x.pos.y))
    expect(pasted.every((x) => x.size.x === 564)).toBe(true)
    expect(pasted[0].size.z).toBe(597 - 20) // overlay back in Skříň 2; same 20 mm front setback
    expect(pasted[0].edges['z+']).toBe('b_abs1') // band of the copied shelf
    // part of Skříň 2 now
    expect(groupParts(r.project).cabinets.find((c) => c.label === 'Skříň 2')!.panels).toHaveLength(8)
    const wider = movedProject(r.project, [byName(r.project, 'Skříň 2 – bok pravý').id], vec(100, 0, 0))
    expect(finished(wider, 'Skříň 2 – police')[0]).toBe(664)
  })

  it('refuses parts that are not shelves or partitions, and spots outside a cabinet', () => {
    const p0 = two()
    expect(typeof copyInside(p0, [byName(p0, 'Skříň 1 – bok levý').id])).toBe('string')
    const clip = copyInside(p0, [byName(p0, 'Skříň 1 – police 1').id]) as ClipItem[]
    expect(typeof pasteInside(p0, vec(-500, 1000, 300), clip)).toBe('string')
  })
})

describe('room', () => {
  const room = { ...DEFAULT_ROOM, enabled: true, width: 3000, depth: 2500, height: 2600 }

  it('cabinets snap to the room walls', () => {
    const side = makePanel('a', 'm_dtd_white', 'x', vec(100, 0, 100), vec(18, 700, 400))
    const p = { ...emptyProject(), panels: [side], room }
    // dragging left by 90 lands on the left wall (x = 0), back by 95 on the back wall
    expect(snapDelta(p, [side.id], vec(-90, 0, 0), 15).x).toBe(-100)
    expect(snapDelta(p, [side.id], vec(0, 0, -95), 15).z).toBe(-100)
    // right wall at 3000
    expect(snapDelta(p, [side.id], vec(2875, 0, 0), 15).x).toBe(3000 - 118)
    // without a room nothing to snap to
    expect(snapDelta({ ...p, room: { ...room, enabled: false } }, [side.id], vec(-90, 0, 0), 15).x).toBe(-90)
  })

  it('centres selected cabinets between the side walls as one block', () => {
    const p0 = { ...carcass({ shelves: 1 }), room } // 600 wide at x 0
    const p1 = ok(createCarcass(p0, { ...DEFAULT_CARCASS, name: 'B', width: 800, shelves: 0 })) // x 600..1400
    const d = classicDrawer(p1, findCompartment(p1, vec(300, 100, 300))!)
    const p2 = solve({ ...p1, drawers: [d] }).project
    // one part of each cabinet is enough
    const r = centerInRoom(p2, [byName(p2, 'dno').id, byName(p2, 'B – strop').id])
    if (typeof r === 'string') throw new Error(r)
    // block 0..1400 → (3000 − 1400) / 2 = 800 from the left wall
    expect(byName(r, 'bok levý').pos.x).toBe(800)
    expect(byName(r, 'B – bok pravý').pos.x + 18).toBe(2200)
    expect(byName(r, 'bok levý').pos.z).toBe(0)
    // drawers came along
    const front = r.panels.find((x) => x.drawerId && x.name.endsWith('čelo'))!
    expect(front.pos.x).toBe(800 + 1.5)
    // only the selected cabinet moves when one is selected
    const one = centerInRoom(p2, [byName(p2, 'B – dno').id]) as Project
    expect(byName(one, 'B – bok levý').pos.x).toBe(1100)
    expect(byName(one, 'bok levý').pos.x).toBe(0)
    expect(typeof centerInRoom({ ...p2, room: undefined }, [byName(p2, 'dno').id])).toBe('string')
  })

  it('cabinets snap to the edges of windows and doors; bad openings are reported', () => {
    const door = { id: 'o1', kind: 'door' as const, wall: 'back' as const, offset: 1000, width: 800, height: 1970, sill: 0 }
    const win = { id: 'o2', kind: 'window' as const, wall: 'left' as const, offset: 500, width: 1200, height: 1400, sill: 900 }
    const r = { ...room, openings: [door, win] }
    const side = makePanel('a', 'm_dtd_white', 'x', vec(1300, 0, 100), vec(18, 700, 400))
    const p = { ...emptyProject(), panels: [side], room: r }
    // the right door jamb is at 1800: dragging the side towards it snaps its left face there
    expect(snapDelta(p, [side.id], vec(495, 0, 0), 15).x).toBe(500)
    // window on the left wall spans z 500..1700
    expect(snapDelta(p, [side.id], vec(0, 0, 395), 15).z).toBe(400)
    expect(openingProblem(r, door)).toBeNull()
    expect(openingProblem(r, { ...door, offset: 2500 })).toBe('length')
    expect(openingProblem(r, { ...win, sill: 1500 })).toBe('height')
  })

  it('in a room the next cabinet goes right next to the previous one', () => {
    const p0 = { ...carcass({ shelves: 0 }), room }
    const p = ok(createCarcass(p0, { ...DEFAULT_CARCASS, name: 'B', shelves: 0 }))
    expect(byName(p, 'B – bok levý').pos.x).toBe(600)
  })
})

describe('doors', () => {
  const build = (p0: Project, point: [number, number, number], prefs: Partial<Drawer> = {}, whole = true) => {
    const refs = findCompartment(p0, vec(...point))!
    const d = defaultDrawer(p0, whole ? cabinetSpan(p0, refs) : refs, prefs, 'doors')
    return solve({ ...p0, drawers: [...p0.drawers, d] }).project
  }
  const doorsOf = (p: Project) => p.panels.filter((x) => x.id.endsWith('_door'))

  it('two overlay leaves over the whole 800 cabinet, ignoring the shelves', () => {
    const p = build(carcass({ name: 'Skříň', width: 800, shelves: 2, frontBandId: 'b_abs2' }), [400, 600, 300])
    const doors = doorsOf(p)
    expect(doors.map((x) => x.name)).toEqual(['Skříň – dvířka 1', 'Skříň – dvířka 2'])
    // 800 − 3 (half gap each side) − 3 between → 2 × 397, height 720 − 3
    expect(doors.map((x) => [x.size.x, x.size.y])).toEqual([
      [397, 717],
      [397, 717],
    ])
    expect(doors[1].pos.x).toBe(1.5 + 397 + 3)
    expect(cutPart(p, doors[0])).toMatchObject({ length: 717, width: 397, cutLength: 713, cutWidth: 393 })
    expect(doors[0].grainAxis).toBe('y')
  })

  it('one inset door in a 600 cabinet', () => {
    const p = build(carcass({ shelves: 0 }), [300, 300, 300], { front: 'inset' })
    const [door] = doorsOf(p)
    // opening 564 × 684 minus 3 mm all round
    expect([door.size.x, door.size.y, door.pos.z]).toEqual([558, 678, 560 - 18])
  })

  it('doors over just the upper compartment above drawers', () => {
    const p0 = carcass({ shelves: 1 }) // shelf at 351..369
    const drawers = solve({ ...p0, drawers: [classicDrawer(p0, findCompartment(p0, vec(300, 100, 300))!)] }).project
    const p = build(drawers, [300, 500, 300], {}, false)
    const [door] = doorsOf(p)
    // from the middle of the shelf (360) + 1.5 to the top 720 − 1.5
    expect([door.pos.y, door.size.y]).toEqual([361.5, 357])
  })

  it('doors follow the carcass', () => {
    const p = build(carcass({ name: 'Skříň', width: 800, shelves: 0 }), [400, 300, 300])
    const wider = movedProject(p, [byName(p, 'Skříň – bok pravý').id], vec(200, 0, 0))
    expect(doorsOf(wider).map((x) => x.size.x)).toEqual([497, 497])
  })
})

describe('open units', () => {
  it('parts map to their drawer or door leaf; hinges per leaf', () => {
    expect(unitOf('d_ab12cd34_2_front')).toBe('d_ab12cd34_2')
    expect(unitOf('d_ab12cd34_0_sideL')).toBe('d_ab12cd34_0')
    expect(unitOf('p_12345678')).toBeNull()
    const d = { count: 2 } as Drawer
    expect([hingeOf(d, 0), hingeOf(d, 1)]).toEqual(['left', 'right'])
    expect(hingeOf({ count: 1, hinge: 'right' } as Drawer, 0)).toBe('right')
    const p0 = carcass({ shelves: 0 })
    const p = solve({ ...p0, drawers: [classicDrawer(p0, findCompartment(p0, vec(300, 300, 300))!)] }).project
    expect(allUnits(p)).toHaveLength(3)
    expect(extensionShare(p.drawers[0])).toBe(1) // full extension by default
    expect(extensionShare({ ...p.drawers[0], fullExtension: false })).toBe(0.75)
  })
})

describe('inset doors make room', () => {
  const withDoors = (front: 'inset' | 'overlay') => {
    const p0 = carcass({ shelves: 2 })
    const refs = cabinetSpan(p0, findCompartment(p0, vec(300, 300, 300))!)
    return solve({ ...p0, drawers: [defaultDrawer(p0, refs, { front }, 'doors')] }).project
  }

  it('shelves behind inset doors are cut back by door thickness + clearance', () => {
    const p = withDoors('inset')
    expect(byName(p, 'police 1').size.z).toBe(560 - 18 - 2)
    expect(byName(p, 'police 1').doorTrim).toBe(20)
    expect(cutPart(p, byName(p, 'police 1')).width).toBe(540)
    // the carcass itself is untouched
    expect(byName(p, 'dno').size.z).toBe(560)
    // solving again does not cut twice
    expect(byName(solve(p).project, 'police 2').size.z).toBe(540)
  })

  it('shelves grow back when the doors go or become overlay', () => {
    const p = withDoors('inset')
    const overlay = solve({ ...p, drawers: p.drawers.map((d) => ({ ...d, front: 'overlay' as const })) }).project
    expect(byName(overlay, 'police 1').size.z).toBe(560)
    expect(byName(overlay, 'police 1').doorTrim).toBeUndefined()
    const none = solve({ ...p, drawers: [] }).project
    expect(byName(none, 'police 2').size.z).toBe(560)
  })

  it('a shelf added later behind inset doors is cut back too', () => {
    const p = withDoors('inset')
    const plan = planAt(p, vec(300, 100, 300), 'shelf', { count: 1, setback: 0, bandId: undefined })!
    const r = ok(insertBetween(p, plan.a, plan.b, plan.options))
    const added = r.project.panels.find((x) => x.id === r.newIds[0])!
    expect([added.size.z, added.doorTrim]).toEqual([540, 20])
    // not joined to the generated door: it grows back when the doors go
    expect(r.project.joints.some((j) => j.butt === added.id && j.over.startsWith('d_'))).toBe(false)
    const none = solve({ ...r.project, drawers: [] }).project
    expect(none.panels.find((x) => x.id === added.id)!.size.z).toBe(560)
  })
})

describe('Demos export', () => {
  it('their sample format: no header, semicolons, whole mm, long edges as front/back', async () => {
    const { demosCsv, DEMOS_COLUMNS, missingCodes } = await import('../io/files')
    const p0 = carcass({ materialId: 'm_dtd_oak', frontBandId: 'b_abs2', back: 'overlay' })
    const p = {
      ...p0,
      materials: p0.materials.map((m) => (m.id === 'm_dtd_oak' ? { ...m, code: 'DTD-OAK-18' } : m)),
      bands: p0.bands.map((b) => (b.id === 'b_abs2' ? { ...b, code: 'ABS-2-OAK' } : b)),
    }
    const csv = demosCsv(buildCutList(p))
    const lines = csv.split('\r\n')
    expect(csv.startsWith('\uFEFF')).toBe(false)
    expect(lines.every((l) => l.split(';').length === DEMOS_COLUMNS.length)).toBe(true)
    // sides: grain along the height → 720 long, finished 557 (not the 555 cut size), front edge banded
    expect(lines).toContain('DTD-OAK-18;Bok levý, Bok pravý;720;557;2;ano;ABS-2-OAK;;;;ne;')
    // HDF back has no code yet: named in the note
    expect(lines.find((l) => l.includes('Záda'))).toBe(';Záda;714;594;1;ne;;;;;ne;materiál: HDF 3 mm')
    expect(missingCodes(buildCutList(p))).toEqual(['HDF 3 mm'])
  })

  it('keeps half millimetres and semicolons out of names', async () => {
    const { demosCsv } = await import('../io/files')
    const p = carcass({ materialId: 'm_dtd_oak', width: 600.5 })
    p.panels[0].name = 'Bok; levý'
    const csv = demosCsv(buildCutList(p))
    // bottom between the sides: 600,5 − 2 × 18
    expect(csv).toContain('Dno, Strop;564,5;')
    expect(csv).toContain('Bok, levý')
  })
})

describe('supplier catalog', () => {
  it('searches code or name without diacritics, boards and bands apart', async () => {
    const { searchCatalog } = await import('./catalog')
    const items = [
      { code: '108646', name: 'DTDL H3734 ST9 Ořech Dijon přírodní 2800/2070/12', kind: 'board', unit: 'ks', price: 1641.55, t: 12 },
      { code: '108999', name: 'DTDL H3734 ST9 Ořech Dijon přírodní 2800/2070/18', kind: 'board', unit: 'ks', price: 1900, t: 18 },
      { code: '133602', name: 'ABSB H3734 ST9 Ořech Dijon přírodní 23/0,8', kind: 'band', unit: 'm', price: 14.13, t: 0.8 },
      { code: '00694', name: 'MDFL 1STR 101 SM Front White 2800/2070/25', kind: 'board', unit: 'ks', price: 3012.08, t: 25 },
    ] as const
    const codes = (q: string, kind: 'board' | 'band') => searchCatalog([...items], q, kind).map((x) => x.code)
    expect(codes('orech dijon 18', 'board')).toEqual(['108999'])
    expect(codes('h3734', 'band')).toEqual(['133602'])
    expect(codes('00694', 'board')).toEqual(['00694'])
    // exact code beats a name match
    expect(codes('108646', 'board')[0]).toBe('108646')
    expect(codes('  ', 'board')).toEqual([])
  })
})

describe('inserted panel grain', () => {
  it('shelf grain runs across, partition grain up, even when shallower than deep', async () => {
    const { insertBetween } = await import('./insert')
    // 500 wide, 497 deep: the shelf is 464 × ~477, the longer side would be the depth
    const p = carcass({ width: 500, height: 764, depth: 497, materialId: 'm_dtd_oak' })
    const [l, r] = [byName(p, 'bok levý'), byName(p, 'bok pravý')]
    const opts = { name: 'Police', materialId: 'm_dtd_oak', count: 1, placement: 'even', setbackStart: 0, setbackEnd: 20 } as const
    const shelf = insertBetween(p, l.id, r.id, { ...opts, thicknessAxis: 'y' })
    if (typeof shelf === 'string') throw new Error(shelf)
    expect(shelf.project.panels.find((x) => x.id === shelf.newIds[0])!.grainAxis).toBe('x')
    const [b, t] = [byName(p, 'dno'), byName(p, 'strop')]
    const part = insertBetween(p, b.id, t.id, { ...opts, name: 'Příčka', thicknessAxis: 'x' })
    if (typeof part === 'string') throw new Error(part)
    expect(part.project.panels.find((x) => x.id === part.newIds[0])!.grainAxis).toBe('y')
  })
})

describe('tape measure', () => {
  it('snaps onto panel faces, edges and room walls within the threshold', async () => {
    const { snapPlanes, snapToPlanes } = await import('./measure')
    const p = carcass({ width: 600, height: 720, depth: 560 })
    const planes = snapPlanes(p.panels, { ...DEFAULT_ROOM, enabled: true, width: 3000, depth: 2000 })
    // near the inner face of the left side (x 18) and the top of the bottom (y 18): onto both
    expect(snapToPlanes({ x: 21, y: 15, z: 300 }, planes, 5)).toEqual({ x: 18, y: 18, z: 300 })
    // room wall
    expect(snapToPlanes({ x: 2996, y: 400, z: 300 }, planes, 5).x).toBe(3000)
  })

  it('measures along one axis, preferring the normal of the face pointed at', async () => {
    const { tapeAxis, tapeEnd } = await import('./measure')
    const from = { x: 18, y: 300, z: 280 }
    // seen from the front: depth does not show on screen
    const front = (v: { x: number; y: number }): [number, number] => [v.x, -v.y]
    // inner width: pointing at the right side (normal x) a bit higher up
    expect(tapeAxis(from, { x: 582, y: 500, z: 300 }, 'x', null, front)).toBe('x')
    // up to a shelf's front edge (normal z) far in front of the start on the back: height
    expect(tapeAxis({ x: 300, y: 702, z: 3 }, { x: 320, y: 400, z: 560 }, 'z', null, front)).toBe('y')
    // the shelf underside (normal y) beats a slightly longer move sideways
    expect(tapeAxis({ x: 100, y: 18, z: 300 }, { x: 400, y: 200, z: 300 }, 'y', null, front)).toBe('y')
    expect(tapeAxis(from, { x: 582, y: 600, z: 300 }, 'x', 'y')).toBe('y')
    expect(tapeEnd(from, { x: 582, y: 600, z: 300 }, 'x')).toEqual({ x: 582, y: 300, z: 280 })
  })

  it('hits the far inner wall of the room, not the near one seen from outside', async () => {
    const { roomHit } = await import('./measure')
    const room = { ...DEFAULT_ROOM, enabled: true, width: 3000, depth: 2000, height: 2600 }
    room.walls = { left: true, right: true, back: true, front: true }
    // camera in front of the room looking straight at the back wall
    const hit = roomHit({ x: 1500, y: 1000, z: 5000 }, { x: 0, y: 0, z: -1 }, room)
    expect(hit).toEqual({ point: { x: 1500, y: 1000, z: 0 }, normal: 'z' })
    expect(roomHit({ x: 1500, y: 1000, z: 5000 }, { x: 0, y: 0, z: -1 }, { ...room, enabled: false })).toBeNull()
  })
})

describe('decor look from the price list name', () => {
  it('kind from species, material or Egger code letter; colour from the words', async () => {
    const { decorLook } = await import('./decor')
    const lum = (c: string) => [1, 3, 5].reduce((s, i) => s + parseInt(c.slice(i, i + 2), 16), 0)
    const walnut = decorLook('DTDL H3734 ST9 Ořech Dijon přírodní 2800/2070/12')!
    expect(walnut.look).toBe('wood')
    expect(decorLook('DTDL H1277 ST9 Akácie Lakeland světlá 2800/2070/12')!.look).toBe('wood')
    expect(decorLook('MDFL K012 SU Pearl Artisan Beech 2800/2070/8')!.look).toBe('wood')
    expect(decorLook('DTDL U156 ST9 Pískově béžová 2800/2070/12')!.look).toBe('plain')
    const white = decorLook('DTDL W980 SM Platinově bílá 2800/2070/22')!
    expect(white.look).toBe('plain')
    expect(lum(white.color)).toBeGreaterThan(3 * 225)
    const concrete = decorLook('HPDB F187 ST9 Beton Chicago tm.šedý š.45')!
    expect(concrete.look).toBe('stone')
    // "tm." darkens: dark grey concrete is darker than plain concrete grey
    expect(lum(concrete.color)).toBeLessThan(lum('#9b9893'))
    // a grey oak is greyer than a natural one, a light one lighter
    const oak = decorLook('DTDL H1145 ST10 Dub Bardolino přírodní')!.color
    expect(lum(decorLook('DTDL H1176 ST37 Dub Halifax bílý')!.color)).toBeGreaterThan(lum(oak))
    expect(lum(decorLook('DTDL H3133 ST12 Dub Davos tmavý')!.color)).toBeLessThan(lum(oak))
    expect(decorLook('DTDL 5529 SN Oregon 2800/2070/38')).toBeNull()
  })
})

describe('English', () => {
  afterEach(() => setLang('cs'))

  it('names new parts, defaults and messages in the current language', () => {
    setLang('en')
    const p = carcass({ name: 'Kitchen', shelves: 1 })
    expect(p.panels.map((x) => x.name)).toEqual(
      expect.arrayContaining(['Kitchen – left side', 'Kitchen – bottom', 'Kitchen – shelf']),
    )
    expect(emptyProject().materials[0].name).toBe('Chipboard white 18 mm')
    expect(drawerPartName('Kitchen – door 2', 'Kitchen – door')).toBe('Leaf 2')
    expect(copyInside(p, [])).toBe('Select the shelves or dividers you want to copy.')
  })

  it('cut list CSV for English Excel, Demos order stays in its Czech format', async () => {
    const { cutListCsv, demosCsv } = await import('../io/files')
    setLang('en')
    const list = buildCutList(carcass({ width: 600.5 }))
    const csv = cutListCsv(list)
    expect(csv.split('\r\n')[0]).toBe(
      '\uFEFFNo.,Name,Material,Cut length,Cut width,Thickness,Edge L1,Edge L2,Edge W1,Edge W2,Grain,Finished length,Finished width,Qty',
    )
    expect(csv).toContain('"Bottom, Top",Chipboard white 18 mm,564.5,')
    expect(demosCsv(list)).toContain(';Bottom, Top;564,5;')
  })
})

describe('drawer side section', () => {
  const setup = (prefs: Partial<Drawer> = {}) => {
    const p0 = carcass({ back: 'overlay', shelves: 0 })
    const d = defaultDrawer(p0, findCompartment(p0, vec(300, 300, 300))!, { name: 'Šuplík', count: 3, ...prefs })
    const build = buildDrawer(p0, d)!
    return { build, section: drawerSection(p0, d, build)! }
  }
  const dim = (s: ReturnType<typeof setup>['section'], key: string) => {
    const x = s.dims.find((m) => m.key === key)
    return x && Math.round((x.to - x.from) * 10) / 10
  }

  it('dimensions of the lowest drawer as the fields set them (Hettich IW 23)', () => {
    const { build, section } = setup()
    expect(dim(section, 'boxGap')).toBe(27.5)
    expect(dim(section, 'bottomRaise')).toBe(13)
    expect(dim(section, 'runnerLength')).toBe(build.length)
    // the section is the bottom drawer: its gap is measured from the carcass bottom
    expect(section.dims.find((m) => m.key === 'boxGap')!.from).toBe(18)
    const front = section.parts.find((p) => p.role === 'front')!
    expect(dim(section, 'frontHeight')).toBe(Math.round((front.y1 - front.y0) * 10) / 10)
  })

  it('shows which walls reach below the bottom', () => {
    const wall = (overhang: Drawer['overhang']) => {
      const { section } = setup({ overhang })
      const bottom = section.parts.find((p) => p.role === 'bottom')!
      return section.parts.find((p) => p.role === 'wallF')!.y0 - bottom.y1
    }
    expect(wall('sides')).toBe(0) // stands on the bottom
    expect(wall('sidesFront')).toBeLessThan(0) // runs down past it
  })

  it('a bottom nailed underneath has no projection below it', () => {
    const { section } = setup({ bottom: 'under', boxGap: undefined })
    expect(dim(section, 'bottomRaise')).toBeUndefined()
  })

  it('readable scale: in order, fills the size, every step at least the minimum', () => {
    const values = [0, 13, 27.5, 450, 500]
    const s = readableScale(values, 300, 16)
    const px = values.map(s)
    expect(px[0]).toBe(0)
    expect(px.at(-1)).toBeCloseTo(300)
    for (let i = 1; i < px.length; i++) expect(px[i] - px[i - 1]).toBeGreaterThanOrEqual(16)
    // a slit of a few mm stays narrow, but visible
    const slit = readableScale([0, 1.5, 100], 100, 16)
    expect(slit(1.5)).toBeGreaterThanOrEqual(4)
    expect(slit(1.5)).toBeLessThan(16)
    expect(s(250)).toBeGreaterThan(s(27.5))
    expect(s(250)).toBeLessThan(s(450))
  })
})

describe('cabinet library', () => {
  const komoda = () => {
    const p0 = carcass({ name: 'Komoda', back: 'overlay', shelves: 0, frontBandId: 'b_abs2' })
    const d = defaultDrawer(p0, findCompartment(p0, vec(300, 300, 300))!, { name: 'Komoda – šuplík', count: 2 })
    return solve({ ...p0, drawers: [d] }).project
  }

  it('saves a cabinet with its drawers, materials and bands, moved to 0', () => {
    const p = komoda()
    const t = extractCabinet(p, p.panels[0].id)
    if (typeof t === 'string') throw new Error(t)
    expect(isCabinetTemplate(JSON.parse(JSON.stringify(t)))).toBe(true)
    expect(t.name).toBe('Komoda')
    expect(t.size).toEqual({ x: 600, y: 720, z: 560 })
    // drawer parts are rebuilt on insert, not stored
    expect(t.panels.some((x) => x.drawerId)).toBe(false)
    expect(t.drawers).toHaveLength(1)
    expect(t.materials.map((m) => m.id).sort()).toEqual(['m_dtd_white', 'm_hdf'])
    expect(t.bands.map((b) => b.id)).toEqual(['b_abs2'])
    expect(Math.min(...t.panels.map((x) => x.pos.x))).toBe(0)
  })

  it('inserts it next to the others under a free name, materials reused', () => {
    const p = komoda()
    const t = extractCabinet(p, p.panels[0].id)
    if (typeof t === 'string') throw new Error(t)
    const { project, newIds } = insertCabinet(p, t)
    const g = groupParts(project).cabinets
    expect(g.map((c) => c.label)).toEqual(['Komoda', 'Komoda 2'])
    expect(project.materials).toHaveLength(p.materials.length)
    // its drawers came along and were built
    expect(project.drawers).toHaveLength(2)
    expect(project.panels.length).toBe(2 * p.panels.length)
    // to the right of the first one
    const placed = project.panels.filter((x) => newIds.includes(x.id))
    expect(Math.min(...placed.map((x) => x.pos.x))).toBe(600 + 200)
  })

  it('under another name, and into a project with other materials', () => {
    const p = komoda()
    const t = extractCabinet(p, p.panels[0].id, 'Botník')
    if (typeof t === 'string') throw new Error(t)
    expect(t.name).toBe('Botník')
    const other = { ...emptyProject(), materials: [{ id: 'm_dtd_white', name: 'Jiná', thickness: 25, grain: false, color: '#fff' }] }
    const { project } = insertCabinet(other, t)
    // same id, different board: the cabinet keeps its own material under a new id
    expect(project.materials).toHaveLength(3)
    const white = project.materials.find((m) => m.name === 'DTD bílá 18 mm')!
    expect(white.id).not.toBe('m_dtd_white')
    expect(project.panels.find((x) => x.name === 'Botník – bok levý')!.materialId).toBe(white.id)
  })
})

describe('resizing a cabinet', () => {
  const ok2 = (r: Project | string) => {
    if (typeof r === 'string') throw new Error(r)
    return r
  }
  const base = () => carcass({ back: 'overlay', shelves: 1, shelfSetback: 20 })

  it('width: the right side moves, bottom, top, shelf and back get longer', () => {
    const p0 = base()
    const p = ok2(resizeCabinet(p0, p0.panels[0].id, 'x', 800))
    expect(cabinetSize(p, p.panels[0].id)!.x).toBe(800)
    expect(byName(p, 'bok levý').pos.x).toBe(0)
    expect(byName(p, 'bok pravý').pos.x).toBe(800 - 18)
    for (const n of ['dno', 'strop', 'police']) expect(byName(p, n).size.x).toBe(800 - 36)
    expect(byName(p, 'záda').size.x).toBe(800 - 6)
  })

  it('height: the top moves up, the sides get taller, the bottom stays', () => {
    const p0 = base()
    const p = ok2(resizeCabinet(p0, p0.panels[0].id, 'y', 900))
    expect(cabinetSize(p, p.panels[0].id)!.y).toBe(900)
    expect(byName(p, 'bok levý').size.y).toBe(900)
    expect(byName(p, 'strop').pos.y).toBe(900 - 18)
    expect(byName(p, 'dno').pos.y).toBe(0)
  })

  it('depth: grows to the front, the shelf keeps its setback, the back stays', () => {
    const p0 = base()
    const shelf0 = byName(p0, 'police')
    const p = ok2(resizeCabinet(p0, p0.panels[0].id, 'z', 600))
    expect(cabinetSize(p, p.panels[0].id)!.z).toBe(600)
    expect(byName(p, 'police').size.z).toBe(shelf0.size.z + 40)
    expect(byName(p, 'záda').pos.z).toBe(byName(p0, 'záda').pos.z)
  })

  it('drawers follow the new carcass', () => {
    const p0 = carcass({ back: 'overlay', shelves: 0 })
    const d = defaultDrawer(p0, findCompartment(p0, vec(300, 300, 300))!, { name: 'Šuplík', count: 2 })
    const p1 = solve({ ...p0, drawers: [d] }).project
    const p = ok2(resizeCabinet(p1, p1.panels[0].id, 'x', 900))
    const front = p.panels.find((x) => x.drawerId && x.id.endsWith('_front'))!
    expect(front.size.x).toBeGreaterThan(800)
  })

  it('too small is refused', () => {
    const p0 = base()
    expect(resizeCabinet(p0, p0.panels[0].id, 'x', 20)).toBe('Tak malá skříňka nejde – některá deska by neměla žádný rozměr.')
  })
})

describe('whole cabinet selection', () => {
  it('is the carcass without drawer parts, and only when all of it is selected', () => {
    const p0 = carcass({ back: 'overlay', shelves: 1 })
    const d = defaultDrawer(p0, findCompartment(p0, vec(300, 100, 300))!, { name: 'Šuplík', count: 2 })
    const p = solve({ ...p0, drawers: [d] }).project
    const carcassIds = carcassOf(p, p.panels[0].id).map((x) => x.id)
    expect(carcassIds).toHaveLength(6)
    expect(wholeCabinet(p, carcassIds)).toHaveLength(6)
    expect(wholeCabinet(p, carcassIds.slice(1))).toBeNull()
    expect(wholeCabinet(p, [carcassIds[0]])).toBeNull()
  })
})

describe('open drawers and doors where they show', () => {
  it('a drawer pulls out by its length, a door swings to the front around its hinge', () => {
    const p0 = carcass({ back: 'overlay', shelves: 0 })
    const refs = findCompartment(p0, vec(300, 300, 300))!
    const drawers = solve({ ...p0, drawers: [defaultDrawer(p0, refs, { name: 'Šuplík', count: 1 })] }).project
    const front = drawers.panels.find((x) => x.id.endsWith('_front'))!
    const side = drawers.panels.find((x) => x.id.endsWith('_sideL'))!
    const out = shownPanels(drawers, new Set([unitOf(front.id)!])).find((x) => x.id === front.id)!
    expect(out.pos.z).toBe(front.pos.z + side.size.z)
    expect(shownPanels(drawers, new Set()).find((x) => x.id === front.id)).toBe(front)

    const doors = solve({ ...p0, drawers: [defaultDrawer(p0, refs, { name: 'Dvířka', count: 1, hinge: 'left' }, 'doors')] }).project
    const leaf = doors.panels.find((x) => x.drawerId)!
    const open = shownPanels(doors, new Set([unitOf(leaf.id)!])).find((x) => x.id === leaf.id)!
    // hinged on the left back edge: now as thick across as it was deep, as deep as it was wide
    expect(open.pos.x + open.size.x).toBeCloseTo(leaf.pos.x)
    expect(open.size.x).toBeCloseTo(leaf.size.z)
    expect(open.pos.z).toBeCloseTo(leaf.pos.z)
    expect(open.size.z).toBeCloseTo(leaf.size.x)
  })
})
