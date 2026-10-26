import type { Axis, Panel, Project, Vec3 } from './types'
import { EPS, bbox, otherAxis, pmax, pmin } from './geometry'
import { insertBetween, type InsertOptions } from './insert'
import { cabinetOf, partName, uniqueNames } from './names'

export type InsideKind = 'shelf' | 'partition'

export interface PlacePrefs {
  /** How many parts to insert, spread evenly over the free space of the compartment. */
  count: number
  /** Front setback of the new part. */
  setback: number
  /** Front edge band: undefined = same as the carcass, null = none. */
  bandId: string | null | undefined
}

export interface PlacePlan {
  a: string
  b: string
  options: InsertOptions
}

const KIND: Record<InsideKind, { thickness: Axis; between: Axis; name: string }> = {
  // A shelf spans between sides/partitions, a partition between bottom/top/shelves.
  shelf: { thickness: 'y', between: 'x', name: 'police' },
  partition: { thickness: 'x', between: 'y', name: 'příčka' },
}

/**
 * Work out what a shelf or partition put at `point` (a point inside a cabinet) would sit
 * between: the nearest panels on both sides that enclose the point. Returns null when the
 * point is not enclosed (outside the cabinet).
 */
export function planAt(project: Project, point: Vec3, kind: InsideKind, prefs: PlacePrefs): PlacePlan | null {
  const { thickness: T, between: ax, name } = KIND[kind]
  const R = otherAxis(ax, T)
  const spans = (p: (typeof project.panels)[number], a: Axis) => pmin(p, a) - EPS <= point[a] && point[a] <= pmax(p, a) + EPS
  const walls = project.panels.filter((p) => !p.drawerId && p.thicknessAxis === ax && spans(p, T) && spans(p, R))
  const lo = walls.filter((p) => pmax(p, ax) <= point[ax] + EPS).sort((p, q) => pmax(q, ax) - pmax(p, ax))[0]
  const hi = walls.filter((p) => pmin(p, ax) >= point[ax] - EPS).sort((p, q) => pmin(p, ax) - pmin(q, ax))[0]
  if (!lo || !hi) return null

  // Name and look follow the cabinet the walls belong to ("Skříňka – police").
  const base = partName(project, lo.id, name)
  const count = Math.max(1, Math.floor(prefs.count))
  const frontBandId = prefs.bandId === undefined ? lo.edges['z+'] : (prefs.bandId ?? undefined)

  return {
    a: lo.id,
    b: hi.id,
    options: {
      name: base,
      names: uniqueNames(
        project.panels.map((p) => p.name),
        base,
        count,
      ),
      materialId: lo.materialId,
      thicknessAxis: T,
      count,
      placement: 'even',
      setbackStart: 0,
      setbackEnd: R === 'z' ? prefs.setback : 0,
      frontBandId,
      near: point[T],
    },
  }
}

/** A shelf or partition copied for pasting into another cabinet. */
export interface ClipItem {
  kind: InsideKind
  /** Position on its thickness axis, measured from the cabinet's outer bottom (shelf) or left side (partition). */
  offset: number
  materialId: string
  frontBandId?: string
  setback: number
  grainAxis: Axis
}

const kindOf = (p: Panel): InsideKind | null =>
  p.thicknessAxis === KIND.shelf.thickness ? 'shelf' : p.thicknessAxis === KIND.partition.thickness ? 'partition' : null

/** The cabinet's outer corner (min of its carcass panels, drawers left out). */
const cabinetMin = (project: Project, panelId: string) =>
  bbox(cabinetOf(project, panelId).filter((p) => !p.drawerId))!.min

/** Copy shelves and partitions so they can be pasted into another cabinet. */
export function copyInside(project: Project, ids: string[]): ClipItem[] | string {
  const panels = project.panels.filter((p) => ids.includes(p.id) && !p.drawerId)
  if (panels.length === 0) return 'Vyber police nebo příčky, které chceš zkopírovat.'
  const items: ClipItem[] = []
  for (const p of panels) {
    const kind = kindOf(p)
    const T = kind && KIND[kind].thickness
    // Sides, bottom and top form the outside of the cabinet; only inner parts can be copied.
    const box = bbox(cabinetOf(project, p.id).filter((x) => !x.drawerId))!
    const outer = T !== null && (pmin(p, T) <= box.min[T] + EPS || pmax(p, T) >= box.max[T] - EPS)
    if (!kind || !T || outer) return `„${p.name}“ není police ani příčka – do jiné skříně jde kopírovat jen ty.`
    // Front setback: how far the part stays behind the walls it spans between.
    const wall = project.joints
      .filter((j) => j.butt === p.id && j.axis === KIND[kind].between)
      .map((j) => project.panels.find((x) => x.id === j.over))
      .find(Boolean)
    items.push({
      kind,
      offset: p.pos[T] - cabinetMin(project, p.id)[T],
      materialId: p.materialId,
      frontBandId: p.edges['z+'],
      // The door trim is not the part's own setback: the target cabinet decides that.
      setback: wall ? Math.max(0, Math.round((pmax(wall, 'z') - pmax(p, 'z') - (p.doorTrim ?? 0)) * 10) / 10) : 0,
      grainAxis: p.grainAxis,
    })
  }
  return items
}

/**
 * Paste copied shelves/partitions into the cabinet at `point`: each keeps its distance from
 * the cabinet bottom (or left side) and spans the compartment there, joined to its walls.
 */
export function pasteInside(input: Project, point: Vec3, items: ClipItem[]): { project: Project; newIds: string[] } | string {
  const target = planAt(input, point, items[0].kind, { count: 1, setback: 0, bandId: undefined })
  if (!target) return 'Najeď do skříně, kam díly vložit.'
  const min = cabinetMin(input, target.a)
  let project = input
  const newIds: string[] = []
  for (const item of items) {
    const T = KIND[item.kind].thickness
    const thickness = project.materials.find((m) => m.id === item.materialId)?.thickness ?? 18
    const at = min[T] + item.offset
    const p = { ...point, [T]: at + thickness / 2 }
    const plan = planAt(project, p, item.kind, { count: 1, setback: item.setback, bandId: item.frontBandId ?? null })
    if (!plan) return 'Díl by byl mimo skříň – je nižší nebo užší než ta původní.'
    const r = insertBetween(project, plan.a, plan.b, {
      ...plan.options,
      materialId: item.materialId,
      placement: 'at',
      at,
      grainAxis: item.grainAxis,
    })
    if (typeof r === 'string') return r
    project = r.project
    newIds.push(...r.newIds)
  }
  return { project, newIds }
}
