import type { Axis, Project, Vec3 } from './types'
import { EPS, bbox, cloneProject, pcenter, pmax, pmin } from './geometry'
import { cabinetOf } from './names'
import { solve } from './joints'
import { tr } from '../i18n'

/** Outer size of the cabinet a panel belongs to (its carcass, without drawer parts). */
export function cabinetSize(project: Project, panelId: string): Vec3 | null {
  const box = bbox(cabinetOf(project, panelId).filter((p) => !p.drawerId))
  return box && { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z }
}

/**
 * Make the cabinet `size` along `axis` by stretching it through its middle: boards wholly
 * beyond the middle move (the right side, the top, partitions in the right half), boards across
 * it get longer or shorter (bottom, top, shelves and back for the width; sides for the height),
 * boards short of it stay. So the left side, the bottom and the back stay put. A board as thick
 * as the stretch runs is never made thicker: it moves or stays by its centre. Joints and
 * drawers follow in the solve.
 */
export function resizeCabinet(input: Project, panelId: string, axis: Axis, size: number): Project | string {
  const now = cabinetSize(input, panelId)
  if (!now) return input
  const delta = size - now[axis]
  if (Math.abs(delta) < EPS) return input
  const project = cloneProject(input)
  const panels = cabinetOf(project, panelId).filter((p) => !p.drawerId)
  const box = bbox(panels)!
  const middle = (box.min[axis] + box.max[axis]) / 2
  for (const p of panels) {
    if (p.thicknessAxis === axis) {
      if (pcenter(p, axis) > middle) p.pos[axis] += delta
    } else if (pmin(p, axis) >= middle - EPS) {
      p.pos[axis] += delta
    } else if (pmax(p, axis) > middle + EPS) {
      p.size[axis] += delta
      if (p.size[axis] < 1) return tr().errors.cabinetTooSmall
    }
  }
  return solve(project).project
}
