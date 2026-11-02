import { useMemo, useRef } from 'react'
import { Download, Printer, TriangleAlert } from 'lucide-react'
import type { EdgeBand } from '../model/types'
import { buildCutList } from '../model/cutlist'
import { fmt } from '../model/geometry'
import { exportCutListCsv, exportDemosCsv, missingCodes } from '../io/files'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { NumInput } from './NumInput'
import { locale, useT } from '../i18n'
import { DEMOS } from '../features'
import { ic } from './ui'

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
  const { common, cutList: t } = useT()
  const list = useMemo(() => buildCutList(project), [project])
  const missing = useMemo(() => (DEMOS ? missingCodes(list) : []), [list])
  const anyway = useRef<HTMLButtonElement>(null)

  return (
    <div className="cutlist">
      <div className="cutlist__head">
        <div>
          <h1>{t.title(project.name)}</h1>
          <p className="print-only">{t.printNote}</p>
        </div>
        <div className="cutlist__actions no-print">
          <label className="check">
            <input
              type="checkbox"
              checked={project.settings.deductBanding}
              onChange={(e) => updateSettings({ deductBanding: e.target.checked })}
            />
            {t.deductBanding}
          </label>
          <label className="check" title={t.premillTitle}>
            {t.premill}
            <NumInput
              value={project.settings.premillAllowance}
              min={0}
              onCommit={(v) => updateSettings({ premillAllowance: v })}
            />
          </label>
          <button onClick={() => exportCutListCsv(project, list)} disabled={!list.groups.length}>
            <Download {...ic} />
            {t.downloadCsv}
          </button>
          {DEMOS && (
            <button
              onClick={() => {
                // Missing codes: the warning below asks first.
                if (missing.length) {
                  anyway.current?.scrollIntoView({ block: 'nearest' })
                  anyway.current?.focus()
                } else exportDemosCsv(project, list)
              }}
              disabled={!list.groups.length}
              data-tip={t.demosTitle}
              data-tip-align="end"
            >
              {missing.length > 0 ? <TriangleAlert {...ic} className="warn-icon" /> : <Download {...ic} />}
              {t.demos}
            </button>
          )}
          <button className="primary" onClick={() => window.print()} disabled={!list.groups.length}>
            <Printer {...ic} />
            {t.print}
          </button>
        </div>
      </div>

      {missing.length > 0 && list.groups.length > 0 && (
        <div className="warning no-print" role="status">
          <TriangleAlert {...ic} />
          <span>{t.missingCodes(missing.join(', '))}</span>
          <button onClick={() => useUiStore.getState().openDialog('materials')}>{t.fixCodes}</button>
          <button ref={anyway} onClick={() => exportDemosCsv(project, list)}>
            {t.exportAnyway}
          </button>
        </div>
      )}

      {list.groups.length === 0 ? (
        <p className="hint">{t.empty}</p>
      ) : (
        <>
          <table className="table">
            <thead>
              <tr>
                <th rowSpan={2}>{t.no}</th>
                <th rowSpan={2}>{common.name}</th>
                <th rowSpan={2}>{common.material}</th>
                <th colSpan={2} className="group">
                  {t.cut}
                </th>
                <th rowSpan={2} className="num">
                  {t.thicknessShort}
                </th>
                <th colSpan={4} className="group">
                  {t.edgesMm}
                </th>
                <th rowSpan={2}>{t.grain}</th>
                <th colSpan={2} className="group">
                  {t.finished}
                </th>
                <th rowSpan={2} className="num">
                  {t.pcs}
                </th>
              </tr>
              <tr>
                <th className="num">{t.length}</th>
                <th className="num">{t.width}</th>
                {[...t.edgeLength, ...t.edgeWidth].map((e) => (
                  <th key={e}>{e}</th>
                ))}
                <th className="num">{t.length}</th>
                <th className="num">{t.width}</th>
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
                  title={t.showInDesign}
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
                  <td>{g.grain ? `↔ ${t.alongLength}` : ''}</td>
                  <td className="num muted">{fmt(g.length)}</td>
                  <td className="num muted">{fmt(g.width)}</td>
                  <td className="num strong">{g.count}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="summary">
            <section>
              <h2>{t.materialsHeading}</h2>
              <table className="table table--compact">
                <tbody>
                  {list.materialArea.map((m) => (
                    <tr key={m.material.id}>
                      <td>{m.material.name}</td>
                      <td className="num">{common.pcsCount(m.parts)}</td>
                      <td className="num strong">{m.area.toLocaleString(locale(), { maximumFractionDigits: 2 })} m²</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            {list.bandLength.length > 0 && (
              <section>
                <h2>{t.bandsHeading}</h2>
                <table className="table table--compact">
                  <tbody>
                    {list.bandLength.map((b) => (
                      <tr key={b.band.id}>
                        <td>
                          <span className="band__dot" style={{ background: b.band.color }} />
                          {b.band.name}
                        </td>
                        <td className="num strong">
                          {b.metres.toLocaleString(locale(), { maximumFractionDigits: 2 })} {t.runningMetres}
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
