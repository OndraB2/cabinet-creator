import type { Axis, Project, Vec3 } from './types'
import { EPS, otherAxis, pmax, pmin } from './geometry'
import type { InsertOptions } from './insert'

export type InsideKind = 'shelf' | 'partition'

export interface PlacePrefs {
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

function uniqueName(project: Project, base: string) {
  const names = new Set(project.panels.map((p) => p.name))
  if (!names.has(base)) return base
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`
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
  const walls = project.panels.filter((p) => p.thicknessAxis === ax && spans(p, T) && spans(p, R))
  const lo = walls.filter((p) => pmax(p, ax) <= point[ax] + EPS).sort((p, q) => pmax(q, ax) - pmax(p, ax))[0]
  const hi = walls.filter((p) => pmin(p, ax) >= point[ax] - EPS).sort((p, q) => pmin(p, ax) - pmin(q, ax))[0]
  if (!lo || !hi) return null

  // Name and look follow the cabinet the walls belong to ("Skříňka – bok levý" → "Skříňka – police").
  const prefix = lo.name.includes(' – ') ? lo.name.slice(0, lo.name.indexOf(' – ')) : ''
  const base = prefix ? `${prefix} – ${name}` : name[0].toUpperCase() + name.slice(1)
  const frontBandId = prefs.bandId === undefined ? lo.edges['z+'] : (prefs.bandId ?? undefined)

  return {
    a: lo.id,
    b: hi.id,
    options: {
      name: uniqueName(project, base),
      materialId: lo.materialId,
      thicknessAxis: T,
      count: 1,
      placement: 'even',
      setbackStart: 0,
      setbackEnd: R === 'z' ? prefs.setback : 0,
      frontBandId,
      near: point[T],
    },
  }
}
