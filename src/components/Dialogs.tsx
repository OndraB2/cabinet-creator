import { useState, type ReactNode } from 'react'
import type { Axis, EdgeBand, Material } from '../model/types'
import { DEFAULT_CARCASS, type CarcassOptions } from '../model/templates'
import type { InsertOptions } from '../model/insert'
import { newId, otherAxis } from '../model/geometry'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { handleResult } from '../store/actions'
import { NumInput } from './NumInput'

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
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

function MaterialSelect({ value, onChange, materials }: { value: string; onChange: (v: string) => void; materials: Material[] }) {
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
          <MaterialSelect value={o.materialId} onChange={(materialId) => set({ materialId })} materials={project.materials} />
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
            <NumInput value={o.shelves} min={0} suffix="ks" onCommit={(shelves) => set({ shelves: Math.floor(shelves) })} />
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
  const [name, setName] = useState(kinds[0].name)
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
    const r = useProjectStore.getState().insertBetween(a.id, b.id, { ...o, name, thicknessAxis: kind.axis })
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
                setName(k.name)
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
          <MaterialSelect value={o.materialId} onChange={(materialId) => set({ materialId })} materials={project.materials} />
        </label>
        <div className="form__row2">
          <label className="field">
            <span>Počet</span>
            <NumInput value={o.count} min={1} suffix="ks" onCommit={(count) => set({ count: Math.floor(count) })} />
          </label>
          <label className="field">
            <span>Rozmístění</span>
            <select value={o.placement} onChange={(e) => set({ placement: e.target.value as InsertOptions['placement'] })}>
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
          Deska vyplní přesně mezeru mezi vybranými deskami a zůstane s nimi spojená – když změníš šířku korpusu,
          upraví se s ní.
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

function MaterialsDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore((s) => s.project)
  const store = useProjectStore.getState()

  return (
    <Modal title="Materiály a hrany" onClose={onClose}>
      <h3>Desky</h3>
      <table className="table table--edit">
        <thead>
          <tr>
            <th>Název</th>
            <th>Tloušťka</th>
            <th>Léto</th>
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
                <NumInput value={m.thickness} min={1} onCommit={(thickness) => store.upsertMaterial({ ...m, thickness })} />
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={m.grain}
                  onChange={(e) => store.upsertMaterial({ ...m, grain: e.target.checked })}
                />
              </td>
              <td>
                <input type="color" value={m.color} onChange={(e) => store.upsertMaterial({ ...m, color: e.target.value })} />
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
          store.upsertMaterial({ id: newId('m'), name: 'Nový materiál', thickness: 18, grain: false, color: '#d8cfc0' })
        }
      >
        + Přidat materiál
      </button>

      <h3>Hrany</h3>
      <table className="table table--edit">
        <thead>
          <tr>
            <th>Název</th>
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
                <NumInput value={b.thickness} min={0} onCommit={(thickness) => store.upsertBand({ ...b, thickness })} />
              </td>
              <td>
                <input type="color" value={b.color} onChange={(e) => store.upsertBand({ ...b, color: e.target.value })} />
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
        onClick={() => store.upsertBand({ id: newId('b'), name: 'Nová hrana', thickness: 1, color: '#888888' })}
      >
        + Přidat hranu
      </button>
      <p className="hint">Změna tloušťky materiálu se hned promítne do všech desek a spojů.</p>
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
  const close = () => useUiStore.getState().openDialog(null)
  if (dialog === 'carcass') return <CarcassDialog onClose={close} />
  if (dialog === 'insert') return <InsertDialog onClose={close} />
  if (dialog === 'materials') return <MaterialsDialog onClose={close} />
  return null
}
