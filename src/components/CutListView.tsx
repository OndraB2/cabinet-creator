import { useMemo } from 'react'
import type { EdgeBand } from '../model/types'
import { buildCutList } from '../model/cutlist'
import { fmt } from '../model/geometry'
import { exportCutListCsv, exportDemosCsv, missingCodes } from '../io/files'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { NumInput } from './NumInput'

function BandCell({ band }: { band: EdgeBand | null }) {
  if (!band) return <td className="band band--none">–</td>
  return (
    <td className="band">
      <span className="band__dot" style={{ background: band.color }} />
      {fmt(band.thickness)}
    </td>
  )
}

export function CutListView() {
  const project = useProjectStore((s) => s.project)
  const updateSettings = useProjectStore((s) => s.updateSettings)
  const { setTab, setSelection } = useUiStore()
  const list = useMemo(() => buildCutList(project), [project])

  return (
    <div className="cutlist">
      <div className="cutlist__head">
        <div>
          <h1>Kusovník – {project.name}</h1>
          <p className="print-only">
            Rozměry v mm. Délka = po létě (u materiálu bez léta delší strana). D1/D2 = hrany na delších stranách,
            Š1/Š2 = hrany na kratších stranách.
          </p>
        </div>
        <div className="cutlist__actions no-print">
          <label className="check">
            <input
              type="checkbox"
              checked={project.settings.deductBanding}
              onChange={(e) => updateSettings({ deductBanding: e.target.checked })}
            />
            Odečítat tloušťku hrany od nářezu
          </label>
          <label className="check" title="Přidá materiál na každou olepenou hranu (předfrézování na olepovačce)">
            Přídavek na předfrézování
            <NumInput
              value={project.settings.premillAllowance}
              min={0}
              onCommit={(v) => updateSettings({ premillAllowance: v })}
            />
          </label>
          <button onClick={() => exportCutListCsv(project, list)} disabled={!list.groups.length}>
            Stáhnout CSV
          </button>
          <button
            onClick={() => {
              const missing = missingCodes(list)
              if (missing.length)
                useUiStore
                  .getState()
                  .notify(`Bez kódu sortimentu: ${missing.join(', ')} – doplň v Materiály (export proběhl).`, 'info')
              exportDemosCsv(project, list)
            }}
            disabled={!list.groups.length}
            title="Objednávka nářezu pro Demos: hotové rozměry, kódy sortimentu desek a hran"
          >
            Export Demos
          </button>
          <button className="primary" onClick={() => window.print()} disabled={!list.groups.length}>
            Tisk / PDF
          </button>
        </div>
      </div>

      {list.groups.length === 0 ? (
        <p className="hint">Projekt zatím nemá žádné desky.</p>
      ) : (
        <>
          <table className="table">
            <thead>
              <tr>
                <th rowSpan={2}>Č.</th>
                <th rowSpan={2}>Název</th>
                <th rowSpan={2}>Materiál</th>
                <th colSpan={2} className="group">
                  Nářez
                </th>
                <th rowSpan={2} className="num">
                  Tl.
                </th>
                <th colSpan={4} className="group">
                  Hrany (mm)
                </th>
                <th rowSpan={2}>Léto</th>
                <th colSpan={2} className="group">
                  Hotový díl
                </th>
                <th rowSpan={2} className="num">
                  Ks
                </th>
              </tr>
              <tr>
                <th className="num">Délka</th>
                <th className="num">Šířka</th>
                <th>D1</th>
                <th>D2</th>
                <th>Š1</th>
                <th>Š2</th>
                <th className="num">Délka</th>
                <th className="num">Šířka</th>
              </tr>
            </thead>
            <tbody>
              {list.groups.map((g, i) => (
                <tr
                  key={i}
                  onClick={() => {
                    setSelection(g.panelIds)
                    setTab('design')
                  }}
                  title="Zobrazit v návrhu"
                >
                  <td>{i + 1}</td>
                  <td className="names">{g.names.join(', ')}</td>
                  <td>{g.material.name}</td>
                  <td className="num strong">{fmt(g.cutLength)}</td>
                  <td className="num strong">{fmt(g.cutWidth)}</td>
                  <td className="num">{fmt(g.thickness)}</td>
                  <BandCell band={g.edgesLength[0]} />
                  <BandCell band={g.edgesLength[1]} />
                  <BandCell band={g.edgesWidth[0]} />
                  <BandCell band={g.edgesWidth[1]} />
                  <td>{g.grain ? '↔ po délce' : ''}</td>
                  <td className="num muted">{fmt(g.length)}</td>
                  <td className="num muted">{fmt(g.width)}</td>
                  <td className="num strong">{g.count}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="summary">
            <section>
              <h3>Materiál</h3>
              <table className="table table--compact">
                <tbody>
                  {list.materialArea.map((m) => (
                    <tr key={m.material.id}>
                      <td>{m.material.name}</td>
                      <td className="num">{m.parts} ks</td>
                      <td className="num strong">{m.area.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} m²</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            {list.bandLength.length > 0 && (
              <section>
                <h3>Hrany (bez prořezu)</h3>
                <table className="table table--compact">
                  <tbody>
                    {list.bandLength.map((b) => (
                      <tr key={b.band.id}>
                        <td>
                          <span className="band__dot" style={{ background: b.band.color }} />
                          {b.band.name}
                        </td>
                        <td className="num strong">
                          {b.metres.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} bm
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  )
}
