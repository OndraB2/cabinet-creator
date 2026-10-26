import type { Axis, EdgeBand, Face, Material, Panel, Project } from './types'
import { faceAxes, materialOf } from './geometry'

/** One physical part as it goes to the saw. */
export interface CutPart {
  panelId: string
  name: string
  material: Material
  /** Finished size; length runs along the grain (or is the longer side without grain). */
  length: number
  width: number
  thickness: number
  /** Size to cut, after deducting edge bands. */
  cutLength: number
  cutWidth: number
  /** Bands on the two long edges (D1, D2) and the two short edges (Š1, Š2). */
  edgesLength: [EdgeBand | null, EdgeBand | null]
  edgesWidth: [EdgeBand | null, EdgeBand | null]
  grain: boolean
}

export interface CutGroup extends Omit<CutPart, 'panelId' | 'name'> {
  names: string[]
  panelIds: string[]
  count: number
}

export interface CutListSummary {
  groups: CutGroup[]
  /** Finished area per material in m². */
  materialArea: { material: Material; area: number; parts: number }[]
  /** Running metres of edge band per band type (finished edge length, no waste). */
  bandLength: { band: EdgeBand; metres: number }[]
}

const round1 = (v: number) => Math.round(v * 10) / 10

/** Banded edges sorted so equal parts banded on opposite sides still group together. */
const sortPair = (pair: [EdgeBand | null, EdgeBand | null]): [EdgeBand | null, EdgeBand | null] =>
  [...pair].sort((a, b) => (b?.thickness ?? -1) - (a?.thickness ?? -1) || (a?.id ?? '').localeCompare(b?.id ?? '')) as [
    EdgeBand | null,
    EdgeBand | null,
  ]

export function cutPart(project: Project, p: Panel): CutPart {
  const material = materialOf(project, p)
  const [a, b] = faceAxes(p)
  let lengthAxis: Axis
  if (material.grain) lengthAxis = p.grainAxis === b ? b : a
  else lengthAxis = p.size[a] >= p.size[b] ? a : b
  const widthAxis = lengthAxis === a ? b : a

  const band = (f: Face) => project.bands.find((x) => x.id === p.edges[f]) ?? null
  // Edges running along the length sit on the faces of the width axis, and vice versa.
  const edgesLength = sortPair([band(`${widthAxis}-`), band(`${widthAxis}+`)])
  const edgesWidth = sortPair([band(`${lengthAxis}-`), band(`${lengthAxis}+`)])

  const { deductBanding, premillAllowance } = project.settings
  const reduce = (edges: [EdgeBand | null, EdgeBand | null]) =>
    edges.reduce((sum, e) => sum + (e ? (deductBanding ? e.thickness : 0) - premillAllowance : 0), 0)

  const length = p.size[lengthAxis]
  const width = p.size[widthAxis]
  return {
    panelId: p.id,
    name: p.name,
    material,
    length: round1(length),
    width: round1(width),
    thickness: material.thickness,
    // Bands on the short edges shorten the length, bands on the long edges narrow the width.
    cutLength: round1(length - reduce(edgesWidth)),
    cutWidth: round1(width - reduce(edgesLength)),
    edgesLength,
    edgesWidth,
    grain: material.grain,
  }
}

const groupKey = (c: CutPart) =>
  [
    c.material.id,
    c.cutLength,
    c.cutWidth,
    c.length,
    c.width,
    ...c.edgesLength.map((e) => e?.id ?? '-'),
    ...c.edgesWidth.map((e) => e?.id ?? '-'),
  ].join('|')

export function buildCutList(project: Project): CutListSummary {
  const groups = new Map<string, CutGroup>()
  for (const p of project.panels) {
    const c = cutPart(project, p)
    const key = groupKey(c)
    const g = groups.get(key)
    if (g) {
      g.count++
      g.names.push(c.name)
      g.panelIds.push(c.panelId)
    } else {
      const { panelId, name, ...rest } = c
      groups.set(key, { ...rest, names: [name], panelIds: [panelId], count: 1 })
    }
  }

  const sorted = [...groups.values()].sort(
    (x, y) =>
      x.material.name.localeCompare(y.material.name, 'cs') || y.cutLength - x.cutLength || y.cutWidth - x.cutWidth,
  )

  const area = new Map<string, { material: Material; area: number; parts: number }>()
  const bands = new Map<string, { band: EdgeBand; metres: number }>()
  for (const g of sorted) {
    const m = area.get(g.material.id) ?? { material: g.material, area: 0, parts: 0 }
    m.area += (g.length * g.width * g.count) / 1e6
    m.parts += g.count
    area.set(g.material.id, m)
    for (const [edges, len] of [
      [g.edgesLength, g.length],
      [g.edgesWidth, g.width],
    ] as const) {
      for (const e of edges) {
        if (!e) continue
        const b = bands.get(e.id) ?? { band: e, metres: 0 }
        b.metres += (len * g.count) / 1000
        bands.set(e.id, b)
      }
    }
  }

  return { groups: sorted, materialArea: [...area.values()], bandLength: [...bands.values()] }
}
