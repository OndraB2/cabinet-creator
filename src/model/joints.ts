import type { Joint, Panel, Project } from './types'
import { rebuildDrawers, trimForInsetDoors } from './drawers'
import {
  AXES,
  EPS,
  cloneProject,
  materialOf,
  newId,
  otherAxis,
  panelsOverlapOn,
  pcenter,
  pmax,
  pmin,
  setMax,
  setMin,
} from './geometry'

export interface SolveResult {
  project: Project
  warnings: string[]
}

/** Smallest size a panel may be squeezed to by joints. */
const MIN_SIZE = 1

/**
 * Re-establish every joint: thicknesses follow materials, then each butt panel's end is moved
 * onto its over panel's face (keeping the opposite end), processed in dependency order so a
 * change ripples through the whole carcass.
 */
export function solve(input: Project): SolveResult {
  const project = cloneProject(input)
  const warnings: string[] = []
  const byId = new Map(project.panels.map((p) => [p.id, p]))

  project.joints = project.joints.filter((j) => byId.has(j.over) && byId.has(j.butt))

  // Undo the previous inset-door trims; they are recomputed at the end.
  for (const p of project.panels) {
    if (p.doorTrim) p.size.z += p.doorTrim
    delete p.doorTrim
  }

  // A thickness change keeps the outer face: grow away from the panels butting against it.
  for (const p of project.panels) {
    const a = p.thicknessAxis
    const t = materialOf(project, p).thickness
    if (p.size[a] === t) continue
    const ends = project.joints.filter((j) => j.over === p.id).map((j) => j.buttEnd)
    if (ends.length > 0 && ends.every((e) => e === 'max')) setMin(p, a, pmax(p, a) - t)
    else p.size[a] = t
  }

  // Kahn's ordering of panels: an over panel is settled before the panels butting against it.
  const indegree = new Map(project.panels.map((p) => [p.id, 0]))
  for (const j of project.joints) indegree.set(j.butt, indegree.get(j.butt)! + 1)
  const queue = project.panels.filter((p) => indegree.get(p.id) === 0).map((p) => p.id)
  const order: string[] = []
  while (queue.length) {
    const id = queue.shift()!
    order.push(id)
    for (const j of project.joints) {
      if (j.over !== id) continue
      const d = indegree.get(j.butt)! - 1
      indegree.set(j.butt, d)
      if (d === 0) queue.push(j.butt)
    }
  }
  if (order.length < project.panels.length) {
    warnings.push('Spoje tvoří kruh – rozměry nemusí sedět, zkontroluj spoje.')
    for (const p of project.panels) if (!order.includes(p.id)) order.push(p.id)
  }

  for (const id of order) {
    const b = byId.get(id)!
    for (const j of project.joints) {
      if (j.butt !== id) continue
      const o = byId.get(j.over)!
      if (j.flush) {
        if (j.buttEnd === 'min') setMin(b, j.axis, pmin(o, j.axis) + j.offset)
        else setMax(b, j.axis, pmax(o, j.axis) - j.offset)
      } else if (j.buttEnd === 'min') setMin(b, j.axis, pmax(o, j.axis) + j.offset)
      else setMax(b, j.axis, pmin(o, j.axis) - j.offset)
      if (b.size[j.axis] < MIN_SIZE) {
        warnings.push(`Deska „${b.name}“ by měla nulový nebo záporný rozměr – zkontroluj polohu desek.`)
        b.size[j.axis] = MIN_SIZE
      }
    }
  }

  rebuildDrawers(project, warnings)
  trimForInsetDoors(project)
  return { project, warnings }
}

export const jointBetween = (project: Project, a: string, b: string) =>
  project.joints.find((j) => (j.over === a && j.butt === b) || (j.over === b && j.butt === a))

const withoutJointsBetween = (project: Project, a: string, b: string) =>
  project.joints.filter((j) => !((j.over === a && j.butt === b) || (j.over === b && j.butt === a)))

/**
 * If one panel's end already touches the other's face, return the joint that describes it
 * (preferring `first` as the over panel). Used for T-joints placed by snapping.
 */
export function detectContactJoint(first: Panel, second: Panel): Joint | null {
  for (const [over, butt] of [
    [first, second],
    [second, first],
  ]) {
    const axis = over.thicknessAxis
    if (butt.thicknessAxis === axis) continue
    const rest = AXES.filter((a) => a !== axis)
    if (!rest.every((a) => panelsOverlapOn(over, butt, a))) continue
    let buttEnd: Joint['buttEnd'] | null = null
    if (Math.abs(pmin(butt, axis) - pmax(over, axis)) < EPS) buttEnd = 'min'
    else if (Math.abs(pmax(butt, axis) - pmin(over, axis)) < EPS) buttEnd = 'max'
    if (buttEnd) return { id: newId('j'), over: over.id, butt: butt.id, axis, buttEnd, offset: 0 }
  }
  return null
}

/**
 * Join two perpendicular panels at a corner, `overId` running through. The over panel is
 * extended to the butt panel's outer face (so the outside envelope stays the same) and the
 * butt panel is cut back to the over panel's inner face. For a T-joint (butt panel inside the
 * over panel's span) the over panel is left alone.
 */
export function makeCornerJoint(input: Project, overId: string, buttId: string): Project | string {
  const project = cloneProject(input)
  const over = project.panels.find((p) => p.id === overId)
  const butt = project.panels.find((p) => p.id === buttId)
  if (!over || !butt) return 'Deska nenalezena.'
  if (over.thicknessAxis === butt.thicknessAxis) return 'Desky musí být na sebe kolmé.'

  const axis1 = over.thicknessAxis
  const axis2 = butt.thicknessAxis
  const third = otherAxis(axis1, axis2)
  if (!panelsOverlapOn(over, butt, third)) return 'Desky se v rohu nepřekrývají – nejdřív je přisuň k sobě.'

  project.joints = withoutJointsBetween(project, overId, buttId)

  if (pcenter(over, axis2) <= pcenter(butt, axis2)) {
    if (pmax(butt, axis2) > pmax(over, axis2) - EPS) setMax(over, axis2, pmax(butt, axis2))
  } else if (pmin(butt, axis2) < pmin(over, axis2) + EPS) {
    setMin(over, axis2, pmin(butt, axis2))
  }

  const buttEnd = pcenter(butt, axis1) >= pcenter(over, axis1) ? 'min' : 'max'
  project.joints.push({ id: newId('j'), over: overId, butt: buttId, axis: axis1, buttEnd, offset: 0 })
  return solve(project).project
}

/** Join two selected panels: keep the geometry if they already touch, else make a corner joint. */
export function joinPanels(input: Project, firstId: string, secondId: string): Project | string {
  if (jointBetween(input, firstId, secondId)) return 'Tyto desky už jsou spojené.'
  const first = input.panels.find((p) => p.id === firstId)
  const second = input.panels.find((p) => p.id === secondId)
  if (!first || !second) return 'Deska nenalezena.'
  const contact = detectContactJoint(first, second)
  if (contact) return solve({ ...input, joints: [...input.joints, contact] }).project
  return makeCornerJoint(input, firstId, secondId)
}

/** Swap which panel runs through at an existing joint (side over bottom ↔ bottom between sides). */
export function swapJoint(input: Project, a: string, b: string): Project | string {
  const j = jointBetween(input, a, b)
  if (!j) return 'Vybrané desky nejsou spojené.'
  if (j.flush) return 'Deska je zarovnaná s hranou druhé desky – tady se přesah prohodit nedá.'
  return makeCornerJoint(input, j.butt, j.over)
}
