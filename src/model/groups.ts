import type { Drawer, Panel, Project, Vec3 } from './types'
import { bbox } from './geometry'
import { NAME_SEPARATOR, cabinetOf, cabinetPrefix, capitalize } from './names'
import { tr } from '../i18n'

export interface DrawerGroup {
  drawer: Drawer
  panels: Panel[]
}

export interface CabinetGroup {
  /** Stable key for UI state: id of the cabinet's first panel. */
  key: string
  label: string
  /** Name prefix of the cabinet's parts ('' if none), stripped when listing them. */
  prefix: string
  panels: Panel[]
  drawers: DrawerGroup[]
  size: Vec3 | null
}

export interface PartGroups {
  cabinets: CabinetGroup[]
  /** Panels not joined to anything. */
  loose: Panel[]
}

/** Group the parts list by cabinet (panels connected through joints) with their drawers. */
export function groupParts(project: Project): PartGroups {
  const seen = new Set<string>()
  const cabinets: CabinetGroup[] = []
  const loose: Panel[] = []
  let unnamed = 0

  for (const p of project.panels) {
    if (p.drawerId || seen.has(p.id)) continue
    const members = cabinetOf(project, p.id)
    for (const m of members) seen.add(m.id)
    const panels = members.filter((m) => !m.drawerId)
    const drawers = project.drawers
      .filter((d) => panels.some((m) => m.id === d.left))
      .map((drawer) => ({ drawer, panels: members.filter((m) => m.drawerId === drawer.id) }))
    if (panels.length === 1 && drawers.length === 0) {
      loose.push(p)
      continue
    }
    const prefix = cabinetPrefix(project, p.id)
    // Carcass size, without drawer fronts standing proud of it.
    const box = bbox(panels)
    cabinets.push({
      key: p.id,
      label: prefix || tr().names.cabinetN(++unnamed),
      prefix,
      panels,
      drawers,
      size: box && { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z },
    })
  }
  return { cabinets, loose }
}

/** A part's name inside its cabinet group: without the cabinet prefix, capitalised. */
export function shortName(name: string, prefix: string): string {
  const rest = prefix && name.startsWith(prefix + NAME_SEPARATOR) ? name.slice(prefix.length + NAME_SEPARATOR.length) : name
  return rest ? capitalize(rest) : name
}

/**
 * A drawer part inside its drawer group: "Komoda – šuplík 2 – čelo" → "2. čelo";
 * door leaves: "Komoda – dvířka 2" → "Křídlo 2", a single leaf → "Dvířka".
 */
export function drawerPartName(name: string, drawerName: string): string {
  if (!name.startsWith(drawerName)) return name
  const rest = name.slice(drawerName.length) // " 2 – čelo", " – čelo", " 2" or ""
  if (rest === '') return capitalize(tr().names.doors)
  const leaf = /^ (\d+)$/.exec(rest)
  if (leaf) return tr().names.leaf(Number(leaf[1]))
  const m = /^ (\d+)( – .*)$/.exec(rest)
  const role = (m ? m[2] : rest).replace(/^ – /, '')
  return m ? `${m[1]}. ${role}` : capitalize(role)
}
