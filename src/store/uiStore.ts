import { create } from 'zustand'
import { loadStored, saveStored } from '../storage'
import type { Axis, Drawer, Panel, Vec3 } from '../model/types'
import type { ClipItem, InsideKind, PlacePlan, PlacePrefs } from '../model/place'
import type { Refs } from '../model/drawers'

const HIDDEN_KEY = 'hidden'

function loadHidden(): string[] {
  try {
    const raw = loadStored(HIDDEN_KEY)
    const ids = raw ? JSON.parse(raw) : []
    return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** A finished tape measurement: from `from` along `axis` to `to` (equal in the other axes). */
export interface Tape {
  from: Vec3
  to: Vec3
  axis: Axis
}

export const MAX_TAPES = 12

export type ViewPreset = '3d' | 'front' | 'side' | 'top'
export type Dialog = null | 'carcass' | 'insert' | 'materials' | 'drawer' | 'room' | 'library'

interface UiState {
  /** Selected panel ids in click order (the first one runs through when joining). */
  selection: string[]
  tab: 'design' | 'cutlist'
  view: ViewPreset
  /** Bumped to ask the camera to re-frame the model. */
  fitToken: number
  dialog: Dialog
  toast: { text: string; kind: 'error' | 'warn' | 'info'; id: number } | null
  /** Live drag preview: panels being moved and the snapped offset. */
  drag: { ids: string[]; delta: Vec3 } | null
  /** Placing shelves/partitions/drawers by pointing into a cabinet. */
  placing: InsideKind | 'drawer' | 'doors' | 'paste' | null
  placePrefs: PlacePrefs
  /** What a click would insert at the current pointer position. */
  placeHover: {
    key: string
    /** The compartment pointed at (doors may cover more than it). */
    pick?: Refs
    preview: Panel[]
    label: string
    plan?: PlacePlan
    drawer?: Drawer
    /** Where to paste copied parts. */
    pastePoint?: Vec3
  } | null
  /** Drawers and door leaves shown open (units, see unitOf). View state only. */
  opened: string[]
  /** Shelves/partitions copied for pasting into another cabinet. */
  clipboard: ClipItem[] | null
  /** Drawer stack (or doors) being created or edited in the drawer dialog. */
  drawerDraft: Drawer | null
  /** The compartment that was clicked when creating doors, to switch between it and the whole cabinet. */
  drawerPick: Refs | null
  /** Settings of the last created drawers / doors, reused for the next ones. */
  drawerPrefs: Partial<Drawer>
  doorPrefs: Partial<Drawer>
  /** Panels hidden in the 3D view (view state only: they stay in the project and cut list). */
  hidden: string[]
  /** Tape measure tool: axis locked with X/Y/Z (null = automatic) and the finished measurements. */
  measuring: boolean
  /** Wood and stone textures on the boards (off = flat colours, clearer for work). */
  textures: boolean
  /** Edge band strips in the view; off = the boards alone, still at their finished size with the bands. */
  showBands: boolean
  /** Axis lock of the tape measure and of duplicating (null = automatic / free). */
  measureLock: Axis | null
  tapes: Tape[]
  /**
   * Copying or moving panels with a base point: the panels and the point picked on them (null =
   * not yet). 'place' moves a cabinet just inserted from the library.
   */
  duplicating: { ids: string[]; base: Vec3 | null; mode: 'copy' | 'move' | 'place' } | null

  select(id: string, additive: boolean): void
  setSelection(ids: string[]): void
  setTab(tab: UiState['tab']): void
  setView(view: ViewPreset): void
  fit(): void
  openDialog(d: Dialog): void
  notify(text: string, kind?: 'error' | 'warn' | 'info'): void
  setDrag(drag: UiState['drag']): void
  setPlacing(kind: UiState['placing']): void
  setMeasuring(on: boolean): void
  setDuplicating(d: UiState['duplicating']): void
  setTextures(on: boolean): void
  setShowBands(on: boolean): void
  setMeasureLock(axis: Axis | null): void
  addTape(tape: Tape): void
  clearTapes(): void
  editDrawer(d: Drawer | null, pick?: Refs): void
  setDrawerPrefs(prefs: Partial<Drawer>): void
  setDoorPrefs(prefs: Partial<Drawer>): void
  setHidden(ids: string[], hidden: boolean): void
  setClipboard(items: ClipItem[] | null): void
  /** Open the units if any of them is closed, else close them all. */
  toggleOpen(units: string[]): void
  showAll(): void
  setPlacePrefs(prefs: Partial<PlacePrefs>): void
  setPlaceHover(hover: UiState['placeHover']): void
}

export const useUiStore = create<UiState>()((set, get) => ({
  selection: [],
  tab: 'design',
  view: '3d',
  fitToken: 0,
  dialog: null,
  toast: null,
  drag: null,
  placing: null,
  placePrefs: { count: 1, setback: 0, bandId: undefined },
  placeHover: null,
  drawerDraft: null,
  drawerPick: null,
  drawerPrefs: {},
  doorPrefs: {},
  hidden: loadHidden(),
  measuring: false,
  textures: true,
  showBands: true,
  measureLock: null,
  tapes: [],
  duplicating: null,
  clipboard: null,
  opened: [],

  select(id, additive) {
    const sel = get().selection
    if (!additive) set({ selection: [id] })
    else set({ selection: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id] })
  },
  setSelection: (ids) => set({ selection: ids }),
  setTab: (tab) => set({ tab }),
  setView: (view) => set({ view, fitToken: get().fitToken + 1 }),
  fit: () => set({ fitToken: get().fitToken + 1 }),
  openDialog: (dialog) => set({ dialog }),
  notify: (text, kind = 'error') => set({ toast: { text, kind, id: Date.now() } }),
  setDrag: (drag) => set({ drag }),
  setPlacing: (placing) =>
    set(
      placing
        ? { placing, placeHover: null, selection: [], measuring: false, tapes: [], duplicating: null }
        : { placing: null, placeHover: null },
    ),
  setMeasuring: (on) =>
    set(
      on
        ? { measuring: true, placing: null, placeHover: null, selection: [], duplicating: null }
        : { measuring: false, measureLock: null, tapes: [] },
    ),
  setDuplicating: (duplicating) =>
    set(
      duplicating && !get().duplicating
        ? { duplicating, measureLock: null, placing: null, placeHover: null, measuring: false, tapes: [] }
        : { duplicating },
    ),
  setMeasureLock: (measureLock) => set({ measureLock }),
  setTextures: (textures) => set({ textures }),
  setShowBands: (showBands) => set({ showBands }),
  // the oldest go first: the labels are a fixed set of slots (see the tape measure view)
  addTape: (tape) => set({ tapes: [...get().tapes, tape].slice(-MAX_TAPES) }),
  clearTapes: () => set({ tapes: [] }),
  editDrawer: (d, pick) =>
    set(d ? { drawerDraft: d, drawerPick: pick ?? null, dialog: 'drawer' } : { drawerDraft: null, drawerPick: null, dialog: null }),
  setDrawerPrefs: (drawerPrefs) => set({ drawerPrefs }),
  setDoorPrefs: (doorPrefs) => set({ doorPrefs }),
  setHidden(ids, hide) {
    const hidden = new Set(get().hidden)
    for (const id of ids) {
      if (hide) hidden.add(id)
      else hidden.delete(id)
    }
    // Hidden panels cannot be picked in the view, so they leave the selection.
    set({ hidden: [...hidden], selection: hide ? get().selection.filter((id) => !hidden.has(id)) : get().selection })
  },
  showAll: () => set({ hidden: [] }),
  setClipboard: (clipboard) => set({ clipboard }),
  toggleOpen(units) {
    const opened = new Set(get().opened)
    const open = units.some((u) => !opened.has(u))
    for (const u of units) {
      if (open) opened.add(u)
      else opened.delete(u)
    }
    set({ opened: [...opened] })
  },
  setPlacePrefs: (prefs) => set({ placePrefs: { ...get().placePrefs, ...prefs } }),
  setPlaceHover(hover) {
    if ((hover?.key ?? null) !== (get().placeHover?.key ?? null)) set({ placeHover: hover })
  },
}))

useUiStore.subscribe((s, prev) => {
  if (s.hidden === prev.hidden) return
  try {
    saveStored(HIDDEN_KEY, JSON.stringify(s.hidden))
  } catch {
    // Storage blocked – visibility just isn't remembered.
  }
})
