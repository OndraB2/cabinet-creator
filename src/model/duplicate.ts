import type { Project } from './types'
import { bbox, clonePanel, newId } from './geometry'
import { NAME_SEPARATOR } from './names'
import { solve } from './joints'

const prefixOf = (name: string) => (name.includes(NAME_SEPARATOR) ? name.slice(0, name.indexOf(NAME_SEPARATOR)) : '')

/**
 * Copy panels as one rigid group: all moved by the same offset to the right of everything
 * in the project, with the joints between them and the drawers whose compartment is copied.
 * A copied cabinet gets its own name prefix ("Komoda" → "Komoda 2").
 */
export function duplicatePanels(input: Project, ids: string[]): { project: Project; newIds: string[] } {
  const source = input.panels.filter((p) => ids.includes(p.id) && !p.drawerId)
  const all = bbox(input.panels)
  const sel = bbox(source)
  if (!all || !sel) return { project: input, newIds: [] }
  const dx = all.max.x + 200 - sel.min.x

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
    return source.length === 1 ? `${name} (kopie)` : name
  }

  const copies = source.map((p) => {
    const c = clonePanel(p)
    c.id = idMap.get(p.id)!
    c.name = rename(p.name)
    c.pos.x += dx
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
