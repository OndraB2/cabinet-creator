import type { Drawer, Panel, Project, Vec3 } from './types'
import { EPS, bbox, fmt, newId, pcenter, pmax, pmin, vec } from './geometry'
import { makePanel } from './defaults'
import { cabinetOf, partName, uniqueName } from './names'
import { DEFAULT_PRESET } from './runners'
import { tr } from '../i18n'

export const RUNNER_LENGTHS: Record<Drawer['runner'], number[]> = {
  ball: [250, 300, 350, 400, 450, 500, 550, 600, 650, 700],
  under: [270, 300, 350, 400, 450, 500, 550, 600],
}

/** Under-mount runners: inner face of the drawer side from the wall (e.g. Blum: inner width = opening − 42). */
export const DEFAULT_SIDE_INSET = 21

/** Space between the wall and the drawer side: set directly, or from the side's inner face for under-mount runners. */
export const sideClearanceOf = (d: Drawer, sideThickness: number) =>
  d.runner === 'under' && d.sideInset !== undefined ? d.sideInset - sideThickness : d.sideClearance

export const RUNNER_DEFAULTS: Record<Drawer['runner'], { sideClearance: number; heightReduction: number }> = {
  ball: { sideClearance: 13, heightReduction: 40 },
  under: { sideClearance: 5, heightReduction: 40 },
}

/** How far the box sides reach below a bottom in a groove / between the walls, unless set. */
const DEFAULT_RAISE: Record<Drawer['bottom'], number> = { under: 0, groove: 10, inside: 0 }

export const bottomRaiseOf = (d: Drawer) => (d.bottom === 'under' ? 0 : (d.bottomRaise ?? DEFAULT_RAISE[d.bottom]))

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

export type Refs = Pick<Drawer, 'left' | 'right' | 'below' | 'above'>

/**
 * The whole cabinet around a compartment: its outermost walls and its lowest and highest
 * floors at that spot, ignoring shelves and partitions in between (doors over the whole cabinet).
 */
export function cabinetSpan(project: Project, refs: Refs): Refs {
  const o = opening(project, refs)
  if (!o) return refs
  const c = { x: (o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2, z: (o.front + o.back) / 2 }
  const members = cabinetOf(project, refs.left).filter(usable)
  const spans = (p: Panel, a: 'x' | 'y' | 'z') => pmin(p, a) - EPS <= c[a] && c[a] <= pmax(p, a) + EPS
  const walls = members.filter((p) => p.thicknessAxis === 'x' && spans(p, 'y') && spans(p, 'z'))
  const floors = members.filter((p) => p.thicknessAxis === 'y' && spans(p, 'x') && spans(p, 'z'))
  const pick = (list: Panel[], better: (p: Panel, q: Panel) => boolean) =>
    list.reduce<Panel | undefined>((best, p) => (!best || better(p, best) ? p : best), undefined)?.id
  return {
    left: pick(walls.filter((p) => pmax(p, 'x') <= c.x), (p, q) => pmin(p, 'x') < pmin(q, 'x')) ?? refs.left,
    right: pick(walls.filter((p) => pmin(p, 'x') >= c.x), (p, q) => pmax(p, 'x') > pmax(q, 'x')) ?? refs.right,
    below: pick(floors.filter((p) => pmax(p, 'y') <= c.y), (p, q) => pmin(p, 'y') < pmin(q, 'y')) ?? refs.below,
    above: pick(floors.filter((p) => pmin(p, 'y') >= c.y), (p, q) => pmax(p, 'y') > pmax(q, 'y')) ?? refs.above,
  }
}

export const sameRefs = (a: Refs, b: Refs) =>
  a.left === b.left && a.right === b.right && a.below === b.below && a.above === b.above

export function defaultDrawer(
  project: Project,
  refs: Refs,
  prefs: Partial<Drawer> = {},
  kind: NonNullable<Drawer['kind']> = 'drawers',
): Drawer {
  const left = project.panels.find((p) => p.id === refs.left)!
  const has = (id?: string) => !!id && project.materials.some((m) => m.id === id)
  const hasBand = (id?: string) => !!id && project.bands.some((b) => b.id === id)
  const thin = project.materials.find((m) => m.id === 'm_hdf') ?? project.materials.find((m) => m.thickness <= 6)
  const base = partName(project, refs.left, kind === 'doors' ? tr().names.doors : tr().names.drawer)
  const name = uniqueName(
    project.drawers.map((d) => d.name),
    base,
    (i) => `${base} ${String.fromCharCode(64 + i)}`,
  )
  // Doors: two leaves when the opening is wider than a comfortable single door.
  const o = opening(project, refs)
  const leaves = o && o.x1 - o.x0 > 600 ? 2 : 1

  const d: Drawer = {
    id: newId('d'),
    name,
    ...refs,
    kind,
    count: kind === 'doors' ? leaves : 3,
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
    // drawers: inset fronts on the default runner system
    ...(kind === 'drawers' ? { front: 'inset' as const, ...DEFAULT_PRESET.values, runnerPreset: DEFAULT_PRESET.id } : {}),
    ...prefs,
  }
  if (kind === 'doors') d.count = prefs.count ?? leaves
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
  if (d.kind === 'doors') return buildDoors(d, o, { fx0, fx1, fy0, fy1 }, ft)

  // Explicit heights are finished front heights; a cell is a front plus one gap.
  const frontCells = cells(fy0, fy1, n, d.frontHeights.map((h) => h + g))

  const boxFront = d.front === 'overlay' ? o.front : o.front - ft
  const available = boxFront - o.back
  const standard = RUNNER_LENGTHS[d.runner].filter((l) => l <= available + EPS)
  const length = d.runnerLength ?? standard[standard.length - 1] ?? Math.floor(available)
  if (length > available + EPS) warnings.push(tr().drawerWarnings.tooLong(d.name, fmt(length), fmt(available)))

  const clearance = sideClearanceOf(d, st)
  if (clearance < -EPS)
    warnings.push(tr().drawerWarnings.sideTooThick(d.name, fmt(st), fmt(clearance + st)))
  const bw = o.x1 - o.x0 - 2 * clearance
  if (bw <= 2 * st + 20) warnings.push(tr().drawerWarnings.tooNarrow(d.name))
  const bx0 = o.x0 + clearance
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
      warnings.push(tr().drawerWarnings.frontsDontFit(d.name))
      return
    }
    const front = part(i, 'front', tr().names.front, d.frontMaterialId, 'z', vec(fx0, c0 + g / 2, boxFront), vec(fx1 - fx0, fh, ft), 'x')
    if (d.front === 'inset') front.pos.z = o.front - ft
    if (d.frontBandId) for (const f of ['x-', 'x+', 'y-', 'y+'] as const) front.edges[f] = d.frontBandId

    // The box sits in the part of the opening behind its front.
    const s0 = Math.max(c0, o.y0)
    const s1 = Math.min(c1, o.y1)
    // The space under the box is measured from the compartment floor for the lowest drawer
    // (its cell starts half a gap above it with inset fronts), else from the gap between fronts,
    // up to the underside of the drawer's bottom; sides reaching below it start that much lower.
    const floor = c0 < o.y0 + g + EPS ? o.y0 : s0
    const under = d.bottom === 'under'
    let start = s0
    if (d.boxGap !== undefined) {
      start = floor + d.boxGap - bottomRaiseOf(d)
      if (start < floor - EPS) {
        start = floor
        warnings.push(tr().drawerWarnings.sidesBelowCarcass(`${d.name} ${i + 1}`, fmt(bottomRaiseOf(d))))
      }
    }
    let bh = fh - d.heightReduction
    const room = d.boxGap === undefined ? s1 - s0 - 5 : s1 - start - 5
    if (bh > room) {
      bh = room
      warnings.push(tr().drawerWarnings.boxReduced(`${d.name} ${i + 1}`, fmt(bh)))
    }
    if (bh < 40) {
      warnings.push(tr().drawerWarnings.noBoxHeight(`${d.name} ${i + 1}`))
      return
    }
    const by0 = d.boxGap === undefined ? s0 + (s1 - s0 - bh) / 2 : start
    const wy0 = under ? by0 + bt : by0
    const wh = under ? bh - bt : bh

    let raise = bottomRaiseOf(d)
    if (raise + bt > bh) {
      raise = Math.max(0, bh - bt)
      warnings.push(tr().drawerWarnings.bottomAboveBox(`${d.name} ${i + 1}`, fmt(raise)))
    }
    // Under a raised bottom only the sides (and the front wall if chosen) reach down; the back
    // wall – and the front one otherwise – stands on the bottom, which runs under it.
    const raised = !under && raise > 0
    const frontDown = !raised || (d.overhang ?? 'sidesFront') === 'sidesFront'
    const backDown = !raised
    const onBottom = by0 + raise + bt
    const wallY = (down: boolean): [number, number] => (down ? [wy0, wh] : [onBottom, by0 + bh - onBottom])
    const [fy, fh2] = wallY(frontDown)
    const [ky, kh] = wallY(backDown)

    const sides = [
      part(i, 'sideL', tr().names.drawerSide, d.boxMaterialId, 'x', vec(bx0, wy0, bz0), vec(st, wh, length), 'z'),
      part(i, 'sideR', tr().names.drawerSide, d.boxMaterialId, 'x', vec(bx0 + bw - st, wy0, bz0), vec(st, wh, length), 'z'),
    ]
    const walls = [
      part(i, 'wallF', tr().names.drawerFront, d.boxMaterialId, 'z', vec(bx0 + st, fy, bz0 + length - st), vec(bw - 2 * st, fh2, st), 'x'),
      part(i, 'wallB', tr().names.drawerBack, d.boxMaterialId, 'z', vec(bx0 + st, ky, bz0), vec(bw - 2 * st, kh, st), 'x'),
    ]
    // Only the top edges: the front edges of the sides are covered by the front.
    if (d.boxBandId) for (const p of [...sides, ...walls]) p.edges['y+'] = d.boxBandId

    // Along the depth the bottom ends at a wall reaching down (or in its groove), else under the wall's outer face.
    const ins = d.bottom === 'groove' ? d.grooveInset : 0
    const z0 = backDown ? bz0 + st - ins : bz0
    const z1 = frontDown ? bz0 + length - st + ins : bz0 + length
    if (d.bottom === 'under') {
      part(i, 'bottom', tr().names.bottom, d.bottomMaterialId, 'y', vec(bx0, by0, bz0), vec(bw, bt, length))
    } else if (d.bottom === 'inside') {
      part(
        i,
        'bottom',
        tr().names.bottom,
        d.bottomMaterialId,
        'y',
        vec(bx0 + st, by0 + raise, z0),
        vec(bw - 2 * st, bt, z1 - z0),
      )
    } else {
      part(
        i,
        'bottom',
        tr().names.bottom,
        d.bottomMaterialId,
        'y',
        vec(bx0 + st - ins, by0 + raise, z0),
        vec(bw - 2 * st + 2 * ins, bt, z1 - z0),
      )
    }
  })

  return { panels, warnings, length }
}

/** Door leaves side by side over the front area, a gap between them. */
function buildDoors(
  d: Drawer,
  o: Opening,
  area: { fx0: number; fx1: number; fy0: number; fy1: number },
  ft: number,
): DrawerBuild {
  const g = d.gap
  const n = Math.max(1, Math.floor(d.count))
  const warnings: string[] = []
  const fh = area.fy1 - area.fy0 - g
  const fw = (area.fx1 - area.fx0 - (n - 1) * g) / n
  if (fh < 100 || fw < 100) {
    warnings.push(tr().drawerWarnings.doorsDontFit(d.name))
    return { panels: [], warnings, length: 0 }
  }
  const z = d.front === 'overlay' ? o.front : o.front - ft
  const panels = Array.from({ length: n }, (_, i) => {
    const p = makePanel(n > 1 ? `${d.name} ${i + 1}` : d.name, d.frontMaterialId, 'z', vec(area.fx0 + i * (fw + g), area.fy0 + g / 2, z), vec(fw, fh, ft), 'y')
    p.id = `${d.id}_${i}_door`
    p.drawerId = d.id
    if (d.frontBandId) for (const f of ['x-', 'x+', 'y-', 'y+'] as const) p.edges[f] = d.frontBandId
    return p
  })
  return { panels, warnings, length: 0 }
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

/**
 * The movable unit a generated part belongs to – one drawer (front and box) or one door
 * leaf – as "<drawer id>_<index>". Parts have ids "<drawer id>_<index>_<role>".
 */
export function unitOf(partId: string): string | null {
  const m = /^(.*_\d+)_[a-zA-Z]+$/.exec(partId)
  return m ? m[1] : null
}

/** Units of every drawer and door leaf in the project. */
export function allUnits(project: Project): string[] {
  return [...new Set(project.panels.filter((p) => p.drawerId).map((p) => unitOf(p.id)).filter((u): u is string => !!u))]
}

/** Hinge side of door leaf `index` of `count`. */
export function hingeOf(d: Drawer, index: number): 'left' | 'right' {
  const n = Math.max(1, Math.floor(d.count))
  if (n === 1) return d.hinge ?? 'left'
  return index < n / 2 ? 'left' : 'right'
}

/** How a part of an open drawer or door leaf shows: pulled out, or swung 90° around its hinge. */
export type OpenPose = { kind: 'slide'; out: number } | { kind: 'swing'; pivot: Vec3; angle: number }

/** The pose of a part whose drawer or door leaf is open (`opened` units, see unitOf); null when closed. */
export function openPose(project: Project, panel: Panel, opened: Set<string>): OpenPose | null {
  const unit = panel.drawerId ? unitOf(panel.id) : null
  const drawer = unit && opened.has(unit) ? project.drawers.find((d) => d.id === panel.drawerId) : undefined
  if (!unit || !drawer) return null
  if (drawer.kind === 'doors') {
    const hinge = hingeOf(drawer, Number(unit.slice(unit.lastIndexOf('_') + 1)))
    // Pivot on the back edge at the hinge side; the free edge swings to the front.
    return {
      kind: 'swing',
      pivot: vec(hinge === 'left' ? pmin(panel, 'x') : pmax(panel, 'x'), 0, pmin(panel, 'z')),
      angle: hinge === 'left' ? -Math.PI / 2 : Math.PI / 2,
    }
  }
  const side = project.panels.find((p) => p.id === `${unit}_sideL`)
  return { kind: 'slide', out: (side?.size.z ?? 400) * extensionShare(drawer) }
}

/**
 * The panels where they show: parts of open drawers pulled out, open door leaves swung round –
 * for picking points on what one sees. The project keeps them closed.
 */
export function shownPanels(project: Project, opened: Set<string>): Panel[] {
  if (!opened.size) return project.panels
  return project.panels.map((p) => {
    const pose = openPose(project, p, opened)
    if (!pose) return p
    if (pose.kind === 'slide') return { ...p, pos: { ...p.pos, z: p.pos.z + pose.out } }
    // a quarter turn about the vertical: the box stays square to the axes, x and z swap
    const [c, s] = [Math.round(Math.cos(pose.angle)), Math.round(Math.sin(pose.angle))]
    const turn = (x: number, z: number) => [
      pose.pivot.x + (x - pose.pivot.x) * c + (z - pose.pivot.z) * s,
      pose.pivot.z - (x - pose.pivot.x) * s + (z - pose.pivot.z) * c,
    ]
    const [[ax, az], [bx, bz]] = [turn(pmin(p, 'x'), pmin(p, 'z')), turn(pmax(p, 'x'), pmax(p, 'z'))]
    return {
      ...p,
      pos: { ...p.pos, x: Math.min(ax, bx), z: Math.min(az, bz) },
      size: { ...p.size, x: Math.abs(bx - ax), z: Math.abs(bz - az) },
    }
  })
}

/** Space left between inset doors and the shelves behind them. */
export const DOOR_CLEARANCE = 2

/**
 * Shelves and partitions behind inset doors are cut back at the front to make room for the
 * door (door thickness + clearance). Stored as `doorTrim` so the next solve can undo it.
 */
export function trimForInsetDoors(project: Project) {
  for (const d of project.drawers ?? []) {
    if (d.kind !== 'doors' || d.front !== 'inset') continue
    const o = opening({ ...project, panels: project.panels.filter(usable) }, d)
    if (!o) continue
    const ft = (project.materials.find((m) => m.id === d.frontMaterialId) ?? project.materials[0]).thickness
    const limit = o.front - ft - DOOR_CLEARANCE
    const walls = new Set([d.left, d.right, d.below, d.above])
    const heldAtFront = new Set(project.joints.filter((j) => j.axis === 'z' && j.buttEnd === 'max').map((j) => j.butt))
    for (const p of cabinetOf(project, d.left)) {
      if (p.drawerId || walls.has(p.id) || p.thicknessAxis === 'z' || heldAtFront.has(p.id)) continue
      const inside =
        pmin(p, 'x') < o.x1 - EPS && pmax(p, 'x') > o.x0 + EPS && pmin(p, 'y') < o.y1 - EPS && pmax(p, 'y') > o.y0 + EPS
      const cut = pmax(p, 'z') - limit
      if (!inside || cut <= EPS || pmin(p, 'z') >= limit) continue
      p.size.z -= cut
      p.doorTrim = (p.doorTrim ?? 0) + cut
    }
  }
}

/** How far a drawer comes out when opened, as a share of its length. */
export function extensionShare(d: Drawer): number {
  return d.fullExtension === false ? 0.75 : 1
}
