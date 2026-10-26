import type { Axis, Face, Material, Panel, Project, Vec3 } from './types'

export const AXES: Axis[] = ['x', 'y', 'z']
export const EPS = 0.01

export const AXIS_LABEL: Record<Axis, string> = { x: 'šířka (X)', y: 'výška (Y)', z: 'hloubka (Z)' }
export const FACE_LABEL: Record<Face, string> = {
  'x-': 'levá',
  'x+': 'pravá',
  'y-': 'dolní',
  'y+': 'horní',
  'z-': 'zadní',
  'z+': 'přední',
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z })
export const addVec = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })

export const pmin = (p: Panel, a: Axis) => p.pos[a]
export const pmax = (p: Panel, a: Axis) => p.pos[a] + p.size[a]
export const pcenter = (p: Panel, a: Axis) => p.pos[a] + p.size[a] / 2

export function setMin(p: Panel, a: Axis, v: number) {
  const max = pmax(p, a)
  p.pos[a] = v
  p.size[a] = max - v
}

export function setMax(p: Panel, a: Axis, v: number) {
  p.size[a] = v - p.pos[a]
}

/** The two axes that span a panel's face. */
export const faceAxes = (p: Panel): Axis[] => AXES.filter((a) => a !== p.thicknessAxis)

export const otherAxis = (a: Axis, b: Axis): Axis => AXES.find((c) => c !== a && c !== b)!

/** Open-interval overlap length of two ranges (negative = no overlap). */
export const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0)

export const panelsOverlapOn = (a: Panel, b: Panel, axis: Axis) =>
  overlap(pmin(a, axis), pmax(a, axis), pmin(b, axis), pmax(b, axis)) > EPS

export function clonePanel(p: Panel): Panel {
  return { ...p, pos: { ...p.pos }, size: { ...p.size }, edges: { ...p.edges } }
}

export function cloneProject(p: Project): Project {
  return {
    ...p,
    panels: p.panels.map(clonePanel),
    joints: p.joints.map((j) => ({ ...j })),
    materials: p.materials.map((m) => ({ ...m })),
    bands: p.bands.map((b) => ({ ...b })),
    drawers: (p.drawers ?? []).map((d) => ({ ...d, frontHeights: [...d.frontHeights] })),
    room: p.room && { ...p.room, walls: { ...p.room.walls }, openings: p.room.openings.map((o) => ({ ...o })) },
    settings: { ...p.settings },
  }
}

export function materialOf(project: Project, p: Panel): Material {
  return project.materials.find((m) => m.id === p.materialId) ?? project.materials[0]
}

export function bbox(panels: Panel[]): { min: Vec3; max: Vec3 } | null {
  if (panels.length === 0) return null
  const min = vec(Infinity, Infinity, Infinity)
  const max = vec(-Infinity, -Infinity, -Infinity)
  for (const p of panels) {
    for (const a of AXES) {
      min[a] = Math.min(min[a], pmin(p, a))
      max[a] = Math.max(max[a], pmax(p, a))
    }
  }
  return { min, max }
}

/** Longest of the two face axes – the default grain direction. */
export function longestFaceAxis(p: Panel): Axis {
  const [a, b] = faceAxes(p)
  return p.size[a] >= p.size[b] ? a : b
}

/**
 * Rotate a panel by 90° about `about` around its centre. Signs of faces are kept
 * (a box has no handedness here), so this is a swap of the two other axes.
 */
export function rotatePanel(p: Panel, about: Axis): Panel {
  const [a, b] = AXES.filter((x) => x !== about)
  const swap = (x: Axis): Axis => (x === a ? b : x === b ? a : x)
  const r = clonePanel(p)
  for (const [from, to] of [[a, b], [b, a]] as const) {
    r.size[to] = p.size[from]
    r.pos[to] = pcenter(p, to) - p.size[from] / 2
  }
  r.thicknessAxis = swap(p.thicknessAxis)
  r.grainAxis = swap(p.grainAxis)
  r.edges = {}
  for (const [face, band] of Object.entries(p.edges)) {
    const f = face as Face
    r.edges[`${swap(f[0] as Axis)}${f[1]}` as Face] = band
  }
  return r
}

/** Format a millimetre value: max one decimal, decimal comma. */
export function fmt(v: number): string {
  const r = Math.round(v * 10) / 10
  return (Object.is(r, -0) ? 0 : r).toLocaleString('cs-CZ', { maximumFractionDigits: 1, useGrouping: false })
}
