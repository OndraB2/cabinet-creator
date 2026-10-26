import { create } from 'zustand'
import type { Vec3 } from '../model/types'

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

  select(id: string, additive: boolean): void
  setSelection(ids: string[]): void
  setTab(tab: UiState['tab']): void
  setView(view: ViewPreset): void
  fit(): void
  openDialog(d: Dialog): void
  notify(text: string, kind?: 'error' | 'info'): void
  setDrag(drag: UiState['drag']): void
}

export const useUiStore = create<UiState>()((set, get) => ({
  selection: [],
  tab: 'design',
  view: '3d',
  fitToken: 0,
  dialog: null,
  toast: null,
  drag: null,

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
}))
