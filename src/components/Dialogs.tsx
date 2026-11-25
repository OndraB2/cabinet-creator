import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import type { Axis, Drawer, EdgeBand, Material, Room, RoomOpening, RoomWall } from '../model/types'
import {
  DEFAULT_SIDE_INSET,
  RUNNER_DEFAULTS,
  RUNNER_LENGTHS,
  bottomRaiseOf,
  buildDrawer,
  cabinetSpan,
  sameRefs,
} from '../model/drawers'
import { buildCutList } from '../model/cutlist'
import { DEFAULT_CARCASS, type CarcassOptions } from '../model/templates'
import { DEFAULT_ROOM } from '../model/defaults'
import { openingProblem } from '../model/room'
import type { InsertOptions } from '../model/insert'
import { fmt, newId, otherAxis } from '../model/geometry'
import { capitalize, partName, uniqueNames } from '../model/names'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { handleResult } from '../store/actions'
import { NumInput } from './NumInput'
import { CatalogCodeInput } from './CatalogCodeInput'
import { DEMOS } from '../features'
import { DrawerPreview } from './DrawerSection'
import { CabinetPreview } from './CabinetPreview'
import { CarcassPreview, type CarcassKey } from './Carcass3D'
import { ColorInput } from './ColorInput'
import { drawerSection, type SectionKey } from '../model/drawerSection'
import { RUNNER_PRESETS, applyPreset, matchPreset } from '../model/runners'
import { LOOKS, decorLook, lookOf, type Look } from '../model/decor'
import { locale, useT } from '../i18n'
import { confirmDiscard, setModalDirty } from '../store/modal'
import { useLibrary } from '../store/library'
import { extractCabinet } from '../model/cabinetFile'
import { readCabinetFile, saveCabinetFile } from '../io/files'

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea, [tabindex]:not([tabindex="-1"])'

function Modal({
  title,
  children,
  onClose,
  wide = false,
  live = false,
  className,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  /** Room for wider tables. */
  wide?: boolean
  /** Changes apply right away (nothing to lose on closing, Enter doesn't close it). */
  live?: boolean
  className?: string
}) {
  const t = useT().common
  const ref = useRef<HTMLDivElement>(null)
  const requestClose = () => confirmDiscard() && onClose()

  useEffect(() => {
    setModalDirty(false)
    const before = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input:not([type="checkbox"]), select, button.primary')?.focus()
    return () => {
      setModalDirty(false)
      before?.focus?.()
    }
  }, [])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div
        ref={ref}
        className={['modal', wide && 'modal--wide', className].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onChangeCapture={() => {
          if (!live) setModalDirty(true)
        }}
        onKeyDown={(e) => {
          const target = e.target as HTMLElement
          // Tab stays inside the dialog.
          if (e.key === 'Tab') {
            const items = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
            const first = items[0]
            const last = items.at(-1)
            if (e.shiftKey && document.activeElement === first) {
              last?.focus()
              e.preventDefault()
            } else if (!e.shiftKey && document.activeElement === last) {
              first?.focus()
              e.preventDefault()
            }
          }
          // Enter in a field confirms the dialog, like its main button; open suggestion lists keep it.
          if (
            e.key === 'Enter' &&
            !live &&
            target.tagName === 'INPUT' &&
            (target as HTMLInputElement).type !== 'checkbox' &&
            target.getAttribute('aria-expanded') !== 'true'
          ) {
            const main = ref.current?.querySelector<HTMLButtonElement>('.modal__actions button.primary:not(:disabled)')
            if (!main) return
            e.preventDefault()
            // Leaving the field commits its value first; the click runs once that has rendered.
            target.blur()
            setTimeout(() => main.click())
          }
        }}
      >
        <div className="modal__head">
          <h2>{title}</h2>
          <button className="icon" onClick={requestClose} aria-label={t.close}>
            <X size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function MaterialSelect({
  value,
  onChange,
  materials,
}: {
  value: string
  onChange: (v: string) => void
  materials: Material[]
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {materials.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  )
}

function BandSelect({ value, onChange, bands }: { value?: string; onChange: (v?: string) => void; bands: EdgeBand[] }) {
  const t = useT().common
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{t.noBand}</option>
      {bands.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </select>
  )
}

let lastCarcass: CarcassOptions = DEFAULT_CARCASS

function CarcassDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const [o, setO] = useState<CarcassOptions>(() => ({
    ...DEFAULT_CARCASS,
    ...lastCarcass,
    materialId: project.materials.some((m) => m.id === lastCarcass.materialId)
      ? lastCarcass.materialId
      : project.materials[0].id,
    backMaterialId: project.materials.some((m) => m.id === lastCarcass.backMaterialId)
      ? lastCarcass.backMaterialId
      : project.materials[0].id,
    frontBandId: project.bands.some((b) => b.id === lastCarcass.frontBandId) ? lastCarcass.frontBandId : undefined,
  }))
  const set = (change: Partial<CarcassOptions>) => setO({ ...o, ...change })
  const { common, carcass: t } = useT()
  // a field and its dimension or parts in the preview light up together: the one pointed at,
  // else the one being typed into
  const [hovered, setHovered] = useState<CarcassKey | null>(null)
  const [focused, setFocused] = useState<CarcassKey | null>(null)
  const focus = hovered ?? focused
  const link = (key: CarcassKey) => ({
    className: focus === key ? 'field field--linked' : 'field',
    onFocus: () => setFocused(key),
    onBlur: () => setFocused(null),
    onMouseEnter: () => setHovered(key),
    onMouseLeave: () => setHovered(null),
  })

  const submit = () => {
    if (handleResult(useProjectStore.getState().addCarcass(o))) {
      lastCarcass = o
      useUiStore.getState().fit()
      onClose()
    }
  }

  return (
    <Modal title={t.title} onClose={onClose} className="modal--drawer">
      <div className="drawer-layout">
        <div className="form">
          <label className="field">
            <span>{t.prefix}</span>
            <input value={o.name} placeholder={t.prefixPlaceholder} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <div className="form__row3">
            <label {...link('width')}>
              <span>{common.width}</span>
              <NumInput value={o.width} min={50} onCommit={(width) => set({ width })} />
            </label>
            <label {...link('height')}>
              <span>{common.height}</span>
              <NumInput value={o.height} min={50} onCommit={(height) => set({ height })} />
            </label>
            <label {...link('depth')}>
              <span>{common.depth}</span>
              <NumInput value={o.depth} min={50} onCommit={(depth) => set({ depth })} />
            </label>
          </div>
          <p className="hint">{t.outerSize}</p>
          <label {...link('material')}>
            <span>{t.material}</span>
            <MaterialSelect
              value={o.materialId}
              onChange={(materialId) => set({ materialId })}
              materials={project.materials}
            />
          </label>
          <div className="form__row2">
            <label {...link('bottom')}>
              <span>{t.bottom}</span>
              <select value={o.bottom} onChange={(e) => set({ bottom: e.target.value as CarcassOptions['bottom'] })}>
                <option value="between">{t.between}</option>
                <option value="over">{t.bottomOver}</option>
              </select>
            </label>
            <label {...link('top')}>
              <span>{t.top}</span>
              <select value={o.top} onChange={(e) => set({ top: e.target.value as CarcassOptions['top'] })}>
                <option value="between">{t.between}</option>
                <option value="over">{t.topOver}</option>
                <option value="none">{t.noTop}</option>
              </select>
            </label>
          </div>
          <div className="form__row2">
            <label {...link('back')}>
              <span>{t.back}</span>
              <select value={o.back} onChange={(e) => set({ back: e.target.value as CarcassOptions['back'] })}>
                <option value="overlay">{t.backOverlay}</option>
                <option value="inset">{t.backInset}</option>
                <option value="none">{t.noBack}</option>
              </select>
            </label>
            <label {...link('backMaterial')}>
              <span>{t.backMaterial}</span>
              <MaterialSelect
                value={o.backMaterialId}
                onChange={(backMaterialId) => set({ backMaterialId })}
                materials={project.materials}
              />
            </label>
          </div>
          {o.back === 'overlay' && (
            <label {...link('backInset')}>
              <span>{t.backSmaller}</span>
              <NumInput value={o.backInset} min={0} onCommit={(backInset) => set({ backInset })} />
            </label>
          )}
          <div className="form__row2">
            <label {...link('shelves')}>
              <span>{t.shelves}</span>
              <NumInput
                value={o.shelves}
                min={0}
                suffix={common.pcs}
                onCommit={(shelves) => set({ shelves: Math.floor(shelves) })}
              />
            </label>
            <label {...link('shelfSetback')}>
              <span>{t.shelfSetback}</span>
              <NumInput value={o.shelfSetback} min={0} onCommit={(shelfSetback) => set({ shelfSetback })} />
            </label>
          </div>
          <label {...link('frontBand')}>
            <span>{t.frontBand}</span>
            <BandSelect value={o.frontBandId} onChange={(frontBandId) => set({ frontBandId })} bands={project.bands} />
          </label>
        </div>
        <CarcassPreview options={o} focus={focus} onFocus={setHovered} />
      </div>
      <div className="modal__actions">
        <button onClick={onClose}>{common.cancel}</button>
        <button className="primary" onClick={submit}>
          {t.create}
        </button>
      </div>
    </Modal>
  )
}

const KINDS: { axis: Axis; key: 'shelf' | 'partition' | 'back' }[] = [
  { axis: 'y', key: 'shelf' },
  { axis: 'x', key: 'partition' },
  { axis: 'z', key: 'back' },
]

function InsertDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const [a, b] = selection.map((id) => project.panels.find((p) => p.id === id))
  const ax = a?.thicknessAxis
  const kinds = KINDS.filter((k) => k.axis !== ax)
  const [kind, setKind] = useState(kinds[0])
  const [o, setO] = useState<Omit<InsertOptions, 'thicknessAxis' | 'name'>>({
    materialId: a?.materialId ?? project.materials[0].id,
    count: 1,
    placement: 'even',
    setbackStart: 0,
    setbackEnd: 0,
    frontBandId: a?.edges['z+'],
  })
  const { common, names, insert: t } = useT()
  const defaultName = (k: (typeof KINDS)[number]) =>
    a ? partName(project, a.id, names[k.key]) : capitalize(names[k.key])
  const [name, setName] = useState(() => defaultName(kinds[0]))
  const set = (change: Partial<typeof o>) => setO({ ...o, ...change })

  if (!a || !b || a.thicknessAxis !== b.thicknessAxis) {
    return (
      <Modal title={t.title} onClose={onClose}>
        <p>{t.pickTwo}</p>
        <div className="modal__actions">
          <button onClick={onClose}>{common.close}</button>
        </div>
      </Modal>
    )
  }

  const R = otherAxis(ax!, kind.axis)
  const [startName, endName] = t.ends[R]
  const submit = () => {
    // "Police", "Police 2", … continuing after the shelves the project already has.
    const names = uniqueNames(
      project.panels.map((p) => p.name),
      name,
      o.count,
    )
    const r = useProjectStore.getState().insertBetween(a.id, b.id, { ...o, name, names, thicknessAxis: kind.axis })
    if (handleResult(r)) onClose()
  }

  return (
    <Modal title={t.titleBetween(a.name, b.name)} onClose={onClose}>
      <div className="form">
        <div className="segmented segmented--wide">
          {kinds.map((k) => (
            <button
              key={k.axis}
              aria-pressed={k === kind}
              onClick={() => {
                setKind(k)
                setName(defaultName(k))
                if (k.axis === 'z') set({ placement: 'start', frontBandId: undefined })
              }}
            >
              {t[k.key]}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{common.name}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>{common.material}</span>
          <MaterialSelect
            value={o.materialId}
            onChange={(materialId) => set({ materialId })}
            materials={project.materials}
          />
        </label>
        <div className="form__row2">
          <label className="field">
            <span>{common.count}</span>
            <NumInput value={o.count} min={1} suffix={common.pcs} onCommit={(count) => set({ count: Math.floor(count) })} />
          </label>
          <label className="field">
            <span>{t.placement}</span>
            <select
              value={o.placement}
              onChange={(e) => set({ placement: e.target.value as InsertOptions['placement'] })}
            >
              <option value="even">{t.even}</option>
              <option value="start">{t.ends[kind.axis][0]}</option>
              <option value="end">{t.ends[kind.axis][1]}</option>
            </select>
          </label>
        </div>
        <div className="form__row2">
          <label className="field">
            <span>{t.setback(startName)}</span>
            <NumInput value={o.setbackStart} min={0} onCommit={(setbackStart) => set({ setbackStart })} />
          </label>
          <label className="field">
            <span>{t.setback(endName)}</span>
            <NumInput value={o.setbackEnd} min={0} onCommit={(setbackEnd) => set({ setbackEnd })} />
          </label>
        </div>
        {kind.axis !== 'z' && (
          <label className="field">
            <span>{t.frontBand}</span>
            <BandSelect value={o.frontBandId} onChange={(frontBandId) => set({ frontBandId })} bands={project.bands} />
          </label>
        )}
        <p className="hint">{t.hint}</p>
      </div>
      <div className="modal__actions">
        <button onClick={onClose}>{common.cancel}</button>
        <button className="primary" onClick={submit}>
          {t.submit}
        </button>
      </div>
    </Modal>
  )
}

function MaterialsDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const store = useProjectStore.getState()
  const { common, names, looks, materials: t } = useT()

  return (
    <Modal title={t.title} onClose={onClose} wide live>
      <h3>{t.boards}</h3>
      <table className="table table--edit">
        <thead>
          <tr>
            <th>{common.name}</th>
            {DEMOS && <th title={t.codeTitle}>{t.code}</th>}
            <th>{common.thickness}</th>
            <th>{t.grain}</th>
            <th title={t.lookTitle}>{t.look}</th>
            <th>{common.colour}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {project.materials.map((m) => (
            <tr key={m.id}>
              <td>
                <input value={m.name} onChange={(e) => store.upsertMaterial({ ...m, name: e.target.value })} />
              </td>
              {DEMOS && (
                <td>
                  <CatalogCodeInput
                    value={m.code}
                    kind="board"
                    thickness={m.thickness}
                    onCommit={(code, item) =>
                      store.upsertMaterial({
                        ...m,
                        code,
                        // a new row takes the name of the first catalog item picked for it
                        name: item && m.name === names.newMaterial ? item.name : m.name,
                        // look and colour of the decor, as far as its name tells
                        ...(item ? decorLook(item.name) : null),
                      })
                    }
                  />
                </td>
              )}
              <td>
                <NumInput
                  value={m.thickness}
                  min={1}
                  onCommit={(thickness) => store.upsertMaterial({ ...m, thickness })}
                />
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={m.grain}
                  onChange={(e) => store.upsertMaterial({ ...m, grain: e.target.checked })}
                />
              </td>
              <td>
                <select
                  value={lookOf(m)}
                  onChange={(e) => store.upsertMaterial({ ...m, look: e.target.value as Look })}
                >
                  {LOOKS.map((l) => (
                    <option key={l} value={l}>
                      {looks[l]}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <ColorInput value={m.color} onCommit={(color) => store.upsertMaterial({ ...m, color })} />
              </td>
              <td>
                <button className="small icon" aria-label={common.delete}
                  data-tip={common.delete}
                  data-tip-align="end" onClick={() => handleResult(store.deleteMaterial(m.id))}>
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="small"
        onClick={() =>
          store.upsertMaterial({ id: newId('m'), name: names.newMaterial, thickness: 18, grain: false, color: '#d8cfc0' })
        }
      >
        <Plus size={14} strokeWidth={1.75} aria-hidden />
        {t.addMaterial}
      </button>

      <h3>{t.bands}</h3>
      <table className="table table--edit">
        <thead>
          <tr>
            <th>{common.name}</th>
            {DEMOS && <th title={t.codeTitle}>{t.code}</th>}
            <th>{common.thickness}</th>
            <th>{common.colour}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {project.bands.map((b) => (
            <tr key={b.id}>
              <td>
                <input value={b.name} onChange={(e) => store.upsertBand({ ...b, name: e.target.value })} />
              </td>
              {DEMOS && (
                <td>
                  <CatalogCodeInput
                    value={b.code}
                    kind="band"
                    thickness={b.thickness}
                    onCommit={(code, item) => {
                      const decor = item && decorLook(item.name)
                      store.upsertBand({
                        ...b,
                        code,
                        name: item && b.name === names.newBand ? item.name : b.name,
                        color: decor?.color ?? b.color,
                      })
                    }}
                  />
                </td>
              )}
              <td>
                <NumInput value={b.thickness} min={0} onCommit={(thickness) => store.upsertBand({ ...b, thickness })} />
              </td>
              <td>
                <ColorInput value={b.color} onCommit={(color) => store.upsertBand({ ...b, color })} />
              </td>
              <td>
                <button className="small icon" aria-label={common.delete}
                  data-tip={common.delete}
                  data-tip-align="end" onClick={() => store.deleteBand(b.id)}>
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="small"
        onClick={() => store.upsertBand({ id: newId('b'), name: names.newBand, thickness: 1, color: '#888888' })}
      >
        <Plus size={14} strokeWidth={1.75} aria-hidden />
        {t.addBand}
      </button>
      <p className="hint">{t.hint}</p>
      <div className="modal__actions">
        <button className="primary" onClick={onClose}>
          {common.done}
        </button>
      </div>
    </Modal>
  )
}

function parseHeights(text: string): number[] | null {
  const parts = text
    .split(/[;\s]+|,\s+/)
    .map((x) => x.trim())
    .filter(Boolean)
  const nums = parts.map((x) => Number(x.replace(',', '.')))
  return nums.every((n) => Number.isFinite(n) && n > 0) ? nums : null
}

function DrawerDialog({ draft, onClose }: { draft: Drawer; onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const pick = useUiStore((s) => s.drawerPick)
  const exists = project.drawers.some((d) => d.id === draft.id)
  const doors = draft.kind === 'doors'
  const [d, setD] = useState<Drawer>(draft)
  const [heightsText, setHeightsText] = useState(draft.frontHeights.join('; '))
  const boxThickness = project.materials.find((m) => m.id === d.boxMaterialId)?.thickness ?? 18
  const [gapText, setGapText] = useState(draft.boxGap === undefined ? '' : fmt(draft.boxGap))
  const set = (change: Partial<Drawer>) => setD({ ...d, ...change })

  // the project without the parts of this drawer, which are built anew
  const others = useMemo(() => ({ ...project, panels: project.panels.filter((p) => p.drawerId !== d.id) }), [project, d.id])
  const build = useMemo(() => buildDrawer(others, d), [others, d])
  const section = useMemo(() => (build && !doors ? drawerSection(others, d, build) : null), [others, d, build, doors])
  // a field and its dimension or part in the section light up together: the one pointed at,
  // else the one being typed into
  const [hovered, setHovered] = useState<SectionKey | null>(null)
  const [focused, setFocused] = useState<SectionKey | null>(null)
  const focus = hovered ?? focused
  const link = (key: SectionKey) => ({
    className: focus === key ? 'field field--linked' : 'field',
    onFocus: () => setFocused(key),
    onBlur: () => setFocused(null),
    onMouseEnter: () => setHovered(key),
    onMouseLeave: () => setHovered(null),
  })
  const groups = useMemo(
    () => (build ? buildCutList({ ...project, panels: build.panels }).groups : []),
    [project, build],
  )
  const available = RUNNER_LENGTHS[d.runner]
  const { common, props, runnerPresets, drawer: t } = useT()

  const submit = () => {
    useProjectStore.getState().saveDrawer(d)
    // Remember the choices (not the compartment or name) for the next drawers / doors.
    const prefs: Partial<Drawer> = { ...d }
    for (const k of ['id', 'name', 'left', 'right', 'below', 'above', 'kind'] as const) delete prefs[k]
    if (doors) {
      delete prefs.count // the number of leaves depends on the cabinet width
      useUiStore.getState().setDoorPrefs(prefs)
    } else useUiStore.getState().setDrawerPrefs(prefs)
    onClose()
  }

  return (
    <Modal title={exists ? t.edit(d.name) : doors ? t.newDoors : t.newDrawers} onClose={onClose} className={doors ? undefined : 'modal--drawer'}>
      <div className={doors ? undefined : 'drawer-layout'}>
        <div className="form">
          <div className="form__row2">
            <label className="field">
              <span>{common.name}</span>
              <input value={d.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <label className="field">
              <span>{doors ? t.leafCount : t.drawerCount}</span>
              <NumInput value={d.count} min={1} suffix={common.pcs} onCommit={(count) => set({ count: Math.floor(count) })} />
            </label>
          </div>
          {doors && d.count === 1 && (
            <label className="field">
              <span>{t.hinges}</span>
              <select value={d.hinge ?? 'left'} onChange={(e) => set({ hinge: e.target.value as Drawer['hinge'] })}>
                <option value="left">{common.left}</option>
                <option value="right">{common.right}</option>
              </select>
            </label>
          )}
          {doors && pick && (
            <label className="check">
              <input
                type="checkbox"
                checked={!sameRefs(d, pick)}
                onChange={(e) => set(e.target.checked ? cabinetSpan(project, pick) : pick)}
              />
              {t.wholeCabinet}
            </label>
          )}
          {!doors && (
            <label {...link('frontHeight')}>
              <span>{t.frontHeights}</span>
              <input
                value={heightsText}
                placeholder={t.evenly}
                onChange={(e) => {
                  setHeightsText(e.target.value)
                  const h = parseHeights(e.target.value)
                  if (h) set({ frontHeights: h })
                }}
              />
            </label>
          )}
          {!doors && (
            <>
              <h3>{t.runners}</h3>
              <label className="field">
                <span>{t.runnerSystem}</span>
                <select
                  value={matchPreset(d)?.id ?? ''}
                  onChange={(e) => {
                    const preset = RUNNER_PRESETS.find((p) => p.id === e.target.value)
                    if (preset) setD(applyPreset(d, preset))
                  }}
                >
                  <option value="" disabled>
                    {t.custom}
                  </option>
                  {RUNNER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {runnerPresets[p.id].label}
                    </option>
                  ))}
                </select>
              </label>
              {matchPreset(d) && (
                <p className="hint">
                  {runnerPresets[matchPreset(d)!.id].note} {t.checkCatalogue}
                </p>
              )}
              <div className="form__row3">
                <label className="field">
                  <span>{t.type}</span>
                  <select
                    value={d.runner}
                    onChange={(e) => {
                      const runner = e.target.value as Drawer['runner']
                      set({
                        runner,
                        ...RUNNER_DEFAULTS[runner],
                        runnerLength: null,
                        sideInset: runner === 'under' ? DEFAULT_SIDE_INSET : undefined,
                      })
                    }}
                  >
                    <option value="ball">{t.ball}</option>
                    <option value="under">{t.under}</option>
                  </select>
                </label>
                {d.runner === 'under' ? (
                  <label {...link('sideInset')}>
                    <span title={t.sideInsetTitle}>{t.sideInset}</span>
                    <NumInput
                      value={d.sideInset ?? d.sideClearance + boxThickness}
                      min={0}
                      onCommit={(sideInset) => set({ sideInset })}
                    />
                  </label>
                ) : (
                  <label {...link('clearance')}>
                    <span>{t.clearance}</span>
                    <NumInput value={d.sideClearance} min={0} onCommit={(sideClearance) => set({ sideClearance })} />
                  </label>
                )}
                <label {...link('runnerLength')}>
                  <span>{t.runnerLength}</span>
                  <select
                    value={d.runnerLength ?? ''}
                    onChange={(e) => set({ runnerLength: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">
                      {t.longest}
                      {build ? ` (${build.length})` : ''}
                    </option>
                    {available.map((l) => (
                      <option key={l} value={l}>
                        {l} mm
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={d.fullExtension !== false}
                  onChange={(e) => set({ fullExtension: e.target.checked })}
                />
                {t.fullExtension}
              </label>
            </>
          )}

          <h3>{doors ? t.doors : t.fronts}</h3>
          <div className="form__row3">
            <label {...link('front')}>
              <span>{t.mounting}</span>
              <select value={d.front} onChange={(e) => set({ front: e.target.value as Drawer['front'] })}>
                <option value="overlay">{doors ? t.doorOverlay : t.frontOverlay}</option>
                <option value="inset">{t.inset}</option>
              </select>
            </label>
            <label className="field">
              <span>{t.gap}</span>
              <NumInput value={d.gap} min={0} onCommit={(gap) => set({ gap })} />
            </label>
            <label {...link('front')}>
              <span>{doors ? t.doorBand : t.frontBand}</span>
              <BandSelect value={d.frontBandId} onChange={(frontBandId) => set({ frontBandId })} bands={project.bands} />
            </label>
          </div>
          <label {...link('front')}>
            <span>{doors ? t.doorMaterial : t.frontMaterial}</span>
            <MaterialSelect
              value={d.frontMaterialId}
              onChange={(frontMaterialId) => set({ frontMaterialId })}
              materials={project.materials}
            />
          </label>

          {doors && d.front === 'inset' && (
            <p className="hint">{t.insetDoorsHint}</p>
          )}
          {!doors && (
            <>
              <h3>{t.box}</h3>
              <div className="form__row3">
                <label {...link('box')}>
                  <span>{t.boxMaterial}</span>
                  <MaterialSelect
                    value={d.boxMaterialId}
                    onChange={(boxMaterialId) => set({ boxMaterialId })}
                    materials={project.materials}
                  />
                </label>
                <label {...link('boxHeight')}>
                  <span>{t.lowerBy}</span>
                  <NumInput value={d.heightReduction} min={0} onCommit={(heightReduction) => set({ heightReduction })} />
                </label>
                <label {...link('box')}>
                  <span>{t.boxBand}</span>
                  <BandSelect value={d.boxBandId} onChange={(boxBandId) => set({ boxBandId })} bands={project.bands} />
                </label>
              </div>
              <div className="form__row3">
                <label {...link('bottom')}>
                  <span>{t.bottom}</span>
                  <select
                    value={d.bottom}
                    // each kind of bottom starts from its own usual height
                    onChange={(e) => set({ bottom: e.target.value as Drawer['bottom'], bottomRaise: undefined })}
                  >
                    <option value="under">{t.bottomUnder}</option>
                    <option value="groove">{t.bottomGroove}</option>
                    <option value="inside">{t.bottomInside}</option>
                  </select>
                </label>
                <label {...link('bottom')}>
                  <span>{t.bottomMaterial}</span>
                  <MaterialSelect
                    value={d.bottomMaterialId}
                    onChange={(bottomMaterialId) => set({ bottomMaterialId })}
                    materials={project.materials}
                  />
                </label>
                {d.bottom === 'groove' && (
                  <label {...link('bottom')}>
                    <span>{t.grooveDepth}</span>
                    <NumInput value={d.grooveInset} min={0} onCommit={(grooveInset) => set({ grooveInset })} />
                  </label>
                )}
              </div>
              <div className="form__row3">
                <label {...link('boxGap')}>
                  <span title={t.gapBelowTitle}>{t.gapBelow}</span>
                  <span className="num-input">
                    <input
                      value={gapText}
                      placeholder={t.centred}
                      inputMode="decimal"
                      onChange={(e) => {
                        setGapText(e.target.value)
                        const t = e.target.value.trim()
                        const v = Number(t.replace(',', '.'))
                        if (!t) set({ boxGap: undefined })
                        else if (Number.isFinite(v) && v >= 0) set({ boxGap: v })
                      }}
                    />
                    <span className="num-input__suffix">mm</span>
                  </span>
                </label>
                {d.bottom !== 'under' && (
                  <label {...link('bottomRaise')}>
                    <span title={t.bottomRaiseTitle}>{t.bottomRaise}</span>
                    <NumInput value={bottomRaiseOf(d)} min={0} onCommit={(bottomRaise) => set({ bottomRaise })} />
                  </label>
                )}
                {d.bottom !== 'under' && bottomRaiseOf(d) > 0 && (
                  <label {...link('wallF')}>
                    <span title={t.overhangTitle}>{t.overhang}</span>
                    <select
                      value={d.overhang ?? 'sidesFront'}
                      onChange={(e) => set({ overhang: e.target.value as Drawer['overhang'] })}
                    >
                      <option value="sidesFront">{t.sidesFront}</option>
                      <option value="sides">{t.sidesOnly}</option>
                    </select>
                  </label>
                )}
              </div>
            </>
          )}

          <h3>{t.parts}</h3>
          {!build ? (
            <p className="warning">{t.noCompartment}</p>
          ) : (
            <table className="table table--compact drawer-parts">
              <thead>
                <tr>
                  <th>{t.part}</th>
                  <th>{common.material}</th>
                  <th className="num">{common.pcs}</th>
                  <th className="num">{t.finished}</th>
                  <th className="num">{t.cut}</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, i) => (
                  <tr key={i}>
                    <td>{[...new Set(g.names.map((n) => (n.includes(' – ') ? n.slice(n.lastIndexOf(' – ') + 3) : n)))].join(', ')}</td>
                    <td>{g.material.name}</td>
                    <td className="num">{g.count}</td>
                    <td className="num">
                      {fmt(g.length)} × {fmt(g.width)}
                    </td>
                    <td className="num strong">
                      {fmt(g.cutLength)} × {fmt(g.cutWidth)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {build?.warnings.map((w) => (
            <p key={w} className="warning">
              {w}
            </p>
          ))}
        </div>
        {!doors && section && <DrawerPreview section={section} focus={focus} onFocus={setHovered} />}
      </div>
      <div className="modal__actions">
        {exists && (
          <button
            className="danger"
            onClick={() => {
              useProjectStore.getState().deleteDrawer(d.id)
              useUiStore.getState().setSelection([])
              onClose()
            }}
          >
            {doors ? props.deleteDoors : props.deleteDrawers}
          </button>
        )}
        <span className="spacer" />
        <button onClick={onClose}>{common.cancel}</button>
        <button className="primary" onClick={submit} disabled={!build}>
          {exists ? common.save : doors ? t.createDoors : t.createDrawers}
        </button>
      </div>
    </Modal>
  )
}

function RoomDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const room: Room = project.room ?? DEFAULT_ROOM
  const set = (change: Partial<Room>, refit = true) => {
    useProjectStore.getState().setRoom({ ...room, ...change })
    if (refit) useUiStore.getState().fit()
  }
  const setOpening = (id: string, change: Partial<RoomOpening>) =>
    set({ openings: room.openings.map((o) => (o.id === id ? { ...o, ...change } : o)) }, false)
  const { common, room: t } = useT()
  const wall = (key: keyof Room['walls']) => (
    <label className="check">
      <input
        type="checkbox"
        checked={room.walls[key]}
        onChange={(e) => set({ walls: { ...room.walls, [key]: e.target.checked } })}
      />
      {t.wall[key]}
    </label>
  )
  return (
    <Modal title={t.title} onClose={onClose} wide live>
      <div className="form">
        <label className="check">
          <input type="checkbox" checked={room.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          {t.show}
        </label>
        <div className="form__row3">
          <label className="field">
            <span>{t.width}</span>
            <NumInput value={room.width} min={500} onCommit={(width) => set({ width })} />
          </label>
          <label className="field">
            <span>{t.depth}</span>
            <NumInput value={room.depth} min={500} onCommit={(depth) => set({ depth })} />
          </label>
          <label className="field">
            <span>{t.height}</span>
            <NumInput value={room.height} min={500} onCommit={(height) => set({ height })} />
          </label>
        </div>
        <h3>{t.walls}</h3>
        <div className="row">
          {wall('left')}
          {wall('back')}
          {wall('right')}
          {wall('front')}
        </div>
        <h3>{t.openings}</h3>
        {room.openings.length === 0 && <p className="hint">{t.noOpenings}</p>}
        {room.openings.length > 0 && (
          <table className="table table--edit openings">
            <thead>
              <tr>
                <th>{t.type}</th>
                <th>{t.wallColumn}</th>
                <th title={t.fromCornerTitle}>{t.fromCorner}</th>
                <th>{common.width}</th>
                <th>{common.height}</th>
                <th title={t.sillTitle}>{t.sill}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {room.openings.map((o) => {
                const problem = openingProblem(room, o)
                return [
                  <tr key={o.id}>
                    <td>{o.kind === 'window' ? t.window : t.door}</td>
                    <td>
                      <select value={o.wall} onChange={(e) => setOpening(o.id, { wall: e.target.value as RoomWall })}>
                        {(['back', 'left', 'right', 'front'] as const).map((w) => (
                          <option key={w} value={w}>
                            {t.wall[w]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <NumInput value={o.offset} min={0} onCommit={(offset) => setOpening(o.id, { offset })} />
                    </td>
                    <td>
                      <NumInput value={o.width} min={100} onCommit={(width) => setOpening(o.id, { width })} />
                    </td>
                    <td>
                      <NumInput value={o.height} min={100} onCommit={(height) => setOpening(o.id, { height })} />
                    </td>
                    <td>
                      <NumInput value={o.sill} min={0} onCommit={(sill) => setOpening(o.id, { sill })} />
                    </td>
                    <td>
                      <button
                        className="small icon"
                        aria-label={common.remove}
                  data-tip={common.remove}
                  data-tip-align="end"
                        onClick={() => set({ openings: room.openings.filter((x) => x.id !== o.id) })}
                      >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </button>
                    </td>
                  </tr>,
                  !room.walls[o.wall] && !problem && (
                    <tr key={`${o.id}-hidden`} className="openings__note">
                      <td colSpan={7}>{t.wallOff(o.kind === 'window')}</td>
                    </tr>
                  ),
                  problem && (
                    <tr key={`${o.id}-problem`} className="openings__problem">
                      <td colSpan={7}>{(problem === 'length' ? t.tooWide : t.tooHigh)(o.kind === 'window')}</td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        )}
        <div className="row">
          <button
            className="small"
            onClick={() =>
              set({
                openings: [
                  ...room.openings,
                  {
                    id: newId('o'),
                    kind: 'window',
                    wall: 'back',
                    offset: Math.max(0, room.width / 2 - 600),
                    width: 1200,
                    height: 1400,
                    sill: 900,
                  },
                ],
              })
            }
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden />
        {t.addWindow}
          </button>
          <button
            className="small"
            onClick={() =>
              set({
                openings: [
                  ...room.openings,
                  {
                    id: newId('o'),
                    kind: 'door',
                    wall: 'left',
                    offset: Math.max(0, room.depth - 1300),
                    width: 800,
                    height: 1970,
                    sill: 0,
                  },
                ],
              })
            }
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden />
        {t.addDoor}
          </button>
        </div>
        <p className="hint">{t.hint}</p>
      </div>
      <div className="modal__actions">
        <button className="primary" onClick={onClose}>
          {common.done}
        </button>
      </div>
    </Modal>
  )
}

/** Save the selected cabinet for reuse, insert saved ones, carry them in files. */
function LibraryDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const items = useLibrary((s) => s.items)
  const { common, library: t } = useT()
  const fileRef = useRef<HTMLInputElement>(null)
  const selected = selection.find((id) => project.panels.some((p) => p.id === id))
  const current = useMemo(() => (selected ? extractCabinet(project, selected) : null), [project, selected])
  const [name, setName] = useState(typeof current === 'object' && current ? current.name : '')
  const notify = useUiStore.getState().notify
  const size = (s: { x: number; y: number; z: number }) => `${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)}`
  // under the name typed in, the parts renamed to it
  const cabinet = () => (selected ? extractCabinet(project, selected, name.trim() || undefined) : null)

  return (
    <Modal title={t.title} onClose={onClose} wide live>
      <h3>{t.saveSelected}</h3>
      {current && typeof current === 'object' ? (
        <div className="row library__save">
          <CabinetPreview cabinet={current} size={80} />
          <label className="field library__name">
            <span>{common.name}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <span className="hint">{size(current.size)}</span>
          <button
            className="primary"
            onClick={() => {
              const c = cabinet()
              if (!c || typeof c === 'string') return
              useLibrary.getState().add(c)
              notify(t.saved(c.name), 'info')
            }}
          >
            {t.save}
          </button>
          <button
            onClick={() => {
              const c = cabinet()
              if (c && typeof c === 'object') saveCabinetFile(c)
            }}
          >
            {t.download}
          </button>
        </div>
      ) : (
        <p className="hint">{t.selectCabinet}</p>
      )}

      <h3>{t.items}</h3>
      {items.length === 0 ? (
        <p className="hint">{t.empty}</p>
      ) : (
        <table className="table table--compact">
          <thead>
            <tr>
              <th />
              <th>{common.name}</th>
              <th className="num">
                {common.width} × {common.height} × {common.depth}
              </th>
              <th>{t.savedAt}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="library__preview">
                  <CabinetPreview cabinet={item.cabinet} size={80} />
                </td>
                <td>
                  <strong>{item.cabinet.name}</strong>{' '}
                  <span className="muted">{t.parts(item.cabinet.panels.length)}</span>
                </td>
                <td className="num">{size(item.cabinet.size)}</td>
                <td>{new Date(item.savedAt).toLocaleDateString(locale())}</td>
                <td>
                  <div className="library__actions">
                    <button
                      className="small primary"
                      onClick={() => {
                        const r = useProjectStore.getState().insertCabinet(item.cabinet)
                        if (!handleResult(r) || typeof r === 'string') return
                        // placed next to the others; now pick a point on it and where it goes
                        useUiStore.getState().setDuplicating({ ids: r.ids, base: null, mode: 'place' })
                        useUiStore.getState().fit()
                        onClose()
                      }}
                    >
                      {t.insert}
                    </button>
                    <button className="small" onClick={() => saveCabinetFile(item.cabinet)}>
                      {t.download}
                    </button>
                    <button
                      className="small icon"
                      aria-label={common.delete}
                  data-tip={common.delete}
                  data-tip-align="end"
                      onClick={() => confirm(t.confirmRemove(item.cabinet.name)) && useLibrary.getState().remove(item.id)}
                    >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row">
        <button className="small" onClick={() => fileRef.current?.click()}>
          {t.upload}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              const c = await readCabinetFile(file)
              useLibrary.getState().add(c)
              notify(t.uploaded(c.name), 'info')
            } catch {
              // not JSON, or not a cabinet
              notify(t.notACabinet)
            }
          }}
        />
      </div>
      <p className="hint">{t.hint}</p>
      <div className="modal__actions">
        <button className="primary" onClick={onClose}>
          {common.done}
        </button>
      </div>
    </Modal>
  )
}

export function Dialogs() {
  const dialog = useUiStore((s) => s.dialog)
  const draft = useUiStore((s) => s.drawerDraft)
  const close = () => useUiStore.getState().openDialog(null)
  if (dialog === 'carcass') return <CarcassDialog onClose={close} />
  if (dialog === 'insert') return <InsertDialog onClose={close} />
  if (dialog === 'materials') return <MaterialsDialog onClose={close} />
  if (dialog === 'room') return <RoomDialog onClose={close} />
  if (dialog === 'library') return <LibraryDialog onClose={close} />
  if (dialog === 'drawer' && draft)
    return <DrawerDialog key={draft.id} draft={draft} onClose={() => useUiStore.getState().editDrawer(null)} />
  return null
}
