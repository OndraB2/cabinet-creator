import type { Drawer, Panel, Project } from './types'
import { EPS, pmax, pmin } from './geometry'
import { opening, type DrawerBuild } from './drawers'

/** What a field of the drawer dialog points at in the section: a dimension or a part. */
export type SectionKey =
  | 'frontHeight'
  | 'boxHeight'
  | 'bottomRaise'
  | 'boxGap'
  | 'runnerLength'
  | 'free'
  | 'sideInset'
  | 'clearance'
  | 'front'
  | 'box'
  | 'wallF'
  | 'bottom'

export type SectionRole = 'front' | 'wallF' | 'wallB' | 'bottom' | 'side'

/** A rectangle in the side section: depth z (front at the larger z) and height y, in mm. */
export interface SectionRect {
  z0: number
  z1: number
  y0: number
  y1: number
}

export interface SectionPart extends SectionRect {
  role: SectionRole
}

export interface SectionDim {
  key: SectionKey
  axis: 'x' | 'y' | 'z'
  from: number
  to: number
}

export interface DrawerSection {
  /** Parts of the lowest drawer: the side is seen behind the cut, the rest is cut through. */
  parts: SectionPart[]
  /** The same parts in 3D, and the panels around the compartment: its walls and its floor. */
  panels: Panel[]
  walls: Panel[]
  floorPanel: Panel
  /** The floor of the compartment (carcass bottom or shelf), cut through. */
  floor: SectionRect
  /** Front face of the carcass and the deepest point a drawer may reach. */
  front: number
  back: number
  dims: SectionDim[]
}

/** A colour of its own for each dimension: its lines, ends, number and its row in the list. */
export const DIM_COLOR: Partial<Record<SectionKey, string>> = {
  frontHeight: '#e8590c',
  boxHeight: '#7048e8',
  bottomRaise: '#c2255c',
  boxGap: '#2f9e44',
  runnerLength: '#1c7ed6',
  free: '#0c8599',
  sideInset: '#e67700',
  clearance: '#e67700',
}

/** Parts a field may light up: the box covers its sides and walls. */
export const PART_KEY: Record<SectionRole, SectionKey> = {
  front: 'front',
  wallF: 'wallF',
  wallB: 'box',
  bottom: 'bottom',
  side: 'box',
}

const rect = (p: Panel): SectionRect => ({ z0: pmin(p, 'z'), z1: pmax(p, 'z'), y0: pmin(p, 'y'), y1: pmax(p, 'y') })

/**
 * Side section through the middle of the lowest drawer that could be built (the space under
 * it is measured from the compartment floor), with the dimensions the dialog's fields set.
 */
export function drawerSection(project: Project, d: Drawer, build: DrawerBuild): DrawerSection | null {
  const o = opening(project, d)
  if (!o) return null
  const index = (p: Panel) => Number(p.id.slice(d.id.length + 1).split('_')[0])
  const lowest = Math.max(-1, ...build.panels.map(index))
  const part = (role: string) => build.panels.find((p) => p.id === `${d.id}_${lowest}_${role}`)
  const front = part('front')
  const side = part('sideL')
  const wallF = part('wallF')
  const wallB = part('wallB')
  const bottom = part('bottom')
  if (!front || !side || !wallF || !wallB || !bottom) return null

  const sideR = part('sideR')!
  const parts: SectionPart[] = [
    { role: 'side', ...rect(side) },
    { role: 'bottom', ...rect(bottom) },
    { role: 'wallB', ...rect(wallB) },
    { role: 'wallF', ...rect(wallF) },
    { role: 'front', ...rect(front) },
  ]
  const s = rect(side)
  const b = rect(bottom)
  const f = rect(front)
  const boxTop = Math.max(s.y1, rect(wallF).y1, rect(wallB).y1)
  const boxBottom = Math.min(s.y0, b.y0)

  const dims: SectionDim[] = [
    { key: 'frontHeight', axis: 'y', from: f.y0, to: f.y1 },
    { key: 'boxHeight', axis: 'y', from: boxBottom, to: boxTop },
    { key: 'bottomRaise', axis: 'y', from: s.y0, to: b.y0 },
    { key: 'boxGap', axis: 'y', from: o.y0, to: b.y0 },
    { key: 'runnerLength', axis: 'z', from: s.z0, to: s.z1 },
    { key: 'free', axis: 'z', from: o.back, to: s.z0 },
    // across the width: from the right wall to the drawer side, inner or outer face as the runner type has it
    d.runner === 'under'
      ? { key: 'sideInset', axis: 'x', from: pmin(sideR, 'x'), to: o.x1 }
      : { key: 'clearance', axis: 'x', from: pmax(sideR, 'x'), to: o.x1 },
  ]
  return {
    parts,
    panels: build.panels.filter((p) => index(p) === lowest),
    walls: [o.left, o.right, o.above],
    floorPanel: o.below,
    floor: { z0: pmin(o.below, 'z'), z1: pmax(o.below, 'z'), y0: pmin(o.below, 'y'), y1: pmax(o.below, 'y') },
    front: o.front,
    back: o.back,
    dims: dims.filter((x) => x.to - x.from > EPS),
  }
}

/** Steps shorter than this are gaps (between fronts, under a front): they stay narrow. */
const SLIT = 5

/**
 * A readable scale along one axis: piecewise linear through the given coordinates, each step
 * between them at least `minPx` long (a quarter of it for a slit of a few mm) plus its share of
 * the rest of `sizePx`. Order is kept, so a 13 mm gap next to a 450 mm box stays visible. Values
 * outside run on at the average scale.
 */
export function readableScale(values: number[], sizePx: number, minPx: number): (v: number) => number {
  const xs = [...values].sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] > EPS)
  if (xs.length < 2) return () => sizePx / 2
  const steps = xs.length - 1
  const mins = xs.slice(1).map((v, i) => (v - xs[i] < SLIT ? minPx / 4 : minPx))
  const k = Math.max(0, sizePx - mins.reduce((a, b) => a + b, 0)) / (xs[steps] - xs[0])
  const pos = [0]
  for (let i = 0; i < steps; i++) pos.push(pos[i] + mins[i] + (xs[i + 1] - xs[i]) * k)
  // too many steps for the room: shrink everything evenly
  const fit = Math.min(1, sizePx / pos[steps])
  const outside = (pos[steps] * fit) / (xs[steps] - xs[0])
  return (v) => {
    if (v <= xs[0]) return (v - xs[0]) * outside
    if (v >= xs[steps]) return pos[steps] * fit + (v - xs[steps]) * outside
    let i = 0
    while (v > xs[i + 1]) i++
    return (pos[i] + ((v - xs[i]) / (xs[i + 1] - xs[i])) * (pos[i + 1] - pos[i])) * fit
  }
}
