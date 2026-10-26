import type { Project, Vec3 } from './types'
import { bbox, newId, vec } from './geometry'
import { makePanel } from './defaults'
import { makeCornerJoint, solve } from './joints'
import { insertBetween } from './insert'

export interface CarcassOptions {
  width: number
  height: number
  depth: number
  materialId: string
  /** 'between' = bottom/top sit between the sides; 'over' = sides stand on the bottom / under the top. */
  bottom: 'between' | 'over'
  top: 'between' | 'over' | 'none'
  back: 'none' | 'inset' | 'overlay'
  backMaterialId: string
  /** An overlay back is this much smaller than the carcass at every outer edge. */
  backInset: number
  shelves: number
  /** Shelves are this much shorter at the front. */
  shelfSetback: number
  frontBandId?: string
  name: string
}

export const DEFAULT_CARCASS: CarcassOptions = {
  width: 600,
  height: 720,
  depth: 560,
  materialId: 'm_dtd_white',
  bottom: 'between',
  top: 'between',
  back: 'overlay',
  backMaterialId: 'm_hdf',
  backInset: 3,
  shelves: 1,
  shelfSetback: 0,
  frontBandId: 'b_abs2',
  name: '',
}

/**
 * Where to put a new carcass: to the right of everything already in the project – right next
 * to it inside a room (a run of cabinets along the wall), with a gap otherwise.
 */
export function nextOrigin(project: Project): Vec3 {
  const box = bbox(project.panels.filter((p) => !p.drawerId))
  const gap = project.room?.enabled ? 0 : 200
  return box ? vec(box.max.x + gap, 0, box.min.z) : vec(0, 0, 0)
}

export function createCarcass(input: Project, o: CarcassOptions, origin: Vec3 = nextOrigin(input)): Project | string {
  const mat = input.materials.find((m) => m.id === o.materialId)
  const backMat = input.materials.find((m) => m.id === o.backMaterialId)
  if (!mat) return 'Materiál nenalezen.'
  if (o.back !== 'none' && !backMat) return 'Materiál zad nenalezen.'
  const t = mat.thickness
  if (o.width <= 2 * t || o.height <= 2 * t) return 'Korpus je příliš malý.'

  const bt = o.back === 'overlay' ? backMat!.thickness : 0
  const z0 = origin.z + bt
  const dc = o.depth - bt
  if (dc <= 0) return 'Hloubka korpusu je příliš malá.'
  const { x: ox, y: oy } = origin
  const label = (part: string) => (o.name ? `${o.name} – ${part}` : part[0].toUpperCase() + part.slice(1))

  const left = makePanel(label('bok levý'), mat.id, 'x', vec(ox, oy, z0), vec(t, o.height, dc), 'y')
  const right = makePanel(label('bok pravý'), mat.id, 'x', vec(ox + o.width - t, oy, z0), vec(t, o.height, dc), 'y')
  const bottom = makePanel(label('dno'), mat.id, 'y', vec(ox, oy, z0), vec(o.width, t, dc), 'x')
  const top =
    o.top === 'none'
      ? null
      : makePanel(label('strop'), mat.id, 'y', vec(ox, oy + o.height - t, z0), vec(o.width, t, dc), 'x')
  const carcass = [left, right, bottom, ...(top ? [top] : [])]
  if (o.frontBandId) for (const p of carcass) p.edges['z+'] = o.frontBandId

  let project: Project = { ...input, panels: [...input.panels, ...carcass] }
  const corners: [string, string][] = []
  for (const side of [left, right]) {
    corners.push(o.bottom === 'between' ? [side.id, bottom.id] : [bottom.id, side.id])
    if (top) corners.push(o.top === 'between' ? [side.id, top.id] : [top.id, side.id])
  }
  for (const [over, butt] of corners) {
    const r = makeCornerJoint(project, over, butt)
    if (typeof r === 'string') return r
    project = r
  }

  if (o.back === 'overlay') {
    const inset = o.backInset
    if (2 * inset >= Math.min(o.width, o.height)) return 'Záda by po odsazení od hran neměla žádný rozměr.'
    const back = makePanel(
      label('záda'),
      backMat!.id,
      'z',
      vec(ox + inset, oy + inset, origin.z),
      vec(o.width - 2 * inset, o.height - 2 * inset, bt),
    )
    // Lined up with the carcass outer faces, so the back follows when the carcass changes.
    const flush = (over: string, axis: 'x' | 'y', buttEnd: 'min' | 'max') => ({
      id: newId('j'),
      over,
      butt: back.id,
      axis,
      buttEnd,
      offset: inset,
      flush: true,
    })
    const joints = [flush(left.id, 'x', 'min'), flush(right.id, 'x', 'max'), flush(bottom.id, 'y', 'min')]
    if (top) joints.push(flush(top.id, 'y', 'max'))
    project = solve({ ...project, panels: [...project.panels, back], joints: [...project.joints, ...joints] }).project
  } else if (o.back === 'inset') {
    // Between both sides; insertBetween also stops it at the bottom and top.
    const r = insertBetween(project, left.id, right.id, {
      name: label('záda'),
      materialId: backMat!.id,
      thicknessAxis: 'z',
      count: 1,
      placement: 'start',
      setbackStart: 0,
      setbackEnd: 0,
    })
    if (typeof r === 'string') return r
    project = r.project
  }

  if (o.shelves > 0) {
    const r = insertBetween(project, left.id, right.id, {
      name: label('police'),
      materialId: mat.id,
      thicknessAxis: 'y',
      count: o.shelves,
      placement: 'even',
      setbackStart: 0,
      setbackEnd: o.shelfSetback,
      frontBandId: o.frontBandId,
    })
    if (typeof r === 'string') return r
    project = r.project
  }

  return project
}
