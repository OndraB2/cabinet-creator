import type { Panel, Project, Vec3 } from './types'
import { faceAxes, panelsOverlapOn, pmax, pmin } from './geometry'

export interface GapMeasure {
  from: Vec3
  to: Vec3
  value: number
}

/**
 * Clear gaps ("světlost") from a panel to the nearest parallel panel on each side, e.g. the
 * space above and below a shelf, or between a side and a partition.
 */
export function clearGaps(project: Project, panel: Panel): GapMeasure[] {
  const ax = panel.thicknessAxis
  const [u, v] = faceAxes(panel)
  const others = project.panels.filter(
    (p) => p.id !== panel.id && p.thicknessAxis === ax && panelsOverlapOn(p, panel, u) && panelsOverlapOn(p, panel, v),
  )
  const below = others.filter((p) => pmax(p, ax) <= pmin(panel, ax) + 0.01).sort((p, q) => pmax(q, ax) - pmax(p, ax))[0]
  const above = others.filter((p) => pmin(p, ax) >= pmax(panel, ax) - 0.01).sort((p, q) => pmin(p, ax) - pmin(q, ax))[0]

  const at = (other: Panel, axValue: number): Vec3 => {
    // Measure in the middle of the area both panels share.
    const c = { x: 0, y: 0, z: 0 }
    for (const a of [u, v]) {
      c[a] = (Math.max(pmin(panel, a), pmin(other, a)) + Math.min(pmax(panel, a), pmax(other, a))) / 2
    }
    c[ax] = axValue
    return c
  }

  const out: GapMeasure[] = []
  if (below) {
    out.push({ from: at(below, pmax(below, ax)), to: at(below, pmin(panel, ax)), value: pmin(panel, ax) - pmax(below, ax) })
  }
  if (above) {
    out.push({ from: at(above, pmax(panel, ax)), to: at(above, pmin(above, ax)), value: pmin(above, ax) - pmax(panel, ax) })
  }
  return out.filter((g) => g.value > 0.01)
}
