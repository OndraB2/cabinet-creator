import type { Drawer, Panel, Project, Vec3 } from './types'
import { EPS, bbox, fmt, newId, pcenter, pmax, pmin, vec } from './geometry'
import { makePanel } from './defaults'
import { cabinetOf, partName, uniqueName } from './names'

export const RUNNER_LENGTHS: Record<Drawer['runner'], number[]> = {
  ball: [250, 300, 350, 400, 450, 500, 550, 600, 650, 700],
  under: [270, 300, 350, 400, 450, 500, 550, 600],
}

export const RUNNER_DEFAULTS: Record<Drawer['runner'], { sideClearance: number; heightReduction: number }> = {
  ball: { sideClearance: 13, heightReduction: 40 },
  under: { sideClearance: 5, heightReduction: 40 },
}

/** Height of a grooved bottom above the lower edge of the box (for the model only). */
const GROOVE_HEIGHT = 10

export interface Opening {
  left: Panel
  right: Panel
  below: Panel
  above: Panel
  /** Clear opening between the four panels. */
  x0: number
  x1: number
  y0: number
  y1: number
  /** Front face of the carcass and the deepest point a drawer may reach. */
  front: number
  back: number
}

const usable = (p: Panel) => !p.drawerId

/** The compartment around a point inside a cabinet, or null when the point is not enclosed. */
export function findCompartment(project: Project, point: Vec3) {
  const spans = (p: Panel, a: 'x' | 'y' | 'z') => pmin(p, a) - EPS <= point[a] && point[a] <= pmax(p, a) + EPS
  const walls = project.panels.filter((p) => usable(p) && p.thicknessAxis === 'x' && spans(p, 'y') && spans(p, 'z'))
  const floors = project.panels.filter((p) => usable(p) && p.thicknessAxis === 'y' && spans(p, 'x') && spans(p, 'z'))
  const left = walls.filter((p) => pmax(p, 'x') <= point.x + EPS).sort((p, q) => pmax(q, 'x') - pmax(p, 'x'))[0]
  const right = walls.filter((p) => pmin(p, 'x') >= point.x - EPS).sort((p, q) => pmin(p, 'x') - pmin(q, 'x'))[0]
  const below = floors.filter((p) => pmax(p, 'y') <= point.y + EPS).sort((p, q) => pmax(q, 'y') - pmax(p, 'y'))[0]
  const above = floors.filter((p) => pmin(p, 'y') >= point.y - EPS).sort((p, q) => pmin(p, 'y') - pmin(q, 'y'))[0]
  if (!left || !right || !below || !above) return null
  return { left: left.id, right: right.id, below: below.id, above: above.id }
}

export function opening(project: Project, d: Pick<Drawer, 'left' | 'right' | 'below' | 'above'>): Opening | null {
  const get = (id: string) => project.panels.find((p) => p.id === id)
  const left = get(d.left)
  const right = get(d.right)
  const below = get(d.below)
  const above = get(d.above)
  if (!left || !right || !below || !above) return null
  const x0 = pmax(left, 'x')
  const x1 = pmin(right, 'x')
  const y0 = pmax(below, 'y')
  const y1 = pmin(above, 'y')
  const front = Math.max(pmax(left, 'z'), pmax(right, 'z'))
  // An inset back (or anything else across the depth) inside the opening limits the drawer.
  let back = Math.max(pmin(left, 'z'), pmin(right, 'z'))
  for (const p of project.panels) {
    if (!usable(p) || p.thicknessAxis !== 'z' || pmax(p, 'z') >= front) continue
    const inside = pmin(p, 'x') < x1 - EPS && pmax(p, 'x') > x0 + EPS && pmin(p, 'y') < y1 - EPS && pmax(p, 'y') > y0 + EPS
    if (inside) back = Math.max(back, pmax(p, 'z'))
  }
  return { left, right, below, above, x0, x1, y0, y1, front, back }
}

export interface DrawerBuild {
  panels: Panel[]
  warnings: string[]
  /** Box length actually used (auto picks the longest standard runner that fits). */
  length: number
}

export function defaultDrawer(
  project: Project,
  refs: Pick<Drawer, 'left' | 'right' | 'below' | 'above'>,
  prefs: Partial<Drawer> = {},
): Drawer {
  const left = project.panels.find((p) => p.id === refs.left)!
  const has = (id?: string) => !!id && project.materials.some((m) => m.id === id)
  const hasBand = (id?: string) => !!id && project.bands.some((b) => b.id === id)
  const thin = project.materials.find((m) => m.id === 'm_hdf') ?? project.materials.find((m) => m.thickness <= 6)
  const name = uniqueName(
    project.drawers.map((d) => d.name),
    partName(project, refs.left, 'šuplík'),
    (i) => `${partName(project, refs.left, 'šuplík')} ${String.fromCharCode(64 + i)}`,
  )

  const d: Drawer = {
    id: newId('d'),
    name,
    ...refs,
    count: 3,
    frontHeights: [],
    runner: 'ball',
    ...RUNNER_DEFAULTS.ball,
    runnerLength: null,
    front: 'overlay',
    gap: 3,
    frontMaterialId: left.materialId,
    frontBandId: left.edges['z+'],
    boxMaterialId: left.materialId,
    boxBandId: undefined,
    bottom: 'under',
    bottomMaterialId: thin?.id ?? left.materialId,
    grooveInset: 7,
    ...prefs,
  }
  // Remembered choices may point to materials or bands that are gone.
  if (!has(d.frontMaterialId)) d.frontMaterialId = left.materialId
  if (!has(d.boxMaterialId)) d.boxMaterialId = left.materialId
  if (!has(d.bottomMaterialId)) d.bottomMaterialId = thin?.id ?? left.materialId
  if (!hasBand(d.frontBandId)) d.frontBandId = undefined
  if (!hasBand(d.boxBandId)) d.boxBandId = undefined
  return d
}

/** Split [lo, hi] into `count` cells from the top; the first cells get the given heights. */
function cells(lo: number, hi: number, count: number, explicit: number[]): [number, number][] {
  const given = explicit.slice(0, count)
  const rest = count - given.length
  const restSize = rest > 0 ? (hi - lo - given.reduce((a, b) => a + b, 0)) / rest : 0
  const out: [number, number][] = []
  let top = hi
  for (let i = 0; i < count; i++) {
    const size = i < given.length ? given[i] : restSize
    out.push([top - size, top])
    top -= size
  }
  return out
}

/** Generate all parts of a drawer stack from its compartment. */
export function buildDrawer(project: Project, d: Drawer): DrawerBuild | null {
  const o = opening(project, d)
  if (!o) return null
  const warnings: string[] = []
  const mat = (id: string) => project.materials.find((m) => m.id === id) ?? project.materials[0]
  const ft = mat(d.frontMaterialId).thickness
  const st = mat(d.boxMaterialId).thickness
  const bt = mat(d.bottomMaterialId).thickness
  const g = d.gap
  const n = Math.max(1, Math.floor(d.count))

  // Fronts: an overlay front reaches over outer carcass panels and to the middle of shared
  // ones; every front stops half a gap short of each boundary. Inset fronts sit in the opening.
  let fx0: number, fx1: number, fy0: number, fy1: number
  if (d.front === 'overlay') {
    const cab = bbox(cabinetOf(project, d.left)) ?? { min: vec(0, 0, 0), max: vec(0, 0, 0) }
    const outerMin = (p: Panel, a: 'x' | 'y') => (pmin(p, a) <= cab.min[a] + EPS ? pmin(p, a) : pcenter(p, a))
    const outerMax = (p: Panel, a: 'x' | 'y') => (pmax(p, a) >= cab.max[a] - EPS ? pmax(p, a) : pcenter(p, a))
    fx0 = outerMin(o.left, 'x') + g / 2
    fx1 = outerMax(o.right, 'x') - g / 2
    fy0 = outerMin(o.below, 'y')
    fy1 = outerMax(o.above, 'y')
  } else {
    fx0 = o.x0 + g
    fx1 = o.x1 - g
    fy0 = o.y0 + g / 2
    fy1 = o.y1 - g / 2
  }
  // Explicit heights are finished front heights; a cell is a front plus one gap.
  const frontCells = cells(fy0, fy1, n, d.frontHeights.map((h) => h + g))

  const boxFront = d.front === 'overlay' ? o.front : o.front - ft
  const available = boxFront - o.back
  const standard = RUNNER_LENGTHS[d.runner].filter((l) => l <= available + EPS)
  const length = d.runnerLength ?? standard[standard.length - 1] ?? Math.floor(available)
  if (length > available + EPS) warnings.push(`${d.name}: délka ${fmt(length)} mm se do hloubky ${fmt(available)} mm nevejde.`)

  const bw = o.x1 - o.x0 - 2 * d.sideClearance
  if (bw <= 2 * st + 20) warnings.push(`${d.name}: přihrádka je na šuplík příliš úzká.`)
  const bx0 = o.x0 + d.sideClearance
  const bz0 = boxFront - length

  const panels: Panel[] = []
  const part = (
    i: number,
    role: string,
    label: string,
    materialId: string,
    thicknessAxis: Panel['thicknessAxis'],
    pos: Vec3,
    size: Vec3,
    grainAxis?: Panel['grainAxis'],
  ) => {
    const p = makePanel(`${d.name}${n > 1 ? ` ${i + 1}` : ''} – ${label}`, materialId, thicknessAxis, pos, size, grainAxis)
    p.id = `${d.id}_${i}_${role}`
    p.drawerId = d.id
    panels.push(p)
    return p
  }

  frontCells.forEach(([c0, c1], i) => {
    const fh = c1 - c0 - g
    if (fh <= 20) {
      warnings.push(`${d.name}: čela se do přihrádky nevejdou.`)
      return
    }
    const front = part(i, 'front', 'čelo', d.frontMaterialId, 'z', vec(fx0, c0 + g / 2, boxFront), vec(fx1 - fx0, fh, ft), 'x')
    if (d.front === 'inset') front.pos.z = o.front - ft
    if (d.frontBandId) for (const f of ['x-', 'x+', 'y-', 'y+'] as const) front.edges[f] = d.frontBandId

    // The box sits in the part of the opening behind its front.
    const s0 = Math.max(c0, o.y0)
    const s1 = Math.min(c1, o.y1)
    let bh = fh - d.heightReduction
    if (bh > s1 - s0 - 5) {
      bh = s1 - s0 - 5
      warnings.push(`${d.name} ${i + 1}: korpus šuplíku zmenšen na ${fmt(bh)} mm, jinak by se nevešel.`)
    }
    if (bh < 40) {
      warnings.push(`${d.name} ${i + 1}: na korpus šuplíku nezbývá výška.`)
      return
    }
    const by0 = s0 + (s1 - s0 - bh) / 2
    const under = d.bottom === 'under'
    const wy0 = under ? by0 + bt : by0
    const wh = under ? bh - bt : bh

    const sides = [
      part(i, 'sideL', 'bočnice', d.boxMaterialId, 'x', vec(bx0, wy0, bz0), vec(st, wh, length), 'z'),
      part(i, 'sideR', 'bočnice', d.boxMaterialId, 'x', vec(bx0 + bw - st, wy0, bz0), vec(st, wh, length), 'z'),
    ]
    const walls = [
      part(i, 'wallF', 'přední stěna', d.boxMaterialId, 'z', vec(bx0 + st, wy0, bz0 + length - st), vec(bw - 2 * st, wh, st), 'x'),
      part(i, 'wallB', 'zadní stěna', d.boxMaterialId, 'z', vec(bx0 + st, wy0, bz0), vec(bw - 2 * st, wh, st), 'x'),
    ]
    // Only the top edges: the front edges of the sides are covered by the front.
    if (d.boxBandId) for (const p of [...sides, ...walls]) p.edges['y+'] = d.boxBandId

    if (d.bottom === 'under') {
      part(i, 'bottom', 'dno', d.bottomMaterialId, 'y', vec(bx0, by0, bz0), vec(bw, bt, length))
    } else if (d.bottom === 'inside') {
      part(i, 'bottom', 'dno', d.bottomMaterialId, 'y', vec(bx0 + st, by0, bz0 + st), vec(bw - 2 * st, bt, length - 2 * st))
    } else {
      const ins = d.grooveInset
      part(
        i,
        'bottom',
        'dno',
        d.bottomMaterialId,
        'y',
        vec(bx0 + st - ins, by0 + GROOVE_HEIGHT, bz0 + st - ins),
        vec(bw - 2 * st + 2 * ins, bt, length - 2 * st + 2 * ins),
      )
    }
  })

  return { panels, warnings, length }
}

/** Rebuild the parts of every drawer stack; stacks whose compartment is gone are dropped. */
export function rebuildDrawers(project: Project, warnings: string[]) {
  const drawers = project.drawers ?? []
  const built: Panel[] = []
  project.drawers = drawers.filter((d) => {
    const r = buildDrawer({ ...project, panels: project.panels.filter((p) => !p.drawerId) }, d)
    if (!r) return false
    built.push(...r.panels)
    warnings.push(...r.warnings)
    return true
  })
  project.panels = [...project.panels.filter((p) => !p.drawerId), ...built]
}
