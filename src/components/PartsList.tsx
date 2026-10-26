import { useMemo } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { cutPart } from '../model/cutlist'
import { fmt, materialOf } from '../model/geometry'
import { solve } from '../model/joints'

export function PartsList() {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const select = useUiStore((s) => s.select)
  const warnings = useMemo(() => solve(project).warnings, [project])

  return (
    <aside className="sidebar sidebar--left">
      <h2>
        Díly <span className="count">{project.panels.length}</span>
      </h2>
      {project.panels.length === 0 ? (
        <p className="hint">Zatím žádné desky.</p>
      ) : (
        <p className="hint">Rozměry desek bez hran (nářez).</p>
      )}
      <ul className="parts">
        {project.panels.map((p) => {
          const c = cutPart(project, p)
          return (
            <li key={p.id}>
              <button
                className={selection.includes(p.id) ? 'part part--selected' : 'part'}
                onClick={(e) => select(p.id, e.shiftKey || e.ctrlKey || e.metaKey)}
              >
                <span className="part__swatch" style={{ background: materialOf(project, p).color }} />
                <span className="part__name" title={p.name}>
                  {p.name}
                </span>
                <span
                  className="part__dims"
                  title={`Deska (nářez) ${fmt(c.cutLength)} × ${fmt(c.cutWidth)}, s hranou ${fmt(c.length)} × ${fmt(c.width)}`}
                >
                  {fmt(c.cutLength)} × {fmt(c.cutWidth)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {warnings.map((w) => (
        <p key={w} className="warning">
          {w}
        </p>
      ))}
    </aside>
  )
}
