import type { Project, Vec3 } from './types'
import { AXES, EPS, bbox, clonePanel, newId } from './geometry'
import { NAME_SEPARATOR, cabinetOf, uniqueNames } from './names'
import { solve } from './joints'
import { tr } from '../i18n'

const prefixOf = (name: string) => (name.includes(NAME_SEPARATOR) ? name.slice(0, name.indexOf(NAME_SEPARATOR)) : '')

export interface DuplicateResult {
  project: Project
  newIds: string[]
}

/**
 * Duplicate the selected panels, moved by `offset` (a base point picked on them → the point it
 * goes to). Whole cabinets are copied as new cabinets, by default next to everything else; parts
 * of a cabinet (a shelf, a partition) by default a little further on in the same cabinet.
 */
export function duplicatePanels(input: Project, ids: string[], offset?: Vec3): DuplicateResult {
  const source = input.panels.filter((p) => ids.includes(p.id) && !p.drawerId)
  if (source.length === 0) return { project: input, newIds: [] }
  const wholeCabinets = source.every((p) =>
    cabinetOf(input, p.id)
      .filter((x) => !x.drawerId)
      .every((x) => ids.includes(x.id)),
  )
  const sourceIds = source.map((p) => p.id)
  return wholeCabinets ? copyCabinets(input, sourceIds, offset) : copyParts(input, sourceIds, offset)
}

/**
 * Copy whole cabinets as one rigid group: all moved by the same offset to the right of
 * everything in the project, with their joints and drawers. Each copied cabinet gets its own
 * name prefix ("Komoda" → "Komoda 2").
 */
function copyCabinets(input: Project, ids: string[], offset?: Vec3): DuplicateResult {
  const source = input.panels.filter((p) => ids.includes(p.id))
  const move = offset ?? { x: bbox(input.panels)!.max.x + 200 - bbox(source)!.min.x, y: 0, z: 0 }

  const idMap = new Map(source.map((p) => [p.id, newId('p')]))

  // New prefix for every cabinet prefix in the copy, not clashing with existing names.
  const usedPrefixes = new Set(input.panels.map((p) => prefixOf(p.name)).filter(Boolean))
  const prefixMap = new Map<string, string>()
  for (const p of source) {
    const prefix = prefixOf(p.name)
    if (!prefix || prefixMap.has(prefix)) continue
    const base = prefix.replace(/ \d+$/, '')
    let n = 2
    while (usedPrefixes.has(`${base} ${n}`)) n++
    prefixMap.set(prefix, `${base} ${n}`)
    usedPrefixes.add(`${base} ${n}`)
  }
  const rename = (name: string) => {
    const prefix = prefixOf(name)
    if (prefix && prefixMap.has(prefix)) return prefixMap.get(prefix)! + name.slice(prefix.length)
    // A single loose board: mark it as a copy; boards of a cabinet without prefix keep their names.
    return source.length === 1 ? tr().names.copyOf(name) : name
  }

  const copies = source.map((p) => {
    const c = clonePanel(p)
    c.id = idMap.get(p.id)!
    c.name = rename(p.name)
    for (const a of AXES) c.pos[a] += move[a]
    return c
  })
  const joints = input.joints
    .filter((j) => idMap.has(j.over) && idMap.has(j.butt))
    .map((j) => ({ ...j, id: newId('j'), over: idMap.get(j.over)!, butt: idMap.get(j.butt)! }))
  const drawers = input.drawers
    .filter((d) => [d.left, d.right, d.below, d.above].every((id) => idMap.has(id)))
    .map((d) => ({
      ...d,
      frontHeights: [...d.frontHeights],
      id: newId('d'),
      name: rename(d.name),
      left: idMap.get(d.left)!,
      right: idMap.get(d.right)!,
      below: idMap.get(d.below)!,
      above: idMap.get(d.above)!,
    }))

  const project = solve({
    ...input,
    panels: [...input.panels, ...copies],
    joints: [...input.joints, ...joints],
    drawers: [...input.drawers, ...drawers],
  }).project
  return { project, newIds: copies.map((c) => c.id) }
}

/**
 * Copy parts of a cabinet: by default each copy is moved a little along its thickness (a shelf
 * goes up). It stays joined to the panels the original ends against, as long as it was not moved
 * along that joint (a shelf moved up still spans between the same sides, so it keeps following
 * the carcass); moved away, it is a loose board of the same size. Names continue the numbering
 * ("police 3" → "police 4").
 */
function copyParts(input: Project, ids: string[], offset?: Vec3): DuplicateResult {
  const source = input.panels.filter((p) => ids.includes(p.id))
  const idMap = new Map(source.map((p) => [p.id, newId('p')]))
  const taken = input.panels.map((p) => p.name)

  const copies = source.map((p) => {
    const c = clonePanel(p)
    c.id = idMap.get(p.id)!
    const [name] = uniqueNames(taken, p.name.replace(/ \d+$/, ''), 1)
    taken.push(name)
    c.name = name
    if (offset) for (const a of AXES) c.pos[a] += offset[a]
    else c.pos[p.thicknessAxis] += p.size[p.thicknessAxis] + 50
    return c
  })
  // Joints among the copies, and the copies' own ends against panels that were not copied.
  // (A copied panel that other panels end against does not take those over: they keep the original.)
  const joints = input.joints
    .filter((j) => idMap.has(j.butt) && (idMap.has(j.over) || !offset || Math.abs(offset[j.axis]) < EPS))
    .map((j) => ({ ...j, id: newId('j'), butt: idMap.get(j.butt)!, over: idMap.get(j.over) ?? j.over }))

  const project = solve({ ...input, panels: [...input.panels, ...copies], joints: [...input.joints, ...joints] }).project
  return { project, newIds: copies.map((c) => c.id) }
}
