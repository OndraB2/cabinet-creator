import { create } from 'zustand'
import type { Panel, Vec3 } from '../model/types'
import type { InsideKind, PlacePlan, PlacePrefs } from '../model/place'

export type ViewPreset = '3d' | 'front' | 'side' | 'top'
export type Dialog = null | 'carcass' | 'insert' | 'materials'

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
  /** Placing shelves/partitions by pointing into a cabinet. */
  placing: InsideKind | null
  placePrefs: PlacePrefs
  /** What a click would insert at the current pointer position. */
  placeHover: { plan: PlacePlan; preview: Panel[]; key: string } | null

  select(id: string, additive: boolean): void
  setSelection(ids: string[]): void
  setTab(tab: UiState['tab']): void
  setView(view: ViewPreset): void
  fit(): void
  openDialog(d: Dialog): void
  notify(text: string, kind?: 'error' | 'info'): void
  setDrag(drag: UiState['drag']): void
  setPlacing(kind: InsideKind | null): void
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
  placePrefs: { setback: 0, bandId: undefined },
  placeHover: null,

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
  setPlacePrefs: (prefs) => set({ placePrefs: { ...get().placePrefs, ...prefs } }),
  setPlaceHover(hover) {
    if ((hover?.key ?? null) !== (get().placeHover?.key ?? null)) set({ placeHover: hover })
  },
}))
