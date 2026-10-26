import type { Axis, Room, RoomOpening, RoomWall } from './types'

/** Axis a wall runs along, and the coordinate of the wall plane on the other horizontal axis. */
export function wallAxis(wall: RoomWall): Axis {
  return wall === 'back' || wall === 'front' ? 'x' : 'z'
}

export function wallLength(room: Room, wall: RoomWall): number {
  return wallAxis(wall) === 'x' ? room.width : room.depth
}

/** Opening extent along its wall's axis, in room coordinates. */
export function openingSpan(o: RoomOpening): [number, number] {
  return [o.offset, o.offset + o.width]
}

/** Whether an opening fits inside its wall; returns a message when it does not. */
export function openingProblem(room: Room, o: RoomOpening): string | null {
  if (o.offset < 0 || o.offset + o.width > wallLength(room, o.wall)) return 'nevejde se do délky stěny'
  if (o.sill < 0 || o.sill + o.height > room.height) return 'nevejde se pod strop'
  return null
}

/** Faces cabinets snap to: walls, floor, ceiling and the edges of windows and doors. */
export function roomSnapFaces(room: Room): Record<Axis, number[]> {
  const faces: Record<Axis, number[]> = { x: [0, room.width], y: [0, room.height], z: [0, room.depth] }
  for (const o of room.openings) {
    faces[wallAxis(o.wall)].push(...openingSpan(o))
    faces.y.push(o.sill, o.sill + o.height)
  }
  return faces
}
