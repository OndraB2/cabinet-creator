import type { Axis, Panel, Project, Vec3 } from './types'
import { AXES, bbox, cloneProject, pmax, pmin } from './geometry'
import { cabinetOf } from './names'
import { roomSnapFaces } from './room'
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
  // Room surfaces snap too: walls, floor, ceiling and edges of windows and doors.
  const room = project.room?.enabled ? project.room : null
  const roomFaces: Record<Axis, number[]> = room ? roomSnapFaces(room) : { x: [], y: [], z: [] }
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

/**
 * Centre the cabinets the given panels belong to between the room's left and right walls,
 * as one block (the gaps between them stay). Depth and height are kept.
 */
export function centerInRoom(project: Project, ids: string[]): Project | string {
  const room = project.room?.enabled ? project.room : null
  if (!room) return 'Nejdřív zapni místnost (Místnost…).'
  const whole = new Set<string>()
  for (const id of ids) for (const p of cabinetOf(project, id)) if (!p.drawerId) whole.add(p.id)
  const box = bbox(project.panels.filter((p) => whole.has(p.id)))
  if (!box) return 'Vyber skříň, kterou chceš vycentrovat.'
  const dx = room.width / 2 - (box.min.x + box.max.x) / 2
  return movedProject(project, [...whole], { x: dx, y: 0, z: 0 })
}
