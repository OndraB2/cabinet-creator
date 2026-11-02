import { create } from 'zustand'
import { loadStored, saveStored } from '../storage'
import { newId } from '../model/geometry'
import { isCabinetTemplate, type CabinetTemplate } from '../model/cabinetFile'

const LIBRARY_KEY = 'library'

export interface LibraryItem {
  id: string
  /** When it was saved (ms), newest first in the list. */
  savedAt: number
  cabinet: CabinetTemplate
}

function loadLibrary(): LibraryItem[] {
  try {
    const raw = loadStored(LIBRARY_KEY)
    const items = raw ? JSON.parse(raw) : []
    return Array.isArray(items) ? items.filter((x) => isCabinetTemplate(x?.cabinet)) : []
  } catch {
    return []
  }
}

interface LibraryState {
  items: LibraryItem[]
  add(cabinet: CabinetTemplate): void
  remove(id: string): void
}

/** Cabinets saved for reuse, kept in this browser (files carry them elsewhere). */
export const useLibrary = create<LibraryState>()((set, get) => ({
  items: loadLibrary(),
  add: (cabinet) => set({ items: [{ id: newId('c'), savedAt: Date.now(), cabinet }, ...get().items] }),
  remove: (id) => set({ items: get().items.filter((x) => x.id !== id) }),
}))

useLibrary.subscribe((s, prev) => {
  if (s.items === prev.items) return
  try {
    saveStored(LIBRARY_KEY, JSON.stringify(s.items))
  } catch {
    // Storage blocked or full – the library lasts until the page is closed.
  }
})
