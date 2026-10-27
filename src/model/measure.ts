import type { Axis, Panel, Project, Room, Vec3 } from './types'
import { AXES, faceAxes, panelsOverlapOn, pmax, pmin } from './geometry'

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

/** Tape measure colours per axis (the usual red/green/blue for X/Y/Z). */
export const AXIS_COLOR: Record<Axis, string> = { x: '#e03131', y: '#2f9e44', z: '#1c7ed6' }

/** Coordinates of the face planes the tape measure snaps to, per axis. */
export type SnapPlanes = Record<Axis, number[]>

/** Panel faces, the floor and, with a room, its walls and ceiling. */
export function snapPlanes(panels: Panel[], room?: Room): SnapPlanes {
  const planes: SnapPlanes = { x: [], y: [0], z: [] }
  for (const p of panels) for (const a of AXES) planes[a].push(pmin(p, a), pmax(p, a))
  if (room?.enabled) {
    planes.x.push(0, room.width)
    planes.y.push(room.height)
    planes.z.push(0, room.depth)
  }
  return planes
}

/** Moves each coordinate onto the nearest plane within `threshold` (onto edges and corners). */
export function snapToPlanes(point: Vec3, planes: SnapPlanes, threshold: number): Vec3 {
  const out = { ...point }
  for (const a of AXES) {
    let best = threshold
    for (const v of planes[a]) {
      const d = Math.abs(v - point[a])
      if (d <= best) {
        best = d
        out[a] = v
      }
    }
  }
  return out
}

/**
 * Axis a measurement from `from` to the pointer runs along: the locked one, else the one whose
 * part of the move looks longest on screen (`toScreen`), with the normal of the face pointed at
 * counting double – pointing at a face usually means "up to this face". On screen, so depth
 * never wins in a front view however far the back is behind the front edge pointed at.
 */
export function tapeAxis(
  from: Vec3,
  to: Vec3,
  normal: Axis | null,
  lock: Axis | null,
  toScreen: (v: Vec3) => [number, number] = (v) => [v.x, v.y],
): Axis {
  if (lock) return lock
  const [sx, sy] = toScreen(from)
  const score = (a: Axis) => {
    const [x, y] = toScreen({ ...from, [a]: to[a] })
    return Math.hypot(x - sx, y - sy) * (a === normal ? 2 : 1)
  }
  return AXES.reduce((best, a) => (score(a) > score(best) ? a : best))
}

/** End of a measurement along one axis: only that coordinate follows the pointer. */
export const tapeEnd = (from: Vec3, to: Vec3, axis: Axis): Vec3 => ({ ...from, [axis]: to[axis] })

/**
 * Where a ray meets the room from the visible (inner) side: the floor or a wall that is
 * switched on. From outside, the near walls are see-through, so the far ones count.
 */
export function roomHit(origin: Vec3, dir: Vec3, room: Room | undefined): { point: Vec3; normal: Axis } | null {
  if (!room?.enabled) return null
  const size: Vec3 = { x: room.width, y: room.height, z: room.depth }
  const surfaces: { axis: Axis; at: number; inward: 1 | -1; on: boolean }[] = [
    { axis: 'y', at: 0, inward: 1, on: true },
    { axis: 'x', at: 0, inward: 1, on: room.walls.left },
    { axis: 'x', at: room.width, inward: -1, on: room.walls.right },
    { axis: 'z', at: 0, inward: 1, on: room.walls.back },
    { axis: 'z', at: room.depth, inward: -1, on: room.walls.front },
  ]
  let best: { point: Vec3; normal: Axis; t: number } | null = null
  for (const s of surfaces) {
    // only surfaces seen from the inside: the ray runs against their inward normal
    if (!s.on || dir[s.axis] * s.inward >= 0) continue
    const t = (s.at - origin[s.axis]) / dir[s.axis]
    if (t <= 0 || (best && t >= best.t)) continue
    const point = { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t }
    point[s.axis] = s.at
    if (AXES.every((a) => a === s.axis || (point[a] >= -1 && point[a] <= size[a] + 1))) best = { point, normal: s.axis, t }
  }
  return best && { point: best.point, normal: best.normal }
}
