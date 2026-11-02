import type { Drawer, EdgeBand, Joint, Material, Panel, Project, Vec3 } from './types'
import { AXES, bbox, clonePanel, newId } from './geometry'
import { NAME_SEPARATOR, cabinetOf, cabinetPrefix, renameCabinet } from './names'
import { groupParts } from './groups'
import { nextOrigin } from './templates'
import { solve } from './joints'
import { tr } from '../i18n'

export const CABINET_KIND = 'kerfmate/cabinet'
/** Cabinets saved while the app was called Cabinet Creator. */
const LEGACY_CABINET_KIND = 'cabinet-creator/cabinet'

/**
 * One cabinet on its own, to keep in the library or a file and insert into any project: its
 * panels moved so the outer corner is at 0, the joints and drawers among them, and the
 * materials and bands they use. Drawer parts are left out – they are rebuilt from the drawers.
 */
export interface CabinetTemplate {
  kind: typeof CABINET_KIND
  name: string
  /** Outer size, for the library list. */
  size: Vec3
  panels: Panel[]
  joints: Joint[]
  drawers: Drawer[]
  materials: Material[]
  bands: EdgeBand[]
}

/** The cabinet the panel belongs to, as a template; with `name`, under that name. */
export function extractCabinet(input: Project, panelId: string, name?: string): CabinetTemplate | string {
  const project = name && name !== cabinetPrefix(input, panelId) ? renameCabinet(input, panelId, name) : input
  const panels = cabinetOf(project, panelId).filter((p) => !p.drawerId)
  const box = bbox(panels)
  if (!box) return tr().library.selectCabinet
  const ids = new Set(panels.map((p) => p.id))
  const drawers = project.drawers.filter((d) => ids.has(d.left))
  const materialIds = new Set([
    ...panels.map((p) => p.materialId),
    ...drawers.flatMap((d) => [d.frontMaterialId, d.boxMaterialId, d.bottomMaterialId]),
  ])
  const bandIds = new Set([
    ...panels.flatMap((p) => Object.values(p.edges)),
    ...drawers.flatMap((d) => [d.frontBandId, d.boxBandId]),
  ])
  return {
    kind: CABINET_KIND,
    // a cabinet without a name prefix goes by its label in the parts list ("Skříňka 1")
    name:
      cabinetPrefix(project, panelId) ||
      groupParts(project).cabinets.find((c) => c.panels.some((p) => p.id === panelId))?.label ||
      panels[0].name,
    size: { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z },
    panels: panels.map((p) => {
      const c = clonePanel(p)
      for (const a of AXES) c.pos[a] -= box.min[a]
      return c
    }),
    joints: project.joints.filter((j) => ids.has(j.over) && ids.has(j.butt)).map((j) => ({ ...j })),
    drawers: drawers.map((d) => ({ ...d, frontHeights: [...d.frontHeights] })),
    materials: project.materials.filter((m) => materialIds.has(m.id)).map((m) => ({ ...m })),
    bands: project.bands.filter((b) => bandIds.has(b.id)).map((b) => ({ ...b })),
  }
}

/** Whether parsed JSON is a cabinet template (from a file). */
export function isCabinetTemplate(data: unknown): data is CabinetTemplate {
  const t = data as CabinetTemplate | null
  return !!t && (t.kind === CABINET_KIND || (t.kind as string) === LEGACY_CABINET_KIND) && Array.isArray(t.panels) && Array.isArray(t.joints) && Array.isArray(t.materials)
}

/**
 * Use the project's own material (or band) where it is the same – same id, or same name and
 * thickness – and add the others, under a new id if theirs is taken. Returns the id mapping.
 */
function mergeById<T extends { id: string; name: string; thickness: number }>(
  existing: T[],
  incoming: T[],
  prefix: string,
): { list: T[]; map: Map<string, string> } {
  const list = [...existing]
  const map = new Map<string, string>()
  for (const item of incoming) {
    const same = (x: T) => x.name === item.name && x.thickness === item.thickness
    const match = list.find((x) => x.id === item.id && same(x)) ?? list.find(same)
    if (match) {
      map.set(item.id, match.id)
      continue
    }
    const id = list.some((x) => x.id === item.id) ? newId(prefix) : item.id
    list.push({ ...item, id })
    map.set(item.id, id)
  }
  return { list, map }
}

const prefixOf = (name: string) => (name.includes(NAME_SEPARATOR) ? name.slice(0, name.indexOf(NAME_SEPARATOR)) : '')

/**
 * Insert a cabinet template: new ids, materials and bands merged into the project's, a name
 * not used yet ("Komoda" → "Komoda 2"), placed like a new carcass (see nextOrigin).
 */
export function insertCabinet(
  input: Project,
  t: CabinetTemplate,
  origin: Vec3 = nextOrigin(input),
): { project: Project; newIds: string[] } {
  const materials = mergeById(input.materials, t.materials, 'm')
  const bands = mergeById(input.bands, t.bands, 'b')
  const material = (id: string) => materials.map.get(id) ?? id
  const band = (id: string | undefined) => (id === undefined ? undefined : (bands.map.get(id) ?? id))

  const idMap = new Map(t.panels.map((p) => [p.id, newId('p')]))
  const panels = t.panels.map((p) => {
    const c = clonePanel(p)
    c.id = idMap.get(p.id)!
    c.materialId = material(p.materialId)
    for (const f of Object.keys(c.edges) as (keyof Panel['edges'])[]) c.edges[f] = band(c.edges[f])
    for (const a of AXES) c.pos[a] += origin[a]
    return c
  })
  const joints = t.joints
    .filter((j) => idMap.has(j.over) && idMap.has(j.butt))
    .map((j) => ({ ...j, id: newId('j'), over: idMap.get(j.over)!, butt: idMap.get(j.butt)! }))
  const drawers = (t.drawers ?? [])
    .filter((d) => [d.left, d.right, d.below, d.above].every((id) => idMap.has(id)))
    .map((d) => ({
      ...d,
      id: newId('d'),
      frontHeights: [...d.frontHeights],
      left: idMap.get(d.left)!,
      right: idMap.get(d.right)!,
      below: idMap.get(d.below)!,
      above: idMap.get(d.above)!,
      frontMaterialId: material(d.frontMaterialId),
      boxMaterialId: material(d.boxMaterialId),
      bottomMaterialId: material(d.bottomMaterialId),
      frontBandId: band(d.frontBandId),
      boxBandId: band(d.boxBandId),
    }))

  let project: Project = {
    ...input,
    materials: materials.list,
    bands: bands.list,
    panels: [...input.panels, ...panels],
    joints: [...input.joints, ...joints],
    drawers: [...input.drawers, ...drawers],
  }
  // A cabinet of that name may be in the project already – named, or labelled so in the parts
  // list ("Skříňka 1" without a name prefix): take the next free one.
  const prefix = panels.map((p) => prefixOf(p.name)).find(Boolean)
  if (prefix && panels.length) {
    const used = new Set([
      ...input.panels.map((p) => prefixOf(p.name)).filter(Boolean),
      ...groupParts(input).cabinets.map((c) => c.label),
    ])
    if (used.has(prefix)) {
      const base = prefix.replace(/ \d+$/, '')
      let n = 2
      while (used.has(`${base} ${n}`)) n++
      project = renameCabinet(project, panels[0].id, `${base} ${n}`)
    }
  }
  return { project: solve(project).project, newIds: panels.map((p) => p.id) }
}
