import { create } from 'zustand'
import { loadStored, saveStored } from '../storage'
import { temporal } from 'zundo'
import type { Axis, Drawer, EdgeBand, Joint, Material, Panel, Project, Room, Settings, Vec3 } from '../model/types'
import {
  DEFAULT_MATERIALS,
  DEFAULT_ROOM,
  MATERIALS_ADDED_IN,
  PROJECT_VERSION,
  emptyProject,
  localDefault,
  makePanel,
} from '../model/defaults'
import { joinPanels, solve, swapJoint } from '../model/joints'
import { insertBetween, type InsertOptions } from '../model/insert'
import { createCarcass, nextOrigin, type CarcassOptions } from '../model/templates'
import { centerInRoom, movedProject } from '../model/snapping'
import { capitalize, renameCabinet } from '../model/names'
import { LANGS, messagesFor, tr, useLang, type Lang } from '../i18n'
import { duplicatePanels } from '../model/duplicate'
import { insertCabinet, type CabinetTemplate } from '../model/cabinetFile'
import { resizeCabinet } from '../model/resize'
import { pasteInside, type ClipItem } from '../model/place'
import { AXES, clonePanel, rotatePanel, vec } from '../model/geometry'

const STORAGE_KEY = 'project'

export type NewPanelKind = 'side' | 'horizontal' | 'back'

/** Actions return an error message for the user, or the ids of newly created panels. */
type Result = string | { ids: string[] }

interface ProjectState {
  project: Project
  load(project: Project): void
  newProject(): void
  addPanel(kind: NewPanelKind): Result
  addCarcass(opts: CarcassOptions): Result
  insertBetween(a: string, b: string, opts: InsertOptions): Result
  updatePanel(id: string, change: (p: Panel) => void): void
  /** The same change on several panels, as one undo step. */
  updatePanels(ids: string[], change: (p: Panel) => void): void
  setDimension(id: string, field: 'pos' | 'size', axis: Axis, value: number): void
  resizeCabinet(panelId: string, axis: Axis, size: number): Result
  rotatePanel(id: string, about: Axis): void
  movePanels(ids: string[], delta: Vec3): void
  duplicatePanels(ids: string[], offset?: Vec3): Result
  insertCabinet(cabinet: CabinetTemplate): Result
  deletePanels(ids: string[]): void
  join(first: string, second: string): Result
  swap(a: string, b: string): Result
  updateJoint(id: string, change: Partial<Joint>): void
  deleteJoint(id: string): void
  upsertMaterial(m: Material): void
  deleteMaterial(id: string): Result
  upsertBand(b: EdgeBand): void
  deleteBand(id: string): void
  renameCabinet(panelId: string, prefix: string): void
  paste(point: Vec3, items: ClipItem[]): Result
  saveDrawer(d: Drawer): void
  deleteDrawer(id: string): void
  updateSettings(s: Partial<Settings>): void
  setRoom(room: Room): void
  centerInRoom(ids: string[]): Result
  rename(name: string): void
}

/** Fill in fields that older saved projects may lack. */
export function normalizeProject(raw: Partial<Project>): Project {
  const base = emptyProject()
  const materials = raw.materials?.length ? [...raw.materials] : base.materials
  for (let v = (raw.version ?? 1) + 1; v <= PROJECT_VERSION; v++) {
    for (const id of MATERIALS_ADDED_IN[v] ?? []) {
      const m = DEFAULT_MATERIALS.find((x) => x.id === id)
      if (m && !materials.some((x) => x.id === id)) materials.push(localDefault(m, tr().names.materials))
    }
  }
  return {
    version: PROJECT_VERSION,
    name: raw.name ?? base.name,
    panels: raw.panels ?? [],
    joints: raw.joints ?? [],
    materials,
    bands: raw.bands ?? base.bands,
    drawers: raw.drawers ?? [],
    room: raw.room && {
      ...DEFAULT_ROOM,
      ...raw.room,
      walls: { ...DEFAULT_ROOM.walls, ...raw.room.walls },
      openings: raw.room.openings ?? [],
    },
    settings: { ...base.settings, ...raw.settings },
  }
}

function loadSaved(): Project {
  try {
    const raw = loadStored(STORAGE_KEY)
    if (raw) return normalizeProject(JSON.parse(raw))
  } catch {
    // Storage unavailable or corrupt – start fresh.
  }
  return emptyProject()
}

const ok = (ids: string[] = []): Result => ({ ids })

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set, get) => {
      /** Solve and store a new project state. */
      const commit = (p: Project) => set({ project: solve(p).project })
      const mapPanels = (fn: (p: Panel) => Panel) => {
        const p = get().project
        commit({ ...p, panels: p.panels.map(fn) })
      }

      return {
        // Re-solve on load so generated parts (drawers) follow the current rules.
        project: solve(loadSaved()).project,

        load: (project) => commit(normalizeProject(project)),
        newProject: () => commit(emptyProject()),

        addPanel(kind) {
          const p = get().project
          const mat = p.materials.find((m) => m.thickness >= 10) ?? p.materials[0]
          const t = mat.thickness
          const origin = nextOrigin(p)
          const n = tr().names
          const panel =
            kind === 'side'
              ? makePanel(capitalize(n.side), mat.id, 'x', origin, vec(t, 720, 560), 'y')
              : kind === 'horizontal'
                ? makePanel(capitalize(n.board), mat.id, 'y', origin, vec(600, t, 560), 'x')
                : makePanel(capitalize(n.back), mat.id, 'z', origin, vec(600, 720, t), 'y')
          commit({ ...p, panels: [...p.panels, panel] })
          return ok([panel.id])
        },

        addCarcass(opts) {
          const before = new Set(get().project.panels.map((x) => x.id))
          const r = createCarcass(get().project, opts)
          if (typeof r === 'string') return r
          commit(r)
          return ok(r.panels.filter((x) => !before.has(x.id)).map((x) => x.id))
        },

        insertBetween(a, b, opts) {
          const r = insertBetween(get().project, a, b, opts)
          if (typeof r === 'string') return r
          commit(r.project)
          return ok(r.newIds)
        },

        updatePanel(id, change) {
          mapPanels((p) => {
            if (p.id !== id) return p
            const c = clonePanel(p)
            change(c)
            return c
          })
        },

        updatePanels(ids, change) {
          mapPanels((p) => {
            if (!ids.includes(p.id)) return p
            const c = clonePanel(p)
            change(c)
            return c
          })
        },

        resizeCabinet(panelId, axis, size) {
          const r = resizeCabinet(get().project, panelId, axis, size)
          if (typeof r === 'string') return r
          set({ project: r })
          return ok()
        },

        setDimension(id, field, axis, value) {
          const { joints } = get().project
          const ends = joints.filter((j) => j.butt === id && j.axis === axis).map((j) => j.buttEnd)
          get().updatePanel(id, (p) => {
            // The size shown is already cut back for inset doors; the stored size is before that cut.
            if (field === 'size' && axis === 'z' && p.doorTrim) value += p.doorTrim
            if (field === 'pos') {
              p.pos[axis] = value
            } else if (ends.includes('max') && !ends.includes('min')) {
              // The far end is held by a joint, so grow towards the free end.
              p.pos[axis] = p.pos[axis] + p.size[axis] - value
              p.size[axis] = value
            } else {
              p.size[axis] = value
            }
          })
        },

        rotatePanel(id, about) {
          const p = get().project
          commit({
            ...p,
            panels: p.panels.map((x) => (x.id === id ? rotatePanel(x, about) : x)),
            joints: p.joints.filter((j) => j.over !== id && j.butt !== id),
          })
        },

        movePanels(ids, delta) {
          if (AXES.every((a) => delta[a] === 0)) return
          const movable = get().project.panels.filter((x) => ids.includes(x.id) && !x.drawerId).map((x) => x.id)
          set({ project: movedProject(get().project, movable, delta) })
        },

        insertCabinet(cabinet) {
          const r = insertCabinet(get().project, cabinet)
          set({ project: r.project })
          return ok(r.newIds)
        },

        duplicatePanels(ids, offset) {
          const r = duplicatePanels(get().project, ids, offset)
          set({ project: r.project })
          return ok(r.newIds)
        },

        deletePanels(ids) {
          const p = get().project
          const drawerIds = new Set(p.panels.filter((x) => ids.includes(x.id) && x.drawerId).map((x) => x.drawerId))
          commit({
            ...p,
            panels: p.panels.filter((x) => !ids.includes(x.id)),
            joints: p.joints.filter((j) => !ids.includes(j.over) && !ids.includes(j.butt)),
            drawers: p.drawers.filter((d) => !drawerIds.has(d.id)),
          })
        },

        join(first, second) {
          if (get().project.panels.some((x) => (x.id === first || x.id === second) && x.drawerId))
            return tr().errors.drawerPartsViaDialog
          const r = joinPanels(get().project, first, second)
          if (typeof r === 'string') return r
          commit(r)
          return ok()
        },

        swap(a, b) {
          const r = swapJoint(get().project, a, b)
          if (typeof r === 'string') return r
          commit(r)
          return ok()
        },

        updateJoint(id, change) {
          const p = get().project
          commit({ ...p, joints: p.joints.map((j) => (j.id === id ? { ...j, ...change } : j)) })
        },

        deleteJoint(id) {
          const p = get().project
          commit({ ...p, joints: p.joints.filter((j) => j.id !== id) })
        },

        upsertMaterial(m) {
          const p = get().project
          const exists = p.materials.some((x) => x.id === m.id)
          commit({ ...p, materials: exists ? p.materials.map((x) => (x.id === m.id ? m : x)) : [...p.materials, m] })
        },

        deleteMaterial(id) {
          const p = get().project
          if (p.panels.some((x) => x.materialId === id)) return tr().errors.materialInUse
          if (p.materials.length <= 1) return tr().errors.keepOneMaterial
          commit({ ...p, materials: p.materials.filter((x) => x.id !== id) })
          return ok()
        },

        upsertBand(b) {
          const p = get().project
          const exists = p.bands.some((x) => x.id === b.id)
          commit({ ...p, bands: exists ? p.bands.map((x) => (x.id === b.id ? b : x)) : [...p.bands, b] })
        },

        deleteBand(id) {
          const p = get().project
          commit({
            ...p,
            bands: p.bands.filter((x) => x.id !== id),
            panels: p.panels.map((x) => {
              if (!Object.values(x.edges).includes(id)) return x
              const c = clonePanel(x)
              for (const [face, band] of Object.entries(c.edges)) if (band === id) delete c.edges[face as keyof typeof c.edges]
              return c
            }),
          })
        },

        paste(point, items) {
          const r = pasteInside(get().project, point, items)
          if (typeof r === 'string') return r
          commit(r.project)
          return ok(r.newIds)
        },

        renameCabinet(panelId, prefix) {
          commit(renameCabinet(get().project, panelId, prefix.trim()))
        },

        saveDrawer(d) {
          const p = get().project
          const exists = p.drawers.some((x) => x.id === d.id)
          commit({ ...p, drawers: exists ? p.drawers.map((x) => (x.id === d.id ? d : x)) : [...p.drawers, d] })
        },

        deleteDrawer(id) {
          const p = get().project
          commit({ ...p, drawers: p.drawers.filter((x) => x.id !== id) })
        },

        centerInRoom(ids) {
          const r = centerInRoom(get().project, ids)
          if (typeof r === 'string') return r
          set({ project: r })
          return ok()
        },

        setRoom(room) {
          set({ project: { ...get().project, room } })
        },

        updateSettings(s) {
          const p = get().project
          commit({ ...p, settings: { ...p.settings, ...s } })
        },

        rename(name) {
          set({ project: { ...get().project, name } })
        },
      }
    },
    {
      partialize: (s) => ({ project: s.project }),
      equality: (a, b) => a.project === b.project,
      limit: 200,
    },
  ),
)

let saveTimer: ReturnType<typeof setTimeout> | undefined
useProjectStore.subscribe((s) => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      saveStored(STORAGE_KEY, JSON.stringify(s.project))
    } catch {
      // Storage full or blocked – the project can still be saved to a file.
    }
  }, 300)
})

/** Untouched default names (project, default materials and bands) follow the language. */
function relabelDefaults(fromLang: Lang, lang: Lang) {
  const from = messagesFor(fromLang).names
  const to = messagesFor(lang).names
  const { project } = useProjectStore.getState()
  const relabel = <T extends Material | EdgeBand>(items: T[], old: Record<string, string>, names: Record<string, string>) =>
    items.map((x) => (old[x.id] === x.name && names[x.id] ? { ...x, name: names[x.id] } : x))
  const next = {
    ...project,
    name: project.name === from.newProject ? to.newProject : project.name,
    materials: relabel(project.materials, from.materials, to.materials),
    bands: relabel(project.bands, from.bands, to.bands),
  }
  if (JSON.stringify(next) === JSON.stringify(project)) return
  // Not an edit of the user's: kept out of undo.
  const { pause, resume } = useProjectStore.temporal.getState()
  pause()
  useProjectStore.setState({ project: next })
  resume()
}

// A project saved under another language gets its untouched defaults renamed on load, too.
for (const other of LANGS) if (other !== useLang.getState().lang) relabelDefaults(other, useLang.getState().lang)
useLang.subscribe(({ lang }, before) => relabelDefaults(before.lang, lang))
