import type { Axis, Project, Vec3 } from './types'
import { EPS, otherAxis, pmax, pmin } from './geometry'
import type { InsertOptions } from './insert'
import { partName, uniqueNames } from './names'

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
