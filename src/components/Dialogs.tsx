import { useMemo, useState, type ReactNode } from 'react'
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
import { partName, uniqueNames } from '../model/names'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { handleResult } from '../store/actions'
import { NumInput } from './NumInput'
import { CatalogCodeInput } from './CatalogCodeInput'
import { RUNNER_PRESETS, applyPreset, matchPreset } from '../model/runners'
import { LOOK_LABEL, decorLook, lookOf, type Look } from '../model/decor'

function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  /** Room for wider tables. */
  wide?: boolean
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={wide ? 'modal modal--wide' : 'modal'} role="dialog" aria-label={title}>
        <div className="modal__head">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Zavřít">
            ✕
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
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">bez hrany</option>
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

  const submit = () => {
    if (handleResult(useProjectStore.getState().addCarcass(o))) {
      lastCarcass = o
      useUiStore.getState().fit()
      onClose()
    }
  }

  return (
    <Modal title="Nový korpus" onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>Předpona názvů dílů (nepovinné)</span>
          <input value={o.name} placeholder="např. Skříňka 1" onChange={(e) => set({ name: e.target.value })} />
        </label>
        <div className="form__row3">
          <label className="field">
            <span>Šířka</span>
            <NumInput value={o.width} min={50} onCommit={(width) => set({ width })} />
          </label>
          <label className="field">
            <span>Výška</span>
            <NumInput value={o.height} min={50} onCommit={(height) => set({ height })} />
          </label>
          <label className="field">
            <span>Hloubka</span>
            <NumInput value={o.depth} min={50} onCommit={(depth) => set({ depth })} />
          </label>
        </div>
        <p className="hint">Vnější rozměry korpusu včetně zad.</p>
        <label className="field">
          <span>Materiál korpusu</span>
          <MaterialSelect
            value={o.materialId}
            onChange={(materialId) => set({ materialId })}
            materials={project.materials}
          />
        </label>
        <div className="form__row2">
          <label className="field">
            <span>Dno</span>
            <select value={o.bottom} onChange={(e) => set({ bottom: e.target.value as CarcassOptions['bottom'] })}>
              <option value="between">mezi boky</option>
              <option value="over">pod boky (boky stojí na dně)</option>
            </select>
          </label>
          <label className="field">
            <span>Strop</span>
            <select value={o.top} onChange={(e) => set({ top: e.target.value as CarcassOptions['top'] })}>
              <option value="between">mezi boky</option>
              <option value="over">přes boky</option>
              <option value="none">bez stropu</option>
            </select>
          </label>
        </div>
        <div className="form__row2">
          <label className="field">
            <span>Záda</span>
            <select value={o.back} onChange={(e) => set({ back: e.target.value as CarcassOptions['back'] })}>
              <option value="overlay">přiložená zezadu (přes celý korpus)</option>
              <option value="inset">vložená mezi boky</option>
              <option value="none">bez zad</option>
            </select>
          </label>
          <label className="field">
            <span>Materiál zad</span>
            <MaterialSelect
              value={o.backMaterialId}
              onChange={(backMaterialId) => set({ backMaterialId })}
              materials={project.materials}
            />
          </label>
        </div>
        {o.back === 'overlay' && (
          <label className="field">
            <span>Záda menší než korpus o (od každé hrany)</span>
            <NumInput value={o.backInset} min={0} onCommit={(backInset) => set({ backInset })} />
          </label>
        )}
        <div className="form__row2">
          <label className="field">
            <span>Počet polic</span>
            <NumInput
              value={o.shelves}
              min={0}
              suffix="ks"
              onCommit={(shelves) => set({ shelves: Math.floor(shelves) })}
            />
          </label>
          <label className="field">
            <span>Police zkrátit vpředu o</span>
            <NumInput value={o.shelfSetback} min={0} onCommit={(shelfSetback) => set({ shelfSetback })} />
          </label>
        </div>
        <label className="field">
          <span>Hrana na přední hrany</span>
          <BandSelect value={o.frontBandId} onChange={(frontBandId) => set({ frontBandId })} bands={project.bands} />
        </label>
      </div>
      <div className="modal__actions">
        <button onClick={onClose}>Zrušit</button>
        <button className="primary" onClick={submit}>
          Vytvořit korpus
        </button>
      </div>
    </Modal>
  )
}

const END_NAMES: Record<Axis, [string, string]> = {
  x: ['vlevo', 'vpravo'],
  y: ['dole', 'nahoře'],
  z: ['vzadu', 'vpředu'],
}
const KINDS: { axis: Axis; label: string; name: string }[] = [
  { axis: 'y', label: 'Police (vodorovně)', name: 'Police' },
  { axis: 'x', label: 'Příčka (svisle)', name: 'Příčka' },
  { axis: 'z', label: 'Záda / čelo', name: 'Záda' },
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
  const defaultName = (k: (typeof KINDS)[number]) => (a ? partName(project, a.id, k.name.toLowerCase()) : k.name)
  const [name, setName] = useState(() => defaultName(kinds[0]))
  const set = (change: Partial<typeof o>) => setO({ ...o, ...change })

  if (!a || !b || a.thicknessAxis !== b.thicknessAxis) {
    return (
      <Modal title="Vložit mezi" onClose={onClose}>
        <p>Vyber dvě rovnoběžné desky – např. levý a pravý bok (police, záda) nebo dno a strop (příčka).</p>
        <div className="modal__actions">
          <button onClick={onClose}>Zavřít</button>
        </div>
      </Modal>
    )
  }

  const R = otherAxis(ax!, kind.axis)
  const [startName, endName] = END_NAMES[R]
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
    <Modal title={`Vložit mezi „${a.name}“ a „${b.name}“`} onClose={onClose}>
      <div className="form">
        <div className="segmented">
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
              {k.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Název</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Materiál</span>
          <MaterialSelect
            value={o.materialId}
            onChange={(materialId) => set({ materialId })}
            materials={project.materials}
          />
        </label>
        <div className="form__row2">
          <label className="field">
            <span>Počet</span>
            <NumInput value={o.count} min={1} suffix="ks" onCommit={(count) => set({ count: Math.floor(count) })} />
          </label>
          <label className="field">
            <span>Rozmístění</span>
            <select
              value={o.placement}
              onChange={(e) => set({ placement: e.target.value as InsertOptions['placement'] })}
            >
              <option value="even">rovnoměrně</option>
              <option value="start">{kind.axis === 'z' ? 'vzadu' : kind.axis === 'y' ? 'dole' : 'vlevo'}</option>
              <option value="end">{kind.axis === 'z' ? 'vpředu' : kind.axis === 'y' ? 'nahoře' : 'vpravo'}</option>
            </select>
          </label>
        </div>
        <div className="form__row2">
          <label className="field">
            <span>Zkrátit {startName} o</span>
            <NumInput value={o.setbackStart} min={0} onCommit={(setbackStart) => set({ setbackStart })} />
          </label>
          <label className="field">
            <span>Zkrátit {endName} o</span>
            <NumInput value={o.setbackEnd} min={0} onCommit={(setbackEnd) => set({ setbackEnd })} />
          </label>
        </div>
        {kind.axis !== 'z' && (
          <label className="field">
            <span>Hrana na přední hranu</span>
            <BandSelect value={o.frontBandId} onChange={(frontBandId) => set({ frontBandId })} bands={project.bands} />
          </label>
        )}
        <p className="hint">
          Deska vyplní přesně mezeru mezi vybranými deskami a zůstane s nimi spojená – když změníš šířku korpusu, upraví
          se s ní.
        </p>
      </div>
      <div className="modal__actions">
        <button onClick={onClose}>Zrušit</button>
        <button className="primary" onClick={submit}>
          Vložit
        </button>
      </div>
    </Modal>
  )
}

// A new row takes the name of the first catalog item picked for it.
const NEW_MATERIAL = 'Nový materiál'
const NEW_BAND = 'Nová hrana'

function MaterialsDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const store = useProjectStore.getState()

  return (
    <Modal title="Materiály a hrany" onClose={onClose} wide>
      <h3>Desky</h3>
      <table className="table table--edit">
        <thead>
          <tr>
            <th>Název</th>
            <th title="Kód sortimentu dodavatele (např. Demos) pro export objednávky">Kód sortimentu</th>
            <th>Tloušťka</th>
            <th>Léto</th>
            <th title="Povrch ve 3D náhledu; při výběru z ceníku se nastaví podle dekoru">Vzhled</th>
            <th>Barva</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {project.materials.map((m) => (
            <tr key={m.id}>
              <td>
                <input value={m.name} onChange={(e) => store.upsertMaterial({ ...m, name: e.target.value })} />
              </td>
              <td>
                <CatalogCodeInput
                  value={m.code}
                  kind="board"
                  thickness={m.thickness}
                  onCommit={(code, item) =>
                    store.upsertMaterial({
                      ...m,
                      code,
                      name: item && m.name === NEW_MATERIAL ? item.name : m.name,
                      // look and colour of the decor, as far as its name tells
                      ...(item ? decorLook(item.name) : null),
                    })
                  }
                />
              </td>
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
                  {(Object.keys(LOOK_LABEL) as Look[]).map((l) => (
                    <option key={l} value={l}>
                      {LOOK_LABEL[l]}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  type="color"
                  value={m.color}
                  onChange={(e) => store.upsertMaterial({ ...m, color: e.target.value })}
                />
              </td>
              <td>
                <button className="small icon" title="Smazat" onClick={() => handleResult(store.deleteMaterial(m.id))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="small"
        onClick={() =>
          store.upsertMaterial({ id: newId('m'), name: NEW_MATERIAL, thickness: 18, grain: false, color: '#d8cfc0' })
        }
      >
        + Přidat materiál
      </button>

      <h3>Hrany</h3>
      <table className="table table--edit">
        <thead>
          <tr>
            <th>Název</th>
            <th title="Kód sortimentu dodavatele (např. Demos) pro export objednávky">Kód sortimentu</th>
            <th>Tloušťka</th>
            <th>Barva</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {project.bands.map((b) => (
            <tr key={b.id}>
              <td>
                <input value={b.name} onChange={(e) => store.upsertBand({ ...b, name: e.target.value })} />
              </td>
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
                      name: item && b.name === NEW_BAND ? item.name : b.name,
                      color: decor?.color ?? b.color,
                    })
                  }}
                />
              </td>
              <td>
                <NumInput value={b.thickness} min={0} onCommit={(thickness) => store.upsertBand({ ...b, thickness })} />
              </td>
              <td>
                <input
                  type="color"
                  value={b.color}
                  onChange={(e) => store.upsertBand({ ...b, color: e.target.value })}
                />
              </td>
              <td>
                <button className="small icon" title="Smazat" onClick={() => store.deleteBand(b.id)}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="small"
        onClick={() => store.upsertBand({ id: newId('b'), name: NEW_BAND, thickness: 1, color: '#888888' })}
      >
        + Přidat hranu
      </button>
      <p className="hint">
        Změna tloušťky materiálu se hned promítne do všech desek a spojů. Kód sortimentu hledá v ceníku Demos podle
        kódu nebo názvu (např. „h3734 18“).
      </p>
      <div className="modal__actions">
        <button className="primary" onClick={onClose}>
          Hotovo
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

  const build = useMemo(
    () => buildDrawer({ ...project, panels: project.panels.filter((p) => p.drawerId !== d.id) }, d),
    [project, d],
  )
  const groups = useMemo(
    () => (build ? buildCutList({ ...project, panels: build.panels }).groups : []),
    [project, build],
  )
  const available = RUNNER_LENGTHS[d.runner]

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
    <Modal title={exists ? `Upravit – ${d.name}` : doors ? 'Nová dvířka' : 'Nové šuplíky'} onClose={onClose}>
      <div className="form">
        <div className="form__row2">
          <label className="field">
            <span>Název</span>
            <input value={d.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="field">
            <span>{doors ? 'Počet křídel' : 'Počet šuplíků'}</span>
            <NumInput value={d.count} min={1} suffix="ks" onCommit={(count) => set({ count: Math.floor(count) })} />
          </label>
        </div>
        {doors && d.count === 1 && (
          <label className="field">
            <span>Panty</span>
            <select value={d.hinge ?? 'left'} onChange={(e) => set({ hinge: e.target.value as Drawer['hinge'] })}>
              <option value="left">vlevo</option>
              <option value="right">vpravo</option>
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
            Přes celou skříň (přes police a příčky), jinak jen přes přihrádku, kam jsi klikl
          </label>
        )}
        {!doors && (
          <label className="field">
            <span>Výšky čel odshora (nepovinné, např. 150; 200 – ostatní se rozdělí rovnoměrně)</span>
            <input
              value={heightsText}
              placeholder="rovnoměrně"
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
            <h3>Výsuvy</h3>
            <label className="field">
              <span>Systém výsuvů (vyplní rozměry podle výrobce)</span>
              <select
                value={matchPreset(d)?.id ?? ''}
                onChange={(e) => {
                  const preset = RUNNER_PRESETS.find((p) => p.id === e.target.value)
                  if (preset) setD(applyPreset(d, preset))
                }}
              >
                <option value="" disabled>
                  vlastní nastavení
                </option>
                {RUNNER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {matchPreset(d) && <p className="hint">{matchPreset(d)!.note} Ověř v katalogu výrobce pro svůj typ.</p>}
            <div className="form__row3">
              <label className="field">
                <span>Typ</span>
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
                  <option value="ball">kuličkové boční</option>
                  <option value="under">spodní skryté</option>
                </select>
              </label>
              {d.runner === 'under' ? (
                <label className="field">
                  <span title="Odstup vnitřní plochy bočnice šuplíku od stěny korpusu, na které je výsuv – podle výrobce výsuvu (např. Blum: vnitřní šířka = světlost − 42 → 21 mm)">
                    Vnitřek bočnice od stěny
                  </span>
                  <NumInput
                    value={d.sideInset ?? d.sideClearance + boxThickness}
                    min={0}
                    onCommit={(sideInset) => set({ sideInset })}
                  />
                </label>
              ) : (
                <label className="field">
                  <span>Vůle na stranu</span>
                  <NumInput value={d.sideClearance} min={0} onCommit={(sideClearance) => set({ sideClearance })} />
                </label>
              )}
              <label className="field">
                <span>Délka výsuvu</span>
                <select
                  value={d.runnerLength ?? ''}
                  onChange={(e) => set({ runnerLength: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">nejdelší, co se vejde{build ? ` (${build.length})` : ''}</option>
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
              Plnovýsuv (šuplík se vysune celou délkou; jinak částečný výsuv asi 3/4)
            </label>
          </>
        )}

        <h3>{doors ? 'Dvířka' : 'Čela'}</h3>
        <div className="form__row3">
          <label className="field">
            <span>Usazení</span>
            <select value={d.front} onChange={(e) => set({ front: e.target.value as Drawer['front'] })}>
              <option value="overlay">{doors ? 'na korpus (přes hrany)' : 'na dveře (přes korpus)'}</option>
              <option value="inset">vložené mezi boky</option>
            </select>
          </label>
          <label className="field">
            <span>Spára</span>
            <NumInput value={d.gap} min={0} onCommit={(gap) => set({ gap })} />
          </label>
          <label className="field">
            <span>{doors ? 'Hrana (dokola)' : 'Hrana čel (dokola)'}</span>
            <BandSelect value={d.frontBandId} onChange={(frontBandId) => set({ frontBandId })} bands={project.bands} />
          </label>
        </div>
        <label className="field">
          <span>{doors ? 'Materiál dvířek' : 'Materiál čel'}</span>
          <MaterialSelect
            value={d.frontMaterialId}
            onChange={(frontMaterialId) => set({ frontMaterialId })}
            materials={project.materials}
          />
        </label>

        {doors && d.front === 'inset' && (
          <p className="hint">Vložená dvířka sedí v korpusu – police a příčky za nimi se vpředu samy zkrátí o tloušťku dvířek + 2 mm.</p>
        )}
        {!doors && (
          <>
            <h3>Korpus šuplíku</h3>
            <div className="form__row3">
              <label className="field">
                <span>Materiál bočnic a stěn</span>
                <MaterialSelect
                  value={d.boxMaterialId}
                  onChange={(boxMaterialId) => set({ boxMaterialId })}
                  materials={project.materials}
                />
              </label>
              <label className="field">
                <span>Nižší než čelo o</span>
                <NumInput value={d.heightReduction} min={0} onCommit={(heightReduction) => set({ heightReduction })} />
              </label>
              <label className="field">
                <span>Hrana horních hran</span>
                <BandSelect value={d.boxBandId} onChange={(boxBandId) => set({ boxBandId })} bands={project.bands} />
              </label>
            </div>
            <div className="form__row3">
              <label className="field">
                <span>Dno</span>
                <select
                  value={d.bottom}
                  // each kind of bottom starts from its own usual height
                  onChange={(e) => set({ bottom: e.target.value as Drawer['bottom'], bottomRaise: undefined })}
                >
                  <option value="under">přibité zespodu</option>
                  <option value="groove">v drážce</option>
                  <option value="inside">deska mezi stěnami</option>
                </select>
              </label>
              <label className="field">
                <span>Materiál dna</span>
                <MaterialSelect
                  value={d.bottomMaterialId}
                  onChange={(bottomMaterialId) => set({ bottomMaterialId })}
                  materials={project.materials}
                />
              </label>
              {d.bottom === 'groove' && (
                <label className="field">
                  <span>Zasunutí do drážky</span>
                  <NumInput value={d.grooveInset} min={0} onCommit={(grooveInset) => set({ grooveInset })} />
                </label>
              )}
            </div>
            <div className="form__row3">
              <label className="field">
                <span title="Od dna korpusu (u horních šuplíků od spáry pod nimi) ke spodní ploše dna šuplíku; bočnice přečnívající pod dno jdou níž. Prázdné = šuplík na střed">
                  Mezera pod dnem
                </span>
                <span className="num-input">
                  <input
                    value={gapText}
                    placeholder="na střed"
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
                <label className="field">
                  <span title="Výška spodní plochy dna nad spodní hranou bočnic">Přesah pod dno</span>
                  <NumInput value={bottomRaiseOf(d)} min={0} onCommit={(bottomRaise) => set({ bottomRaise })} />
                </label>
              )}
              {d.bottom !== 'under' && bottomRaiseOf(d) > 0 && (
                <label className="field">
                  <span title="Zadní stěna stojí vždy na dně, dno pod ní vede až k její vnější ploše">Přesahují</span>
                  <select
                    value={d.overhang ?? 'sidesFront'}
                    onChange={(e) => set({ overhang: e.target.value as Drawer['overhang'] })}
                  >
                    <option value="sidesFront">bočnice i přední stěna</option>
                    <option value="sides">jen bočnice (přední stěna stojí na dně)</option>
                  </select>
                </label>
              )}
            </div>
          </>
        )}

        <h3>Díly</h3>
        {!build ? (
          <p className="warning">Přihrádka už neexistuje.</p>
        ) : (
          <table className="table table--compact drawer-parts">
            <thead>
              <tr>
                <th>Díl</th>
                <th>Materiál</th>
                <th className="num">Ks</th>
                <th className="num">Hotový</th>
                <th className="num">Nářez</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g, i) => (
                <tr key={i}>
                  <td>{[...new Set(g.names.map((n) => n.slice(n.lastIndexOf(' – ') + 3)))].join(', ')}</td>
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
            {doors ? 'Smazat dvířka' : 'Smazat šuplíky'}
          </button>
        )}
        <span className="spacer" />
        <button onClick={onClose}>Zrušit</button>
        <button className="primary" onClick={submit} disabled={!build}>
          {exists ? 'Uložit' : doors ? 'Vytvořit dvířka' : 'Vytvořit šuplíky'}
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
  const wall = (key: keyof Room['walls'], label: string) => (
    <label className="check">
      <input
        type="checkbox"
        checked={room.walls[key]}
        onChange={(e) => set({ walls: { ...room.walls, [key]: e.target.checked } })}
      />
      {label}
    </label>
  )
  return (
    <Modal title="Místnost" onClose={onClose} wide>
      <div className="form">
        <label className="check">
          <input type="checkbox" checked={room.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Zobrazit místnost
        </label>
        <div className="form__row3">
          <label className="field">
            <span>Šířka (zleva doprava)</span>
            <NumInput value={room.width} min={500} onCommit={(width) => set({ width })} />
          </label>
          <label className="field">
            <span>Hloubka (od zadní stěny)</span>
            <NumInput value={room.depth} min={500} onCommit={(depth) => set({ depth })} />
          </label>
          <label className="field">
            <span>Výška stropu</span>
            <NumInput value={room.height} min={500} onCommit={(height) => set({ height })} />
          </label>
        </div>
        <h3>Stěny</h3>
        <div className="row">
          {wall('left', 'levá')}
          {wall('back', 'zadní')}
          {wall('right', 'pravá')}
          {wall('front', 'přední')}
        </div>
        <h3>Okna a dveře</h3>
        {room.openings.length === 0 && <p className="hint">Zatím žádná okna ani dveře.</p>}
        {room.openings.length > 0 && (
          <table className="table table--edit openings">
            <thead>
              <tr>
                <th>Typ</th>
                <th>Stěna</th>
                <th title="Zadní a přední stěna: od levé stěny. Levá a pravá stěna: od zadní stěny.">Od rohu</th>
                <th>Šířka</th>
                <th>Výška</th>
                <th title="Výška spodní hrany nad podlahou">Parapet</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {room.openings.map((o) => {
                const problem = openingProblem(room, o)
                return [
                  <tr key={o.id}>
                    <td>{o.kind === 'window' ? 'Okno' : 'Dveře'}</td>
                    <td>
                      <select value={o.wall} onChange={(e) => setOpening(o.id, { wall: e.target.value as RoomWall })}>
                        <option value="back">zadní</option>
                        <option value="left">levá</option>
                        <option value="right">pravá</option>
                        <option value="front">přední</option>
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
                        title="Odebrat"
                        onClick={() => set({ openings: room.openings.filter((x) => x.id !== o.id) })}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>,
                  !room.walls[o.wall] && !problem && (
                    <tr key={`${o.id}-hidden`} className="openings__note">
                      <td colSpan={7}>
                        Stěna je vypnutá – {o.kind === 'window' ? 'okno' : 'dveře'} se ukazují bez stěny.
                      </td>
                    </tr>
                  ),
                  problem && (
                    <tr key={`${o.id}-problem`} className="openings__problem">
                      <td colSpan={7}>{`${o.kind === 'window' ? 'Okno' : 'Dveře'} se ${problem}.`}</td>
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
            + Okno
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
            + Dveře
          </button>
        </div>
        <p className="hint">
          Místnost je jen pro představu a přichytávání: skříně se při posouvání přichytí ke stěnám, podlaze i okrajům
          oken a dveří. Do kusovníku se nepočítá. Levý zadní roh místnosti je v bodě 0 – tam začíná první skříň.
        </p>
      </div>
      <div className="modal__actions">
        <button className="primary" onClick={onClose}>
          Hotovo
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
  if (dialog === 'drawer' && draft)
    return <DrawerDialog key={draft.id} draft={draft} onClose={() => useUiStore.getState().editDrawer(null)} />
  return null
}
