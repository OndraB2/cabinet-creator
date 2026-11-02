import type { Panel, Project } from './types'

export const NAME_SEPARATOR = ' – '

/** All panels joined to `id`, directly or through other panels – one cabinet. */
export function cabinetOf(project: Project, id: string): Panel[] {
  const seen = new Set([id])
  const stack = [id]
  while (stack.length) {
    const cur = stack.pop()!
    for (const j of project.joints) {
      const other = j.over === cur ? j.butt : j.butt === cur ? j.over : null
      if (other && !seen.has(other)) {
        seen.add(other)
        stack.push(other)
      }
    }
  }
  return project.panels.filter((p) => seen.has(p.id) || (p.drawerId && project.drawers.some((d) => d.id === p.drawerId && seen.has(d.left))))
}

const prefixOf = (name: string) => (name.includes(NAME_SEPARATOR) ? name.slice(0, name.indexOf(NAME_SEPARATOR)) : '')

/** The boards of a cabinet one picks as a whole: its carcass, without the drawer parts. */
export const carcassOf = (project: Project, id: string): Panel[] => cabinetOf(project, id).filter((p) => !p.drawerId)

/** The selection is a whole cabinet (all of its carcass boards, nothing else): that carcass. */
export function wholeCabinet(project: Project, selection: string[]): Panel[] | null {
  if (selection.length < 2) return null
  const carcass = carcassOf(project, selection[0])
  const ids = new Set(selection)
  return carcass.length === ids.size && carcass.every((p) => ids.has(p.id)) ? carcass : null
}

/** The cabinet's name prefix ("Skříňka" from "Skříňka – bok levý"): the most common one among its panels. */
export function cabinetPrefix(project: Project, panelId: string): string {
  const counts = new Map<string, number>()
  // Only carcass panels: drawer and door parts carry their own names ("Šuplík 1 – čelo").
  for (const p of cabinetOf(project, panelId)) {
    if (p.drawerId) continue
    const prefix = prefixOf(p.name)
    if (prefix) counts.set(prefix, (counts.get(prefix) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** "Skříňka – police" for a cabinet with a prefix, "Police" without one. */
export function partName(project: Project, panelId: string, part: string): string {
  const prefix = cabinetPrefix(project, panelId)
  return prefix ? `${prefix}${NAME_SEPARATOR}${part}` : capitalize(part)
}

/**
 * A name not used yet. With the default numbering it continues after the highest number in
 * use ("police 1–3" → "police 4"; a bare "police" counts as 1).
 */
export function uniqueName(names: Iterable<string>, base: string, numbered?: (i: number) => string): string {
  const taken = new Set(names)
  if (numbered) {
    if (!taken.has(base)) return base
    for (let i = 2; ; i++) if (!taken.has(numbered(i))) return numbered(i)
  }
  let highest = 0
  for (const name of taken) {
    if (name === base) highest = Math.max(highest, 1)
    else if (name.startsWith(base + ' ')) {
      const n = Number(name.slice(base.length + 1))
      if (Number.isInteger(n) && n > 0) highest = Math.max(highest, n)
    }
  }
  return highest === 0 ? base : `${base} ${highest + 1}`
}

/** `count` names not used yet: "Police", "Police 2", "Police 3", … continuing past taken ones. */
export function uniqueNames(names: Iterable<string>, base: string, count: number): string[] {
  const taken = new Set(names)
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    const name = uniqueName(taken, base)
    taken.add(name)
    out.push(name)
  }
  return out
}

/** Rename a whole cabinet: every panel joined to `panelId` and its drawers get the new prefix. */
export function renameCabinet(project: Project, panelId: string, prefix: string): Project {
  const ids = new Set(cabinetOf(project, panelId).map((p) => p.id))
  const rename = (name: string) => {
    const rest = name.includes(NAME_SEPARATOR) ? name.slice(name.indexOf(NAME_SEPARATOR) + NAME_SEPARATOR.length) : name
    const part = rest[0]?.toLowerCase() + rest.slice(1)
    return prefix ? `${prefix}${NAME_SEPARATOR}${part}` : rest[0]?.toUpperCase() + rest.slice(1)
  }
  const drawerIds = new Set(project.drawers.filter((d) => ids.has(d.left)).map((d) => d.id))
  return {
    ...project,
    panels: project.panels.map((p) => (ids.has(p.id) && !p.drawerId ? { ...p, name: rename(p.name) } : p)),
    drawers: project.drawers.map((d) => (drawerIds.has(d.id) ? { ...d, name: rename(d.name) } : d)),
  }
}

/** The drawer stack or doors whose parts are exactly the selection. */
export function selectedUnit(project: Project, selection: string[]) {
  if (!selection.length) return null
  const first = project.panels.find((p) => p.id === selection[0])
  const drawer = first?.drawerId ? project.drawers.find((d) => d.id === first.drawerId) : undefined
  if (!drawer) return null
  const parts = project.panels.filter((p) => p.drawerId === drawer.id)
  return parts.length === selection.length && parts.every((p) => selection.includes(p.id)) ? drawer : null
}
