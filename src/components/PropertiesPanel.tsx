import { useState } from 'react'
import type { Axis, Face, Panel, Project } from '../model/types'
import { AXES, FACE_LABEL, faceAxes, fmt, materialOf } from '../model/geometry'
import { cutPart } from '../model/cutlist'
import { cabinetOf, cabinetPrefix } from '../model/names'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { NumInput } from './NumInput'

const DIM_LABEL: Record<Axis, string> = { x: 'Šířka (X)', y: 'Výška (Y)', z: 'Hloubka (Z)' }
const GRAIN_LABEL: Record<Axis, string> = { x: 'vodorovně (X)', y: 'svisle (Y)', z: 'do hloubky (Z)' }

/** Which ends of each axis are held by joints. */
function heldEnds(project: Project, id: string, axis: Axis) {
  const ends = project.joints.filter((j) => j.butt === id && j.axis === axis).map((j) => j.buttEnd)
  return { min: ends.includes('min'), max: ends.includes('max') }
}

/** Prefix shared by every panel of the cabinet; commits on Enter or leaving the field. */
function CabinetName({ panel, project }: { panel: Panel; project: Project }) {
  const current = cabinetPrefix(project, panel.id)
  const [text, setText] = useState(current)
  const [shown, setShown] = useState(current)
  if (shown !== current) {
    setShown(current)
    setText(current)
  }
  const commit = () => {
    if (text.trim() !== current) useProjectStore.getState().renameCabinet(panel.id, text)
  }
  return (
    <label className="field" title="Předpona názvů všech dílů skříňky, např. „Skříňka – police“">
      <span>Skříňka (předpona názvů dílů)</span>
      <input
        value={text}
        placeholder="bez předpony"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}

function PanelProperties({ panel, project }: { panel: Panel; project: Project }) {
  const store = useProjectStore.getState()
  const material = materialOf(project, panel)
  const part = cutPart(project, panel)
  const faces = faceAxes(panel).flatMap((a) => [`${a}-`, `${a}+`] as Face[])
  const joints = project.joints.filter((j) => j.butt === panel.id || j.over === panel.id)
  const nameOf = (id: string) => project.panels.find((p) => p.id === id)?.name ?? '?'

  return (
    <div className="props">
      <label className="field">
        <span>Název</span>
        <input value={panel.name} onChange={(e) => store.updatePanel(panel.id, (p) => (p.name = e.target.value))} />
      </label>
      {cabinetOf(project, panel.id).length > 1 && <CabinetName panel={panel} project={project} />}
      <label className="field">
        <span>Materiál</span>
        <select
          value={panel.materialId}
          onChange={(e) => store.updatePanel(panel.id, (p) => (p.materialId = e.target.value))}
        >
          {project.materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>

      <div className="finished">
        <div>
          <span className="finished__label">Deska bez hran (nářez)</span>
          <strong>
            {fmt(part.cutLength)} × {fmt(part.cutWidth)} × {fmt(part.thickness)}
          </strong>
        </div>
        <div>
          <span className="finished__label">S hranami (hotový)</span>
          <strong>
            {fmt(part.length)} × {fmt(part.width)}
          </strong>
        </div>
      </div>
      {!project.settings.deductBanding && (
        <p className="hint">Odečítání hran je v Kusovníku vypnuté – deska se nezmenšuje.</p>
      )}

      <h3>Rozměry a poloha</h3>
      <div className="dims">
        <span />
        <span className="dims__head">Rozměr</span>
        <span className="dims__head">Poloha</span>
        {AXES.map((a) => {
          const held = heldEnds(project, panel.id, a)
          const isThickness = a === panel.thicknessAxis
          return [
            <span key={`${a}l`} className="dims__label">
              {DIM_LABEL[a]}
            </span>,
            <NumInput
              key={`${a}s`}
              value={panel.size[a]}
              min={1}
              disabled={isThickness || (held.min && held.max)}
              title={
                isThickness
                  ? 'Tloušťka je daná materiálem'
                  : held.min && held.max
                    ? 'Rozměr je daný spoji na obou koncích'
                    : undefined
              }
              onCommit={(v) => store.setDimension(panel.id, 'size', a, v)}
            />,
            <NumInput key={`${a}p`} value={panel.pos[a]} onCommit={(v) => store.setDimension(panel.id, 'pos', a, v)} />,
          ]
        })}
      </div>
      <p className="hint">
        Rozměry jsou hotové (včetně hran) – přidáním hrany se zmenší deska, ne korpus. Do polí můžeš psát i
        výpočty, např. 600-2*18.
      </p>

      <div className="row">
        <span className="row__label">Otočit o 90°</span>
        {AXES.map((a) => (
          <button
            key={a}
            className="small"
            onClick={() => {
              if (joints.length && !confirm('Otočením se zruší spoje této desky. Pokračovat?')) return
              store.rotatePanel(panel.id, a)
            }}
          >
            kolem {a.toUpperCase()}
          </button>
        ))}
      </div>

      {material.grain && (
        <label className="field">
          <span>Směr léta</span>
          <select
            value={panel.grainAxis}
            onChange={(e) => store.updatePanel(panel.id, (p) => (p.grainAxis = e.target.value as Axis))}
          >
            {faceAxes(panel).map((a) => (
              <option key={a} value={a}>
                {GRAIN_LABEL[a]} – {fmt(panel.size[a])} mm
              </option>
            ))}
          </select>
        </label>
      )}

      <h3>Hrany (ABS)</h3>
      <div className="edges">
        {faces.map((f) => (
          <label key={f} className="field field--compact">
            <span>{FACE_LABEL[f]}</span>
            <select
              value={panel.edges[f] ?? ''}
              onChange={(e) =>
                store.updatePanel(panel.id, (p) => {
                  if (e.target.value) p.edges[f] = e.target.value
                  else delete p.edges[f]
                })
              }
            >
              <option value="">bez hrany</option>
              {project.bands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <h3>Spoje</h3>
      {joints.length === 0 && <p className="hint">Deska není s ničím spojená.</p>}
      <ul className="joints">
        {joints.map((j) => (
          <li key={j.id}>
            <span>
              {j.butt === panel.id ? (
                <>
                  {j.flush ? 'odsazeno od hrany' : 'naráží na'} <strong>{nameOf(j.over)}</strong>
                </>
              ) : (
                <>
                  {j.flush ? 'k hraně je zarovnaná' : 'přesahuje přes'} <strong>{nameOf(j.butt)}</strong>
                </>
              )}
            </span>
            {j.butt === panel.id && (
              <NumInput
                value={j.offset}
                min={0}
                title={
                  j.flush
                    ? 'O kolik je deska menší než hrana druhé desky'
                    : 'Mezera mezi koncem desky a plochou druhé desky'
                }
                onCommit={(v) => store.updateJoint(j.id, { offset: v })}
              />
            )}
            <button className="small icon" title="Zrušit spoj" onClick={() => store.deleteJoint(j.id)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Drawer parts are generated: show their size and let the user edit the whole drawer stack. */
function DrawerPartProperties({ panel, project }: { panel: Panel; project: Project }) {
  const drawer = project.drawers.find((d) => d.id === panel.drawerId)
  const part = cutPart(project, panel)
  if (!drawer) return null
  return (
    <div className="props">
      <p>
        <strong>{panel.name}</strong>
      </p>
      <div className="finished">
        <div>
          <span className="finished__label">Deska bez hran (nářez)</span>
          <strong>
            {fmt(part.cutLength)} × {fmt(part.cutWidth)} × {fmt(part.thickness)}
          </strong>
        </div>
        <div>
          <span className="finished__label">S hranami (hotový)</span>
          <strong>
            {fmt(part.length)} × {fmt(part.width)}
          </strong>
        </div>
      </div>
      <p className="hint">
        Díl patří k šuplíkům „{drawer.name}“ ({drawer.count} ks). Rozměry se počítají z přihrádky a nastavení šuplíků
        – přepočítají se samy, když změníš korpus.
      </p>
      <div className="row">
        <button className="primary" onClick={() => useUiStore.getState().editDrawer(drawer)}>
          Upravit šuplíky…
        </button>
        <button
          className="danger"
          onClick={() => {
            useProjectStore.getState().deleteDrawer(drawer.id)
            useUiStore.getState().setSelection([])
          }}
        >
          Smazat šuplíky
        </button>
      </div>
    </div>
  )
}

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const selected = project.panels.filter((p) => selection.includes(p.id))

  return (
    <aside className="sidebar sidebar--right">
      <h2>Vlastnosti</h2>
      {selected.length === 1 &&
        (selected[0].drawerId ? (
          <DrawerPartProperties panel={selected[0]} project={project} />
        ) : (
          <PanelProperties panel={selected[0]} project={project} />
        ))}
      {selected.length > 1 && (
        <div className="props">
          <p>
            Vybráno <strong>{selected.length}</strong> desek. Táhnutím šipek je posuneš všechny najednou.
          </p>
          {selected.length === 2 && (
            <p className="hint">
              <strong>Spojit</strong>: první vybraná deska ({selected.find((p) => p.id === selection[0])?.name})
              přesahuje přes konec druhé. <strong>Vložit mezi</strong>: funguje pro 2 rovnoběžné desky.
            </p>
          )}
        </div>
      )}
      {selected.length === 0 && (
        <div className="props help">
          <p>
            <strong>Jak začít</strong>
          </p>
          <ol>
            <li>
              Přidej <strong>Korpus…</strong> nebo jednotlivé desky.
            </li>
            <li>Klikni na desku – vpravo upravíš rozměry, materiál a hrany.</li>
            <li>Shift+klik vybere více desek.</li>
            <li>
              Dvě kolmé desky → <strong>Spojit</strong> (první vybraná přesahuje), <strong>Prohodit přesah</strong>{' '}
              otočí spoj.
            </li>
            <li>
              <strong>+ Police</strong> / <strong>+ Příčka</strong> → klikni do přihrádky skříňky, rozměr se dopočítá
              sám.
            </li>
            <li>
              <strong>+ Šuplíky</strong> → klikni do přihrádky, v dialogu nastavíš počet, výsuvy, čela a dno.
            </li>
            <li>
              Police z jedné skříně do druhé: vyber je, <strong>Kopírovat</strong> (Ctrl+C), pak{' '}
              <strong>Vložit</strong> (Ctrl+V) a klikni do druhé skříně.
            </li>
            <li>
              Dva boky → <strong>Vložit mezi…</strong> přidá víc polic rovnoměrně najednou.
            </li>
            <li>Šipkami posuneš desku, přichytí se k plochám ostatních desek.</li>
            <li>
              Pohled: levé tlačítko otáčí, pravé posouvá, kolečko přibližuje k místu pod kurzorem.{' '}
              <strong>Dvojklik</strong> nastaví střed otáčení.
            </li>
            <li>
              Záložka <strong>Kusovník</strong> = rozměry pro nářez.
            </li>
          </ol>
        </div>
      )}
    </aside>
  )
}
