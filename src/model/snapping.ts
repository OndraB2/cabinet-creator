import type { Axis, Panel, Project, Vec3 } from './types'
import { AXES, cloneProject, pmax, pmin } from './geometry'
import { solve } from './joints'

/**
 * Snap a drag offset so a face of the moving panels lands exactly on a face of another
 * panel (butt against it or flush with it). Only axes the user is actually dragging along
 * are snapped; otherwise the offset is rounded to whole millimetres.
 */
export function snapDelta(project: Project, movingIds: string[], raw: Vec3, threshold: number): Vec3 {
  const moving = project.panels.filter((p) => movingIds.includes(p.id))
  const still = project.panels.filter((p) => !movingIds.includes(p.id))
  const out: Vec3 = { x: 0, y: 0, z: 0 }
  // Room surfaces snap too: walls, floor and ceiling.
  const room = project.room?.enabled ? project.room : null
  const roomFaces: Record<Axis, number[]> = room
    ? { x: [0, room.width], y: [0, room.height], z: [0, room.depth] }
    : { x: [], y: [], z: [] }
  for (const a of AXES) {
    if (Math.abs(raw[a]) < 1e-6) continue
    let best: number | null = null
    for (const m of moving) {
      for (const mf of [pmin(m, a), pmax(m, a)]) {
        for (const s of still) {
          for (const sf of [pmin(s, a), pmax(s, a)]) {
            const d = sf - (mf + raw[a])
            if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d
          }
        }
        for (const sf of roomFaces[a]) {
          const d = sf - (mf + raw[a])
          if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d
        }
      }
    }
    out[a] = best === null ? Math.round(raw[a]) : raw[a] + best
  }
  return out
}

/** Project with the given panels moved by `delta` and all joints re-solved. */
export function movedProject(project: Project, ids: string[], delta: Vec3): Project {
  const p = cloneProject(project)
  for (const panel of p.panels as Panel[]) {
    if (!ids.includes(panel.id)) continue
    for (const a of AXES) panel.pos[a] += delta[a]
  }
  return solve(p).project
}
