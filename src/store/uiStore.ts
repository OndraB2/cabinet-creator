import { create } from 'zustand'
import type { Drawer, Panel, Vec3 } from '../model/types'
import type { ClipItem, InsideKind, PlacePlan, PlacePrefs } from '../model/place'

const HIDDEN_KEY = 'cabinet-creator:hidden'

function loadHidden(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_KEY)
    const ids = raw ? JSON.parse(raw) : []
    return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export type ViewPreset = '3d' | 'front' | 'side' | 'top'
export type Dialog = null | 'carcass' | 'insert' | 'materials' | 'drawer' | 'room'

interface UiState {
  /** Selected panel ids in click order (the first one runs through when joining). */
  selection: string[]
  tab: 'design' | 'cutlist'
  view: ViewPreset
  /** Bumped to ask the camera to re-frame the model. */
  fitToken: number
  dialog: Dialog
  toast: { text: string; kind: 'error' | 'info'; id: number } | null
  /** Live drag preview: panels being moved and the snapped offset. */
  drag: { ids: string[]; delta: Vec3 } | null
  /** Placing shelves/partitions/drawers by pointing into a cabinet. */
  placing: InsideKind | 'drawer' | 'paste' | null
  placePrefs: PlacePrefs
  /** What a click would insert at the current pointer position. */
  placeHover: {
    key: string
    preview: Panel[]
    label: string
    plan?: PlacePlan
    drawer?: Drawer
    /** Where to paste copied parts. */
    pastePoint?: Vec3
  } | null
  /** Shelves/partitions copied for pasting into another cabinet. */
  clipboard: ClipItem[] | null
  /** Drawer stack being created or edited in the drawer dialog. */
  drawerDraft: Drawer | null
  /** Settings of the last created drawers, reused for the next ones. */
  drawerPrefs: Partial<Drawer>
  /** Panels hidden in the 3D view (view state only: they stay in the project and cut list). */
  hidden: string[]

  select(id: string, additive: boolean): void
  setSelection(ids: string[]): void
  setTab(tab: UiState['tab']): void
  setView(view: ViewPreset): void
  fit(): void
  openDialog(d: Dialog): void
  notify(text: string, kind?: 'error' | 'info'): void
  setDrag(drag: UiState['drag']): void
  setPlacing(kind: UiState['placing']): void
  editDrawer(d: Drawer | null): void
  setDrawerPrefs(prefs: Partial<Drawer>): void
  setHidden(ids: string[], hidden: boolean): void
  setClipboard(items: ClipItem[] | null): void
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
  drawerPrefs: {},
  hidden: loadHidden(),
  clipboard: null,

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
    set(placing ? { placing, placeHover: null, selection: [] } : { placing: null, placeHover: null }),
  editDrawer: (d) => set(d ? { drawerDraft: d, dialog: 'drawer' } : { drawerDraft: null, dialog: null }),
  setDrawerPrefs: (drawerPrefs) => set({ drawerPrefs }),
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
  setPlacePrefs: (prefs) => set({ placePrefs: { ...get().placePrefs, ...prefs } }),
  setPlaceHover(hover) {
    if ((hover?.key ?? null) !== (get().placeHover?.key ?? null)) set({ placeHover: hover })
  },
}))

useUiStore.subscribe((s, prev) => {
  if (s.hidden === prev.hidden) return
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(s.hidden))
  } catch {
    // Storage blocked – visibility just isn't remembered.
  }
})
