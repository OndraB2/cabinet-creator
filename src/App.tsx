import { useEffect, useMemo } from 'react'
import { Toolbar } from './components/Toolbar'
import { PartsList } from './components/PartsList'
import { PropertiesPanel } from './components/PropertiesPanel'
import { Viewport3D } from './components/Viewport3D'
import { CutListView } from './components/CutListView'
import { Dialogs } from './components/Dialogs'
import { useProjectStore } from './store/projectStore'
import { useUiStore, type ViewPreset } from './store/uiStore'
import { copySelection, handleResult, startPaste } from './store/actions'
import { NumInput } from './components/NumInput'
import { allUnits, unitOf } from './model/drawers'
import { AXIS_COLOR } from './model/measure'
import { fmt } from './model/geometry'
import type { Axis } from './model/types'

const VIEWS: { id: ViewPreset; label: string }[] = [
  { id: '3d', label: '3D' },
  { id: 'front', label: 'Zepředu' },
  { id: 'side', label: 'Zboku' },
  { id: 'top', label: 'Shora' },
]

/** Open/close the selected drawers and doors, or all of them when none is selected. */
function toggleOpenSelection() {
  const ui = useUiStore.getState()
  const project = useProjectStore.getState().project
  const selected = ui.selection.map(unitOf).filter((u): u is string => !!u)
  ui.toggleOpen(selected.length ? [...new Set(selected)] : allUnits(project))
}

function ViewButtons() {
  const project = useProjectStore((s) => s.project)
  const units = useMemo(() => allUnits(project), [project])
  const opened = useUiStore((s) => s.opened)
  const anyOpen = units.some((u) => opened.includes(u))
  const view = useUiStore((s) => s.view)
  const setView = useUiStore((s) => s.setView)
  const fit = useUiStore((s) => s.fit)
  const textures = useUiStore((s) => s.textures)
  const showBands = useUiStore((s) => s.showBands)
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
      <button
        aria-pressed={textures}
        onClick={() => useUiStore.getState().setTextures(!textures)}
        title="Dřevo a kámen podle dekoru (vypnuto = jen barvy)"
      >
        Textury
      </button>
      <button
        aria-pressed={showBands}
        onClick={() => useUiStore.getState().setShowBands(!showBands)}
        title="Zobrazí nebo skryje hrany; díly zůstanou v hotovém rozměru včetně hran"
      >
        Hrany
      </button>
      {units.length > 0 && (
        <button
          onClick={() => useUiStore.getState().toggleOpen(anyOpen ? units.filter((u) => opened.includes(u)) : units)}
          title="Otevře nebo zavře všechna dvířka a šuplíky (O = jen vybrané)"
        >
          {anyOpen ? 'Zavřít vše' : 'Otevřít vše'}
        </button>
      )}
    </div>
  )
}

function MeasureBar() {
  const measuring = useUiStore((s) => s.measuring)
  const lock = useUiStore((s) => s.measureLock)
  const tapes = useUiStore((s) => s.tapes)
  const ui = useUiStore.getState()
  if (!measuring) return null
  const last = tapes.at(-1)
  return (
    <div className="place-bar">
      <span title="Body se přichytí ke stěnám desek (a místnosti). Měří se jen podél jedné osy; pravé tlačítko zruší rozměřený začátek.">
        <strong>Metr:</strong> klikni na začátek a konec
        {last && (
          <>
            {' '}
            · poslední <strong style={{ color: AXIS_COLOR[last.axis] }}>{fmt(Math.abs(last.to[last.axis] - last.from[last.axis]))} mm</strong>
          </>
        )}
      </span>
      <span className="segmented" title="Osa měření (klávesy X / Y / Z, znovu = automaticky)">
        <button aria-pressed={lock === null} onClick={() => ui.setMeasureLock(null)}>
          Auto
        </button>
        {(['x', 'y', 'z'] as Axis[]).map((a) => (
          <button key={a} aria-pressed={lock === a} onClick={() => ui.setMeasureLock(lock === a ? null : a)} style={{ color: AXIS_COLOR[a] }}>
            {a.toUpperCase()}
          </button>
        ))}
      </span>
      <button disabled={!tapes.length} onClick={() => ui.clearTapes()}>
        Smazat míry
      </button>
      <button className="primary" onClick={() => ui.setMeasuring(false)}>
        Hotovo (Esc)
      </button>
    </div>
  )
}

function PlaceBar() {
  const placing = useUiStore((s) => s.placing)
  const prefs = useUiStore((s) => s.placePrefs)
  const setPrefs = useUiStore((s) => s.setPlacePrefs)
  const setPlacing = useUiStore((s) => s.setPlacing)
  const bands = useProjectStore((s) => s.project.bands)
  if (!placing) return null
  if (placing === 'paste') {
    return (
      <div className="place-bar">
        <span title="Police si zachovají výšku ode dna skříně, příčky vzdálenost od levého boku; šířka se přizpůsobí.">
          <strong>Vložit:</strong> klikni do skříně, kam díly vložit
        </span>
        <button className="primary" onClick={() => setPlacing(null)}>
          Hotovo (Esc)
        </button>
      </div>
    )
  }
  if (placing === 'drawer' || placing === 'doors') {
    return (
      <div className="place-bar">
        {placing === 'drawer' ? (
          <span title="Šuplíky vyplní přihrádku; počet, výsuvy, čela a dno nastavíš v dialogu.">
            <strong>+ Šuplíky:</strong> klikni do přihrádky
          </span>
        ) : (
          <span title="Dvířka zakryjí celou skříň (u skříně se šuplíky jen přihrádku); upravíš v dialogu.">
            <strong>+ Dvířka:</strong> klikni do skříně
          </span>
        )}
        <button onClick={() => setPlacing(null)}>Zrušit (Esc)</button>
      </div>
    )
  }
  return (
    <div className="place-bar">
      <span title="Rozměr se vezme z přihrádky, díly se rozmístí rovnoměrně ve volném místě.">
        <strong>{placing === 'shelf' ? '+ Police' : '+ Příčka'}:</strong> klikni do přihrádky
      </span>
      <label>
        Počet
        <NumInput
          value={prefs.count}
          min={1}
          suffix="ks"
          onCommit={(count) => setPrefs({ count: Math.max(1, Math.floor(count)) })}
        />
      </label>
      <label>
        Zkrátit vpředu o
        <NumInput value={prefs.setback} min={0} onCommit={(setback) => setPrefs({ setback })} />
      </label>
      <label>
        Přední hrana
        <select
          value={prefs.bandId === undefined ? 'inherit' : (prefs.bandId ?? '')}
          onChange={(e) =>
            setPrefs({ bandId: e.target.value === 'inherit' ? undefined : e.target.value || null })
          }
        >
          <option value="inherit">jako korpus</option>
          <option value="">bez hrany</option>
          {bands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <button className="primary" onClick={() => setPlacing(null)}>
        Hotovo (Esc)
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

/**
 * Letter of a key press. Uses the typed character, or the physical key when the layout gives
 * something else (e.g. a non-Latin layout) so shortcuts work on any keyboard.
 */
function letterOf(e: KeyboardEvent): string {
  const key = e.key.toLowerCase()
  if (/^[a-z]$/.test(key)) return key
  return /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : key
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUiStore.getState()
      const target = e.target as HTMLElement | null
      const typing = !!target?.closest?.('input, select, textarea')

      // Escape always works: leave the field, close the dialog, stop placing, clear the selection.
      if (e.key === 'Escape') {
        // …except in an open suggestion list, where it only closes the list
        if (target?.getAttribute('aria-expanded') === 'true') return
        if (typing) (target as HTMLElement).blur()
        if (ui.dialog === 'drawer') ui.editDrawer(null)
        else if (ui.dialog) ui.openDialog(null)
        else if (ui.measuring) ui.setMeasuring(false)
        else if (ui.placing) ui.setPlacing(null)
        else if (!typing) ui.setSelection([])
        e.preventDefault()
        return
      }
      // In a text field the keys belong to the field (typing, its own undo/copy/paste).
      if (typing || ui.dialog) return

      const ctrl = e.ctrlKey || e.metaKey
      const key = letterOf(e)
      const { selection, setSelection } = ui
      const temporal = useProjectStore.temporal.getState()
      if (ctrl && key === 'z' && !e.shiftKey) temporal.undo()
      else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) temporal.redo()
      else if (ctrl && key === 'c' && selection.length) copySelection()
      else if (ctrl && key === 'v') startPaste()
      else if (ctrl && key === 'd' && selection.length) handleResult(useProjectStore.getState().duplicatePanels(selection))
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length) {
        useProjectStore.getState().deletePanels(selection)
        setSelection([])
      } else if (key === 'm' && !ctrl) ui.setMeasuring(!ui.measuring)
      else if ((key === 'x' || key === 'y' || key === 'z') && !ctrl && ui.measuring)
        ui.setMeasureLock(ui.measureLock === key ? null : key)
      else if (key === 'o' && !ctrl) toggleOpenSelection()
      else if (key === 'h' && !ctrl && selection.length) ui.setHidden(selection, true)
      else if (key === 'h' && !ctrl && e.shiftKey) ui.showAll()
      else return
      e.preventDefault()
    }
    // Capture phase: runs before anything on the page can stop the event.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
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
            <PlaceBar />
            <MeasureBar />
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
