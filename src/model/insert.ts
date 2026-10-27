import type { Axis, Joint, Panel, Project } from './types'
import { EPS, cloneProject, newId, otherAxis, overlap, pcenter, pmax, pmin } from './geometry'
import { makePanel } from './defaults'
import { solve } from './joints'

export interface InsertOptions {
  name: string
  /** Names for the individual panels when inserting several; defaults to "name 1", "name 2", … */
  names?: string[]
  materialId: string
  /** Thickness axis of the new panel(s): 'y' = shelf, 'x' = partition, 'z' = back. */
  thicknessAxis: Axis
  count: number
  /** 'at': a single panel whose thickness-axis position is `at` (e.g. pasted at a fixed height). */
  placement: 'even' | 'start' | 'end' | 'at'
  at?: number
  /**
   * Grain direction of the new panels; defaults to across the cabinet for a shelf and up for a
   * partition (not the longer side: a shallow partition would get its grain front to back).
   */
  grainAxis?: Axis
  /** Shortening at the start/end of the remaining axis (e.g. back/front for a shelf). */
  setbackStart: number
  setbackEnd: number
  /** Edge band for the front edge (z+), if the new panel has one. */
  frontBandId?: string
  /**
   * Coordinate on the new panels' thickness axis: use the free space containing it (e.g. the
   * compartment the user pointed at) instead of the largest free space.
   */
  near?: number
}

export interface InsertResult {
  project: Project
  newIds: string[]
}

/** Sub-intervals of [lo, hi] not covered by any of `blocked`. */
function freeIntervals(lo: number, hi: number, blocked: [number, number][]): [number, number][] {
  const sorted = blocked
    .map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0])
  const free: [number, number][] = []
  let cursor = lo
  for (const [a, b] of sorted) {
    if (a - cursor > EPS) free.push([cursor, a])
    cursor = Math.max(cursor, b)
  }
  if (hi - cursor > EPS) free.push([cursor, hi])
  return free
}

/** Shelves: grain across the cabinet; partitions: up. Backs take their longer side. */
const DEFAULT_GRAIN: Record<Axis, Axis | undefined> = { y: 'x', x: 'y', z: undefined }

/**
 * Insert one or more panels into the gap between two parallel panels (shelves between sides,
 * partitions between bottom and top, …). The new panels are joined to both, so they follow
 * when the carcass changes. Panels already in the gap that are parallel to the new ones
 * (bottom, top, other shelves) limit where they can go; panels across the remaining axis
 * (e.g. an inset back) cut them short and get a joint too.
 */
export function insertBetween(input: Project, aId: string, bId: string, opts: InsertOptions): InsertResult | string {
  const a = input.panels.find((p) => p.id === aId)
  const b = input.panels.find((p) => p.id === bId)
  if (!a || !b) return 'Deska nenalezena.'
  const ax = a.thicknessAxis
  if (b.thicknessAxis !== ax) return 'Vyber dvě rovnoběžné desky (např. dva boky).'
  const T = opts.thicknessAxis
  if (T === ax) return 'Nová deska musí být kolmá na vybrané desky.'
  const R = otherAxis(ax, T)
  const material = input.materials.find((m) => m.id === opts.materialId)
  if (!material) return 'Materiál nenalezen.'

  const [lo, hi] = pcenter(a, ax) <= pcenter(b, ax) ? [a, b] : [b, a]
  const g0 = pmax(lo, ax)
  const g1 = pmin(hi, ax)
  if (g1 - g0 < EPS) return 'Mezi deskami není mezera.'

  const t0 = Math.max(pmin(a, T), pmin(b, T))
  const t1 = Math.min(pmax(a, T), pmax(b, T))
  let r0 = Math.max(pmin(a, R), pmin(b, R))
  let r1 = Math.min(pmax(a, R), pmax(b, R))
  if (t1 - t0 < EPS || r1 - r0 < EPS) return 'Desky se vzájemně nepřekrývají.'

  // Generated drawer and door parts are not obstacles: they follow the carcass, not the other way round.
  const inGap = (p: Panel) =>
    !p.drawerId &&
    p.id !== a.id &&
    p.id !== b.id &&
    overlap(pmin(p, ax), pmax(p, ax), g0, g1) > EPS &&
    overlap(pmin(p, R), pmax(p, R), r0, r1) > EPS &&
    overlap(pmin(p, T), pmax(p, T), t0, t1) > EPS

  const free = freeIntervals(
    t0,
    t1,
    input.panels.filter((p) => p.thicknessAxis === T && inGap(p)).map((p) => [pmin(p, T), pmax(p, T)]),
  )
  const near = opts.near
  const chosen =
    near === undefined
      ? free.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0]
      : free.find(([f0, f1]) => f0 - EPS <= near && near <= f1 + EPS)
  if (!chosen) return 'Tady není volné místo.'
  const [f0, f1] = chosen

  const thickness = material.thickness
  const n = Math.max(1, Math.floor(opts.count))
  if (n * thickness > f1 - f0 + EPS) return 'Do mezery se tolik desek nevejde.'

  // Panels across the remaining axis (e.g. an inset back) limit the depth.
  const extraJoints: Omit<Joint, 'id' | 'butt'>[] = []
  const across = input.panels.filter(
    (p) => p.thicknessAxis === R && inGap(p) && overlap(pmin(p, T), pmax(p, T), f0, f1) > EPS,
  )
  const mid = (r0 + r1) / 2
  const startStop = across.filter((p) => pcenter(p, R) < mid).sort((p, q) => pmax(q, R) - pmax(p, R))[0]
  const endStop = across.filter((p) => pcenter(p, R) >= mid).sort((p, q) => pmin(p, R) - pmin(q, R))[0]
  if (startStop) {
    r0 = pmax(startStop, R) + opts.setbackStart
    extraJoints.push({ over: startStop.id, axis: R, buttEnd: 'min', offset: opts.setbackStart })
  } else r0 += opts.setbackStart
  if (endStop) {
    r1 = pmin(endStop, R) - opts.setbackEnd
    extraJoints.push({ over: endStop.id, axis: R, buttEnd: 'max', offset: opts.setbackEnd })
  } else r1 -= opts.setbackEnd
  if (r1 - r0 < EPS) return 'Po odsazení nezbývá žádná šířka desky.'

  const positions: number[] = []
  if (opts.placement === 'at') {
    const at = opts.at ?? f0
    if (at < f0 - EPS || at + thickness > f1 + EPS) return 'Na tom místě už je jiná deska.'
    positions.push(at)
  } else if (opts.placement === 'even') {
    const gap = (f1 - f0 - n * thickness) / (n + 1)
    for (let i = 0; i < n; i++) positions.push(f0 + gap * (i + 1) + thickness * i)
  } else if (opts.placement === 'start') {
    for (let i = 0; i < n; i++) positions.push(f0 + thickness * i)
  } else {
    for (let i = 0; i < n; i++) positions.push(f1 - thickness * (n - i))
  }

  const project = cloneProject(input)
  const newIds: string[] = []
  positions.forEach((tpos, i) => {
    const pos = { x: 0, y: 0, z: 0 }
    const size = { x: 0, y: 0, z: 0 }
    pos[ax] = g0
    size[ax] = g1 - g0
    pos[T] = tpos
    size[T] = thickness
    pos[R] = r0
    size[R] = r1 - r0
    const name = opts.names?.[i] ?? (n > 1 ? `${opts.name} ${i + 1}` : opts.name)
    const panel = makePanel(name, material.id, T, pos, size, opts.grainAxis ?? DEFAULT_GRAIN[T])
    if (opts.frontBandId && T !== 'z') panel.edges['z+'] = opts.frontBandId
    project.panels.push(panel)
    newIds.push(panel.id)
    project.joints.push(
      { id: newId('j'), over: lo.id, butt: panel.id, axis: ax, buttEnd: 'min', offset: 0 },
      { id: newId('j'), over: hi.id, butt: panel.id, axis: ax, buttEnd: 'max', offset: 0 },
      ...extraJoints.map((j) => ({ ...j, id: newId('j'), butt: panel.id })),
    )
  })

  return { project: solve(project).project, newIds }
}
