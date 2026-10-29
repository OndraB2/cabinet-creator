import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { Panel, Project } from '../model/types'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { cutPart } from '../model/cutlist'
import { fmt, materialOf } from '../model/geometry'
import { solve } from '../model/joints'
import { drawerPartName, groupParts, shortName } from '../model/groups'
import { useT } from '../i18n'

const additive = (e: MouseEvent) => e.shiftKey || e.ctrlKey || e.metaKey

/**
 * Scrolls the list to a row when it becomes selected – picked in the 3D view – unless the row
 * is already in sight. A cabinet's header goes to the top, so its parts show under it.
 */
function useReveal(active: boolean, block: ScrollLogicalPosition) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!active || !el) return
    const list = el.closest('.sidebar')?.getBoundingClientRect()
    const row = el.getBoundingClientRect()
    if (list && row.top >= list.top && row.bottom <= list.bottom) return
    el.scrollIntoView({ block, behavior: 'smooth' })
  }, [active, block])
  return ref
}

/** Eye button: shows/hides the given panels in the 3D view. Half-transparent when only some are hidden. */
function EyeToggle({ ids, label }: { ids: string[]; label: string }) {
  const hidden = useUiStore((s) => s.hidden)
  const setHidden = useUiStore((s) => s.setHidden)
  const t = useT().parts
  const count = ids.filter((id) => hidden.includes(id)).length
  const allHidden = ids.length > 0 && count === ids.length
  const state = allHidden ? 'hidden' : count > 0 ? 'mixed' : 'visible'
  return (
    <button
      className={`eye eye--${state}`}
      onClick={() => setHidden(ids, !allHidden)}
      title={allHidden ? t.show(label) : t.hide(label)}
      aria-label={allHidden ? t.show(label) : t.hide(label)}
      aria-pressed={allHidden}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {allHidden && <path d="M3 3l18 18" />}
      </svg>
    </button>
  )
}

function PartRow({ panel, project, label, depth }: { panel: Panel; project: Project; label: string; depth: number }) {
  const selected = useUiStore((s) => s.selection.includes(panel.id))
  // only a board picked alone: with a whole cabinet picked, its header is the one to show
  const alone = useUiStore((s) => s.selection.length === 1 && s.selection[0] === panel.id)
  const isHidden = useUiStore((s) => s.hidden.includes(panel.id))
  const select = useUiStore((s) => s.select)
  const t = useT().parts
  const c = cutPart(project, panel)
  const ref = useReveal(alone, 'nearest')
  return (
    <li ref={ref} className={isHidden ? 'part-row part-row--hidden' : 'part-row'}>
      <button
        className={selected ? 'part part--selected' : 'part'}
        style={{ paddingLeft: 6 + depth * 16 }}
        onClick={(e) => select(panel.id, additive(e))}
      >
        <span className="part__swatch" style={{ background: materialOf(project, panel).color }} />
        <span className="part__name" title={panel.name}>
          {label}
        </span>
        <span
          className="part__dims"
          title={t.sizeTitle(`${fmt(c.cutLength)} × ${fmt(c.cutWidth)}`, `${fmt(c.length)} × ${fmt(c.width)}`)}
        >
          {fmt(c.cutLength)} × {fmt(c.cutWidth)}
        </span>
      </button>
      <EyeToggle ids={[panel.id]} label={label} />
    </li>
  )
}

/** Group header: the caret folds the group, the label selects all of its parts. */
function GroupRow({
  label,
  detail,
  open,
  depth,
  ids,
  visibilityIds = ids,
  onToggle,
}: {
  label: string
  detail?: string
  open: boolean
  depth: number
  /** Panels selected by clicking the label. */
  ids: string[]
  /** Panels shown/hidden by the eye (a cabinet's eye also covers its drawers). */
  visibilityIds?: string[]
  onToggle: () => void
}) {
  const selection = useUiStore((s) => s.selection)
  const setSelection = useUiStore((s) => s.setSelection)
  const t = useT().parts
  const all = ids.length > 0 && ids.every((id) => selection.includes(id))
  const ref = useReveal(all && ids.length > 1, 'start')
  return (
    <li ref={ref} className={`group-row group-row--${depth}`}>
      <button className="group-row__caret" onClick={onToggle} aria-expanded={open} aria-label={open ? t.collapse : t.expand}>
        {open ? '▾' : '▸'}
      </button>
      <button
        className={all ? 'group-row__label group-row__label--selected' : 'group-row__label'}
        title={t.selectGroup}
        onClick={(e) => setSelection(additive(e) ? [...new Set([...selection, ...ids])] : ids)}
      >
        <span className="group-row__name" title={label}>
          {label}
        </span>
        {detail && <span className="group-row__detail">{detail}</span>}
      </button>
      <EyeToggle ids={visibilityIds} label={label} />
    </li>
  )
}

export function PartsList() {
  const project = useProjectStore((s) => s.project)
  const { common, parts: t } = useT()
  // the texts are deps too: warnings and group names come in the current language
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const warnings = useMemo(() => solve(project).warnings, [project, t])
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupParts(project), [project, t])
  const hidden = useUiStore((s) => s.hidden)
  const showAll = useUiStore((s) => s.showAll)
  const hiddenCount = project.panels.filter((p) => hidden.includes(p.id)).length
  // Folded state by group key; drawers start folded (many small parts), cabinets open.
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const isOpen = (key: string, openByDefault: boolean) => !(folded[key] ?? !openByDefault)
  const toggle = (key: string, openByDefault: boolean) => setFolded({ ...folded, [key]: isOpen(key, openByDefault) })

  // One flat list of rows: group headers followed by their (indented) parts.
  const rows: ReactNode[] = []
  const partRows = (panels: Panel[], depth: number, label: (name: string) => string) => {
    for (const p of panels) {
      rows.push(<PartRow key={p.id} panel={p} project={project} label={label(p.name)} depth={depth} />)
    }
  }
  for (const cab of groups.cabinets) {
    const open = isOpen(cab.key, true)
    rows.push(
      <GroupRow
        key={`cabinet-${cab.key}`}
        label={cab.label}
        detail={cab.size ? `${fmt(cab.size.x)} × ${fmt(cab.size.y)} × ${fmt(cab.size.z)}` : undefined}
        open={open}
        depth={0}
        ids={cab.panels.map((p) => p.id)}
        visibilityIds={[...cab.panels, ...cab.drawers.flatMap((d) => d.panels)].map((p) => p.id)}
        onToggle={() => toggle(cab.key, true)}
      />,
    )
    if (!open) continue
    partRows(cab.panels, 1, (n) => shortName(n, cab.prefix))
    for (const { drawer, panels } of cab.drawers) {
      const drawerOpen = isOpen(drawer.id, false)
      rows.push(
        <GroupRow
          key={`drawer-${drawer.id}`}
          label={shortName(drawer.name, cab.prefix)}
          detail={drawer.kind === 'doors' ? t.leaves(drawer.count) : common.pcsCount(drawer.count)}
          open={drawerOpen}
          depth={1}
          ids={panels.map((p) => p.id)}
          onToggle={() => toggle(drawer.id, false)}
        />,
      )
      if (drawerOpen) partRows(panels, 2, (n) => drawerPartName(n, drawer.name))
    }
  }
  if (groups.loose.length > 0) {
    rows.push(
      <GroupRow
        key="loose"
        label={t.loose}
        open={isOpen('loose', true)}
        depth={0}
        ids={groups.loose.map((p) => p.id)}
        onToggle={() => toggle('loose', true)}
      />,
    )
    if (isOpen('loose', true)) partRows(groups.loose, 1, (n) => n)
  }

  return (
    <aside className="sidebar sidebar--left">
      <h2 className="parts-head">
        <span>
          {t.heading} <span className="count">{project.panels.length}</span>
        </span>
        {hiddenCount > 0 && (
          <button className="small" onClick={showAll} title={t.showAllTitle}>
            {t.showAll(hiddenCount)}
          </button>
        )}
      </h2>
      {project.panels.length === 0 ? (
        <p className="hint">{t.empty}</p>
      ) : (
        <p className="hint">{t.hint}</p>
      )}
      <ul className="parts">{rows}</ul>
      {warnings.map((w) => (
        <p key={w} className="warning">
          {w}
        </p>
      ))}
    </aside>
  )
}
