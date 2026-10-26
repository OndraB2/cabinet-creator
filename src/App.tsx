import { useEffect } from 'react'
import { Toolbar } from './components/Toolbar'
import { PartsList } from './components/PartsList'
import { PropertiesPanel } from './components/PropertiesPanel'
import { Viewport3D } from './components/Viewport3D'
import { CutListView } from './components/CutListView'
import { Dialogs } from './components/Dialogs'
import { useProjectStore } from './store/projectStore'
import { useUiStore, type ViewPreset } from './store/uiStore'
import { handleResult } from './store/actions'

const VIEWS: { id: ViewPreset; label: string }[] = [
  { id: '3d', label: '3D' },
  { id: 'front', label: 'Zepředu' },
  { id: 'side', label: 'Zboku' },
  { id: 'top', label: 'Shora' },
]

function ViewButtons() {
  const view = useUiStore((s) => s.view)
  const setView = useUiStore((s) => s.setView)
  const fit = useUiStore((s) => s.fit)
  return (
    <div className="view-buttons">
      {VIEWS.map((v) => (
        <button key={v.id} aria-pressed={view === v.id} onClick={() => setView(v.id)}>
          {v.label}
        </button>
      ))}
      <button onClick={fit} title="Zobrazit celý model">
        ⤢
      </button>
    </div>
  )
}

function Toast() {
  const toast = useUiStore((s) => s.toast)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => useUiStore.setState({ toast: null }), 4500)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast) return null
  return (
    <div className={`toast toast--${toast.kind}`} role="status" onClick={() => useUiStore.setState({ toast: null })}>
      {toast.text}
    </div>
  )
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, select, textarea') || useUiStore.getState().dialog) return
      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      const { selection, setSelection } = useUiStore.getState()
      const temporal = useProjectStore.temporal.getState()
      if (ctrl && key === 'z' && !e.shiftKey) temporal.undo()
      else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) temporal.redo()
      else if (ctrl && key === 'd' && selection.length) handleResult(useProjectStore.getState().duplicatePanels(selection))
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length) {
        useProjectStore.getState().deletePanels(selection)
        setSelection([])
      } else if (e.key === 'Escape') setSelection([])
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export default function App() {
  const tab = useUiStore((s) => s.tab)
  useShortcuts()

  return (
    <div className="app">
      <Toolbar />
      {tab === 'design' ? (
        <main className="workspace">
          <PartsList />
          <div className="viewport">
            <Viewport3D />
            <ViewButtons />
          </div>
          <PropertiesPanel />
        </main>
      ) : (
        <main className="workspace workspace--single">
          <CutListView />
        </main>
      )}
      <Dialogs />
      <Toast />
    </div>
  )
}
