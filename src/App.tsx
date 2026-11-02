import { useEffect, useMemo } from 'react'
import { CircleAlert, CircleCheck, Maximize2, TriangleAlert } from 'lucide-react'
import { Toolbar } from './components/Toolbar'
import { SelectionBar } from './components/SelectionBar'
import { ic, tip } from './components/ui'
import { PartsList } from './components/PartsList'
import { PropertiesPanel } from './components/PropertiesPanel'
import { Viewport3D } from './components/Viewport3D'
import { ViewportBoundary } from './components/ViewportBoundary'
import { CutListView } from './components/CutListView'
import { Dialogs } from './components/Dialogs'
import { confirmDiscard } from './store/modal'
import { useProjectStore } from './store/projectStore'
import { useUiStore, type ViewPreset } from './store/uiStore'
import { copySelection, startPaste, toggleDuplicate, toggleMove } from './store/actions'
import { NumInput } from './components/NumInput'
import { allUnits, unitOf } from './model/drawers'
import { fmt } from './model/geometry'
import type { Axis } from './model/types'
import { saveProjectFile } from './io/files'
import { useT } from './i18n'

const VIEWS: ViewPreset[] = ['3d', 'front', 'side', 'top']
const PLACE_KEYS = { p: 'shelf', r: 'partition', s: 'drawer', d: 'doors' } as const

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
  const t = useT().view
  return (
    <div className="view-buttons" role="toolbar" aria-label={t.views}>
      {VIEWS.map((v, i) => (
        <button
          key={v}
          aria-pressed={view === v}
          onClick={() => setView(v)}
          data-tip={tip(v === '3d' ? '3D' : t[v], String(i + 1))}
          data-tip-align={i === 0 ? 'start' : undefined}
        >
          {v === '3d' ? '3D' : t[v]}
        </button>
      ))}
      <button className="icon" onClick={fit} aria-label={t.fitTitle} data-tip={tip(t.fitTitle, 'F')}>
        <Maximize2 {...ic} />
      </button>
      <span className="view-buttons__sep" aria-hidden />
      <button
        aria-pressed={textures}
        onClick={() => useUiStore.getState().setTextures(!textures)}
        data-tip={t.texturesTitle}
      >
        {t.textures}
      </button>
      <button
        aria-pressed={showBands}
        onClick={() => useUiStore.getState().setShowBands(!showBands)}
        data-tip={t.bandsTitle}
      >
        {t.bands}
      </button>
      {units.length > 0 && (
        <button
          onClick={() => useUiStore.getState().toggleOpen(anyOpen ? units.filter((u) => opened.includes(u)) : units)}
          data-tip={t.openAllTitle}
        >
          {anyOpen ? t.closeAll : t.openAll}
        </button>
      )}
    </div>
  )
}

function MeasureBar() {
  const measuring = useUiStore((s) => s.measuring)
  const lock = useUiStore((s) => s.measureLock)
  const tapes = useUiStore((s) => s.tapes)
  const { common, measure: t } = useT()
  const ui = useUiStore.getState()
  if (!measuring) return null
  const last = tapes.at(-1)
  return (
    <div className="place-bar">
      <span title={t.title}>
        <strong>{t.label}</strong> {t.hint}
        {last && (
          <>
            {' '}
            · {t.last} <strong className={`axis-${last.axis}`}>{fmt(Math.abs(last.to[last.axis] - last.from[last.axis]))} mm</strong>
          </>
        )}
        <span className="muted"> · {t.freeHint}</span>
      </span>
      <span className="segmented" title={t.axisTitle}>
        <button aria-pressed={lock === null} onClick={() => ui.setMeasureLock(null)}>
          {t.auto}
        </button>
        {(['x', 'y', 'z'] as Axis[]).map((a) => (
          <button key={a} aria-pressed={lock === a} onClick={() => ui.setMeasureLock(lock === a ? null : a)} className={`axis-${a}`}>
            {a.toUpperCase()}
          </button>
        ))}
      </span>
      <button disabled={!tapes.length} onClick={() => ui.clearTapes()}>
        {t.clear}
      </button>
      <button className="primary" onClick={() => ui.setMeasuring(false)}>
        {common.doneEsc}
      </button>
    </div>
  )
}

function DuplicateBar() {
  const duplicating = useUiStore((s) => s.duplicating)
  const lock = useUiStore((s) => s.measureLock)
  const { common, measure, duplicate: t } = useT()
  const ui = useUiStore.getState()
  if (!duplicating) return null
  return (
    <div className="place-bar">
      <span title={t.hint}>
        {duplicating.mode === 'place' ? (
          <>
            <strong>{t.placeLabel}</strong> {duplicating.base ? t.placeTarget : t.placeBase}
          </>
        ) : (
          <>
            <strong>{duplicating.mode === 'move' ? t.moveLabel : t.label}</strong>{' '}
            {duplicating.base ? (duplicating.mode === 'move' ? t.moveTarget : t.pickTarget) : t.pickBase}
          </>
        )}
        <span className="muted"> · {measure.freeHint}</span>
      </span>
      <span className="segmented" title={t.axisTitle}>
        <button aria-pressed={lock === null} onClick={() => ui.setMeasureLock(null)}>
          {t.free}
        </button>
        {(['x', 'y', 'z'] as Axis[]).map((a) => (
          <button key={a} aria-pressed={lock === a} onClick={() => ui.setMeasureLock(lock === a ? null : a)} className={`axis-${a}`}>
            {a.toUpperCase()}
          </button>
        ))}
      </span>
      <button onClick={() => ui.setDuplicating(null)}>{duplicating.mode === 'place' ? t.keepHere : common.cancelEsc}</button>
    </div>
  )
}

function PlaceBar() {
  const placing = useUiStore((s) => s.placing)
  const prefs = useUiStore((s) => s.placePrefs)
  const setPrefs = useUiStore((s) => s.setPlacePrefs)
  const setPlacing = useUiStore((s) => s.setPlacing)
  const bands = useProjectStore((s) => s.project.bands)
  const { common, place: t } = useT()
  if (!placing) return null
  if (placing === 'paste') {
    return (
      <div className="place-bar">
        <span title={t.pasteTitle}>
          <strong>{t.paste}</strong> {t.pasteHint}
        </span>
        <button className="primary" onClick={() => setPlacing(null)}>
          {common.doneEsc}
        </button>
      </div>
    )
  }
  if (placing === 'drawer' || placing === 'doors') {
    return (
      <div className="place-bar">
        {placing === 'drawer' ? (
          <span title={t.drawersTitle}>
            <strong>{t.drawers}</strong> {t.clickCompartment}
          </span>
        ) : (
          <span title={t.doorsTitle}>
            <strong>{t.doors}</strong> {t.clickCabinet}
          </span>
        )}
        <button onClick={() => setPlacing(null)}>{common.cancelEsc}</button>
      </div>
    )
  }
  return (
    <div className="place-bar">
      <span title={t.insideTitle}>
        <strong>{placing === 'shelf' ? t.shelf : t.partition}:</strong> {t.clickCompartment}
      </span>
      <label>
        {common.count}
        <NumInput
          value={prefs.count}
          min={1}
          suffix={common.pcs}
          onCommit={(count) => setPrefs({ count: Math.max(1, Math.floor(count)) })}
        />
      </label>
      <label>
        {t.setback}
        <NumInput value={prefs.setback} min={0} onCommit={(setback) => setPrefs({ setback })} />
      </label>
      <label>
        {t.frontBand}
        <select
          value={prefs.bandId === undefined ? 'inherit' : (prefs.bandId ?? '')}
          onChange={(e) =>
            setPrefs({ bandId: e.target.value === 'inherit' ? undefined : e.target.value || null })
          }
        >
          <option value="inherit">{t.asCarcass}</option>
          <option value="">{common.noBand}</option>
          {bands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <button className="primary" onClick={() => setPlacing(null)}>
        {common.doneEsc}
      </button>
    </div>
  )
}

const TOAST_ICONS = { info: CircleCheck, warn: TriangleAlert, error: CircleAlert }

/** Info and errors go away by themselves; a warning stays until clicked away. */
function Toast() {
  const toast = useUiStore((s) => s.toast)
  useEffect(() => {
    if (!toast || toast.kind === 'warn') return
    const t = setTimeout(() => useUiStore.setState({ toast: null }), 4500)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast) return null
  const Icon = TOAST_ICONS[toast.kind]
  return (
    <div
      className={`toast toast--${toast.kind}`}
      role={toast.kind === 'info' ? 'status' : 'alert'}
      onClick={() => useUiStore.setState({ toast: null })}
    >
      <Icon {...ic} />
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
        // …and in a menu, which closes itself
        if (target?.closest?.('.menu')) return
        if (typing) (target as HTMLElement).blur()
        if (ui.dialog && !confirmDiscard()) {
          e.preventDefault()
          return
        }
        if (ui.dialog === 'drawer') ui.editDrawer(null)
        else if (ui.dialog) ui.openDialog(null)
        else if (ui.duplicating) ui.setDuplicating(null)
        else if (ui.measuring) ui.setMeasuring(false)
        else if (ui.placing) ui.setPlacing(null)
        else if (!typing) {
          ui.setSelection([])
          // a list row keeps focus after a click; drop it so nothing looks selected any more
          if (target?.closest?.('.sidebar')) target.blur()
        }
        e.preventDefault()
        return
      }
      // In a text field the keys belong to the field (typing, its own undo/copy/paste).
      if (typing || ui.dialog) return

      const ctrl = e.ctrlKey || e.metaKey
      const key = letterOf(e)
      const { selection, setSelection } = ui
      const temporal = useProjectStore.temporal.getState()
      if (ctrl && key === 's') saveProjectFile(useProjectStore.getState().project)
      else if (ctrl && key === 'z' && !e.shiftKey) temporal.undo()
      else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) temporal.redo()
      else if (ctrl && key === 'c' && selection.length) copySelection()
      else if (ctrl && key === 'v') startPaste()
      else if (ctrl && key === 'd' && (selection.length || ui.duplicating)) toggleDuplicate()
      else if (key === 'g' && !ctrl && (selection.length || ui.duplicating)) toggleMove()
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length) {
        useProjectStore.getState().deletePanels(selection)
        setSelection([])
      } else if (key === 'm' && !ctrl) ui.setMeasuring(!ui.measuring)
      else if (key === 'k' && !ctrl) ui.openDialog('carcass')
      else if (key === 'l' && !ctrl) ui.openDialog('library')
      else if (key === 'f' && !ctrl) ui.fit()
      else if (/^Digit[1-4]$/.test(e.code) && !ctrl) ui.setView(VIEWS[Number(e.code.slice(5)) - 1])
      else if (key in PLACE_KEYS && !ctrl && !(ui.measuring || ui.duplicating)) {
        const kind = PLACE_KEYS[key as keyof typeof PLACE_KEYS]
        ui.setPlacing(ui.placing === kind ? null : kind)
      }
      else if ((key === 'x' || key === 'y' || key === 'z') && !ctrl && (ui.measuring || ui.duplicating))
        ui.setMeasureLock(ui.measureLock === key ? null : key)
      else if (key === 'o' && !ctrl) toggleOpenSelection()
      else if (key === 'h' && !ctrl && e.shiftKey) ui.showAll()
      else if (key === 'h' && !ctrl && selection.length) ui.setHidden(selection, true)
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
            <ViewportBoundary>
              <Viewport3D />
            </ViewportBoundary>
            <ViewButtons />
            <SelectionBar />
            <PlaceBar />
            <MeasureBar />
            <DuplicateBar />
          </div>
          <PropertiesPanel />
        </main>
      ) : (
        <main className="workspace workspace--single theme-light">
          <CutListView />
        </main>
      )}
      <Dialogs />
      <Toast />
    </div>
  )
}
