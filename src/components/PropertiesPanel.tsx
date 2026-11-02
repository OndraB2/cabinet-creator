import { useMemo, useState } from 'react'
import type { Axis, Drawer, Face, Panel, Project } from '../model/types'
import { AXES, faceAxes, fmt, materialOf } from '../model/geometry'
import { buildCutList, cutPart } from '../model/cutlist'
import { jointBetween } from '../model/joints'
import { unitOf } from '../model/drawers'
import { handleResult } from '../store/actions'
import { cabinetOf, cabinetPrefix, selectedUnit, wholeCabinet } from '../model/names'
import { groupParts } from '../model/groups'
import { cabinetSize } from '../model/resize'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { NumInput } from './NumInput'
import { Rich } from './Rich'
import { ChevronRight, X } from 'lucide-react'
import { locale, useT } from '../i18n'
import { ic } from './ui'

const AXIS_NAME = { x: 'width', y: 'height', z: 'depth' } as const
const MIXED = '__mixed'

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
  const t = useT().props
  if (shown !== current) {
    setShown(current)
    setText(current)
  }
  const commit = () => {
    if (text.trim() !== current) useProjectStore.getState().renameCabinet(panel.id, text)
  }
  return (
    <label className="field" title={t.cabinetTitle}>
      <span>{t.cabinet}</span>
      <input
        value={text}
        placeholder={t.noPrefix}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}

/** Outer width, height and depth of the whole cabinet the panel belongs to. */
function CabinetSize({ panelId, project }: { panelId: string; project: Project }) {
  const { common, props: t } = useT()
  const size = cabinetSize(project, panelId)
  if (!size) return null
  return (
    <>
      <h3>{t.cabinetSize}</h3>
      <div className="cabinet-size">
        {AXES.map((a) => (
          <label key={a} className="field field--compact">
            <span>{common[AXIS_NAME[a]]}</span>
            <NumInput
              axis={a}
              value={Math.round(size[a] * 10) / 10}
              min={1}
              onCommit={(v) => handleResult(useProjectStore.getState().resizeCabinet(panelId, a, v))}
            />
          </label>
        ))}
      </div>
      <p className="hint">{t.cabinetSizeHint}</p>
    </>
  )
}

function PanelProperties({ panel, project }: { panel: Panel; project: Project }) {
  const store = useProjectStore.getState()
  const material = materialOf(project, panel)
  const part = cutPart(project, panel)
  const joints = project.joints.filter((j) => j.butt === panel.id || j.over === panel.id)
  const nameOf = (id: string) => project.panels.find((p) => p.id === id)?.name ?? '?'
  const { common, props: t } = useT()

  return (
    <div className="props">
      <h2 className="props__title">{panel.name}</h2>
      <label className="field">
        <span>{common.name}</span>
        <input value={panel.name} onChange={(e) => store.updatePanel(panel.id, (p) => (p.name = e.target.value))} />
      </label>
      {cabinetOf(project, panel.id).length > 1 && <CabinetName panel={panel} project={project} />}
      <label className="field">
        <span>{common.material}</span>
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
          <span className="finished__label">{t.cutSize}</span>
          <strong>
            {fmt(part.cutLength)} × {fmt(part.cutWidth)} × {fmt(part.thickness)}
          </strong>
        </div>
        <div>
          <span className="finished__label">{t.finishedSize}</span>
          <strong>
            {fmt(part.length)} × {fmt(part.width)}
          </strong>
        </div>
      </div>
      {panel.doorTrim ? (
        <p className="hint">{t.doorTrim(fmt(panel.doorTrim))}</p>
      ) : null}
      {!project.settings.deductBanding && (
        <p className="hint">{t.deductOff}</p>
      )}

      <h3>{t.sizeAndPosition}</h3>
      <div className="dims">
        <span />
        <span className="dims__head">{t.size}</span>
        <span className="dims__head">{t.position}</span>
        {AXES.map((a) => {
          const held = heldEnds(project, panel.id, a)
          const isThickness = a === panel.thicknessAxis
          return [
            <span key={`${a}l`} className="dims__label">
              {common[AXIS_NAME[a]]}
            </span>,
            <NumInput
              key={`${a}s`}
              axis={a}
              label={`${t.dim[a]} – ${t.size}`}
              value={panel.size[a]}
              min={1}
              disabled={isThickness || (held.min && held.max)}
              title={
                isThickness
                  ? t.thicknessFromMaterial
                  : held.min && held.max
                    ? t.sizeFromJoints
                    : undefined
              }
              onCommit={(v) => store.setDimension(panel.id, 'size', a, v)}
            />,
            <NumInput
              key={`${a}p`}
              axis={a}
              label={`${t.dim[a]} – ${t.position}`}
              value={panel.pos[a]}
              onCommit={(v) => store.setDimension(panel.id, 'pos', a, v)}
            />,
          ]
        })}
      </div>
      <p className="hint">{t.sizeHint}</p>

      <div className="row">
        <span className="row__label">{t.rotate}</span>
        {AXES.map((a) => (
          <button
            key={a}
            className="small"
            onClick={() => {
              if (joints.length && !confirm(t.confirmRotate)) return
              store.rotatePanel(panel.id, a)
            }}
          >
            {t.around(a.toUpperCase())}
          </button>
        ))}
      </div>

      {material.grain && (
        <label className="field">
          <span>{t.grain}</span>
          <select
            value={panel.grainAxis}
            onChange={(e) => store.updatePanel(panel.id, (p) => (p.grainAxis = e.target.value as Axis))}
          >
            {faceAxes(panel).map((a) => (
              <option key={a} value={a}>
                {t.grainDir[a]} – {fmt(panel.size[a])} mm
              </option>
            ))}
          </select>
        </label>
      )}

      <h3>{t.edges}</h3>
      <EdgesEditor panels={[panel]} project={project} />

      <h3>{t.joints}</h3>
      {joints.length === 0 && <p className="hint">{t.noJoints}</p>}
      <ul className="joints">
        {joints.map((j) => (
          <li key={j.id}>
            <span>
              {j.butt === panel.id ? (
                <>
                  {j.flush ? t.insetFrom : t.buttsOn} <strong>{nameOf(j.over)}</strong>
                </>
              ) : (
                <>
                  {j.flush ? t.flushedBy : t.overlaps} <strong>{nameOf(j.butt)}</strong>
                </>
              )}
            </span>
            {j.butt === panel.id && (
              <NumInput
                value={j.offset}
                min={0}
                title={j.flush ? t.insetTitle : t.gapTitle}
                onCommit={(v) => store.updateJoint(j.id, { offset: v })}
              />
            )}
            <button className="small icon" aria-label={t.removeJoint} data-tip={t.removeJoint} data-tip-align="end" onClick={() => store.deleteJoint(j.id)}>
              <X {...ic} size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A whole cabinet picked (double click, or its group in the parts list): its own settings. */
function CabinetProperties({ carcass, project }: { carcass: Panel[]; project: Project }) {
  const { common, parts, props: t } = useT()
  const first = carcass[0]
  const ids = new Set(carcass.map((p) => p.id))
  const drawers = project.drawers.filter((d) => ids.has(d.left))
  const label = groupParts(project).cabinets.find((c) => c.panels.includes(first))?.label
  return (
    <div className="props">
      <h2 className="props__title">
        {label} <span className="muted">{t.cabinetBoards(carcass.length)}</span>
      </h2>
      <CabinetName panel={first} project={project} />
      <CabinetSize panelId={first.id} project={project} />
      {drawers.length > 0 && (
        <>
          <h3>{t.cabinetUnits}</h3>
          <ul className="cabinet-units">
            {drawers.map((d) => (
              <li key={d.id}>
                <span>
                  {d.name} <span className="muted">{d.kind === 'doors' ? parts.leaves(d.count) : common.pcsCount(d.count)}</span>
                </span>
                <button className="small" onClick={() => useUiStore.getState().editDrawer(d)}>
                  {d.kind === 'doors' ? t.editDoors : t.editDrawers}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="hint">{t.cabinetHint}</p>
    </div>
  )
}

/** Open or close the drawer / door leaf this part belongs to (view only). */
function OpenToggle({ panel, kind }: { panel: Panel; kind: Drawer['kind'] }) {
  const unit = unitOf(panel.id)
  const open = useUiStore((s) => !!unit && s.opened.includes(unit))
  const { common, props: t } = useT()
  if (!unit) return null
  return (
    <button onClick={() => useUiStore.getState().toggleOpen([unit])} title={t.keyO}>
      {open ? common.close : kind === 'doors' ? t.openLeaf : t.pullOut}
    </button>
  )
}

/** Open or close every drawer / leaf of a unit (view only). */
function UnitOpenToggle({ drawer, project }: { drawer: Drawer; project: Project }) {
  const units = [...new Set(project.panels.filter((p) => p.drawerId === drawer.id).map((p) => unitOf(p.id)))].filter(
    (u): u is string => !!u,
  )
  const open = useUiStore((s) => units.some((u) => s.opened.includes(u)))
  const { common, props: t } = useT()
  return (
    <button onClick={() => useUiStore.getState().toggleOpen(units)} data-tip={t.keyO}>
      {open ? common.close : drawer.kind === 'doors' ? t.openLeaf : t.pullOut}
    </button>
  )
}

/** Drawer stack or doors: a generated part (its cut size), or the whole unit picked at once. */
function UnitProperties({ drawer, panel, project }: { drawer: Drawer; panel?: Panel; project: Project }) {
  const { toolbar, props: t } = useT()
  const part = panel && cutPart(project, panel)
  const count = project.panels.filter((p) => p.drawerId === drawer.id).length
  return (
    <div className="props">
      <h2 className="props__title">
        {panel ? panel.name : drawer.name}
        {!panel && <span className="muted">{toolbar.selectedBoards(count)}</span>}
      </h2>
      {part && (
        <div className="finished">
          <div>
            <span className="finished__label">{t.cutSize}</span>
            <strong>
              {fmt(part.cutLength)} × {fmt(part.cutWidth)} × {fmt(part.thickness)}
            </strong>
          </div>
          <div>
            <span className="finished__label">{t.finishedSize}</span>
            <strong>
              {fmt(part.length)} × {fmt(part.width)}
            </strong>
          </div>
        </div>
      )}
      {panel && <p className="hint">{t.partOf(drawer.kind === 'doors', drawer.name, drawer.count)}</p>}
      <div className="row">
        <button className="primary" onClick={() => useUiStore.getState().editDrawer(drawer)}>
          {drawer.kind === 'doors' ? t.editDoors : t.editDrawers}
        </button>
        {panel ? <OpenToggle panel={panel} kind={drawer.kind} /> : <UnitOpenToggle drawer={drawer} project={project} />}
        <button
          className="danger"
          onClick={() => {
            useProjectStore.getState().deleteDrawer(drawer.id)
            useUiStore.getState().setSelection([])
          }}
        >
          {drawer.kind === 'doors' ? t.deleteDoors : t.deleteDrawers}
        </button>
      </div>
    </div>
  )
}

/** Value shared by all the panels, or MIXED when they differ. */
function shared<T>(panels: Panel[], get: (p: Panel) => T): T | typeof MIXED {
  const first = get(panels[0])
  return panels.every((p) => get(p) === first) ? first : MIXED
}

/**
 * Edge banding drawn as the board's face: banded edges in ABS orange, the band of each edge
 * chosen next to it. Edits all the given panels at once (they share their faces).
 */
function EdgesEditor({ panels, project }: { panels: Panel[]; project: Project }) {
  const { common, props: t } = useT()
  const ids = panels.map((p) => p.id)
  const [a1, a2] = faceAxes(panels[0])
  // Vertical in the drawing: height when the face has it, else depth with the back at the top.
  const v = a1 === 'y' || a2 === 'y' ? 'y' : 'z'
  const h = a1 === v ? a2 : a1
  const faces = {
    top: (v === 'y' ? 'y+' : 'z-') as Face,
    bottom: (v === 'y' ? 'y-' : 'z+') as Face,
    left: `${h}-` as Face,
    right: `${h}+` as Face,
  }
  const value = (f: Face) => shared(panels, (p) => p.edges[f] ?? '')
  const banded = (f: Face) => value(f) !== ''

  // The face to scale, at most 52 units across.
  const size = panels.length === 1 ? panels[0].size : { x: 1, y: 1, z: 1 }
  const scale = 52 / Math.max(size[h], size[v])
  const w = Math.max(12, size[h] * scale)
  const ht = Math.max(12, size[v] * scale)
  const x0 = 32 - w / 2
  const y0 = 32 - ht / 2
  const edgeLine = (f: Face, x1: number, y1: number, x2: number, y2: number) => (
    <line className={banded(f) ? 'edges__edge edges__edge--banded' : 'edges__edge'} x1={x1} y1={y1} x2={x2} y2={y2} />
  )

  return (
    <div className="edges">
      {(Object.keys(faces) as (keyof typeof faces)[]).map((side) => {
        const f = faces[side]
        const current = value(f)
        return (
          <label key={side} className={`field edges__${side}`}>
            <span>{t.face[f]}</span>
            <select
              value={current}
              onChange={(e) =>
                useProjectStore.getState().updatePanels(ids, (p) => {
                  if (e.target.value) p.edges[f] = e.target.value
                  else delete p.edges[f]
                })
              }
            >
              {current === MIXED && (
                <option value={MIXED} disabled>
                  {t.mixed}
                </option>
              )}
              <option value="">{common.noBand}</option>
              {project.bands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )
      })}
      <div className="edges__board" aria-hidden>
        <svg viewBox="0 0 64 64" width="64" height="64">
          <rect className="edges__face" x={x0} y={y0} width={w} height={ht} />
          {edgeLine(faces.top, x0, y0, x0 + w, y0)}
          {edgeLine(faces.bottom, x0, y0 + ht, x0 + w, y0 + ht)}
          {edgeLine(faces.left, x0, y0, x0, y0 + ht)}
          {edgeLine(faces.right, x0 + w, y0, x0 + w, y0 + ht)}
        </svg>
      </div>
    </div>
  )
}

/** Several boards: what they share can be changed for all of them at once. */
function MultiProperties({ panels, project, selection }: { panels: Panel[]; project: Project; selection: string[] }) {
  const store = useProjectStore.getState()
  const { common, toolbar, props: t } = useT()
  const ids = panels.map((p) => p.id)
  const material = shared(panels, (p) => p.materialId)
  const sameFaces = panels.every((p) => p.thicknessAxis === panels[0].thicknessAxis)
  const grained = panels.every((p) => materialOf(project, p).grain)
  const grain = shared(panels, (p) => p.grainAxis)
  return (
    <div className="props">
      <h2 className="props__title">{toolbar.selectedBoards(panels.length)}</h2>
      <label className="field">
        <span>{common.material}</span>
        <select value={material} onChange={(e) => store.updatePanels(ids, (p) => (p.materialId = e.target.value))}>
          {material === MIXED && (
            <option value={MIXED} disabled>
              {t.mixed}
            </option>
          )}
          {project.materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      {sameFaces && grained && (
        <label className="field">
          <span>{t.grain}</span>
          <select value={grain} onChange={(e) => store.updatePanels(ids, (p) => (p.grainAxis = e.target.value as Axis))}>
            {grain === MIXED && (
              <option value={MIXED} disabled>
                {t.mixed}
              </option>
            )}
            {faceAxes(panels[0]).map((a) => (
              <option key={a} value={a}>
                {t.grainDir[a]}
              </option>
            ))}
          </select>
        </label>
      )}
      {sameFaces && (
        <>
          <h3>{t.edges}</h3>
          <EdgesEditor panels={panels} project={project} />
        </>
      )}
      <p className="hint">
        <Rich text={t.selected(panels.length)} /> {t.multiHint}
      </p>
      {panels.length === 2 && <PairActions project={project} selection={selection} />}
    </div>
  )
}

/** Nothing selected: the project in numbers, the guide folded under it. */
function ProjectSummary({ project }: { project: Project }) {
  const { common, cutList, props: t } = useT()
  const list = useMemo(() => buildCutList(project), [project])
  const cabinets = useMemo(() => groupParts(project).cabinets.length, [project])
  const n = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 2 })
  const empty = project.panels.length === 0
  return (
    <div className="props">
      {empty ? (
        <p className="hint">
          <Rich text={t.summaryEmpty} />
        </p>
      ) : (
        <>
          <h2 className="props__title">{t.summary}</h2>
          <dl className="summary-list">
            <dt>{t.summaryCabinets}</dt>
            <dd className="num">{cabinets}</dd>
            <dt>{t.summaryBoards}</dt>
            <dd className="num">{project.panels.length}</dd>
          </dl>
          <h3>{cutList.materialsHeading}</h3>
          <dl className="summary-list">
            {list.materialArea.map((m) => [
              <dt key={`${m.material.id}n`} title={m.material.name}>
                {m.material.name}
              </dt>,
              <dd key={`${m.material.id}v`} className="num">
                {common.pcsCount(m.parts)} · {n(m.area)} m²
              </dd>,
            ])}
          </dl>
          {list.bandLength.length > 0 && (
            <>
              <h3>{cutList.bandsHeading}</h3>
              <dl className="summary-list">
                {list.bandLength.map((b) => [
                  <dt key={`${b.band.id}n`}>
                    <span className="band__dot" style={{ background: b.band.color }} />
                    {b.band.name}
                  </dt>,
                  <dd key={`${b.band.id}v`} className="num">
                    {n(b.metres)} {cutList.runningMetres}
                  </dd>,
                ])}
              </dl>
            </>
          )}
        </>
      )}
      <details className="help" open={empty}>
        <summary>
          <ChevronRight {...ic} size={14} />
          {t.helpTitle}
        </summary>
        <ol>
          {t.help.map((item) => (
            <li key={item}>
              <Rich text={item} />
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}

/** Actions for exactly two selected boards: join them, swap the overlap, insert between. */
function PairActions({ project, selection }: { project: Project; selection: string[] }) {
  const store = useProjectStore.getState()
  const [a, b] = selection.map((id) => project.panels.find((p) => p.id === id))
  const t = useT().props
  if (!a || !b) return null
  const joined = !!jointBetween(project, a.id, b.id)
  const parallel = a.thicknessAxis === b.thicknessAxis
  return (
    <>
      <h3>{t.joints}</h3>
      <div className="row">
        <button
          disabled={joined || parallel}
          onClick={() => handleResult(store.join(a.id, b.id))}
          title={t.joinTitle}
        >
          {t.join}
        </button>
        <button disabled={!joined} onClick={() => handleResult(store.swap(a.id, b.id))} title={t.swapTitle}>
          {t.swap}
        </button>
        <button
          disabled={!parallel}
          onClick={() => useUiStore.getState().openDialog('insert')}
          title={t.insertBetweenTitle}
        >
          {t.insertBetween}
        </button>
      </div>
      <p className="hint">
        <Rich text={parallel ? t.parallelHint : joined ? t.joinedHint : t.joinHint(a.name, b.name)} />
      </p>
    </>
  )
}

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const selected = project.panels.filter((p) => selection.includes(p.id))
  const t = useT().props
  const carcass = wholeCabinet(project, selection)
  const unit = selectedUnit(project, selection)
  const single = selected.length === 1 ? selected[0] : null
  const singleUnit = single?.drawerId ? project.drawers.find((d) => d.id === single.drawerId) : undefined

  return (
    <aside className="sidebar sidebar--right" aria-label={t.heading}>
      {single &&
        (singleUnit ? (
          <UnitProperties drawer={singleUnit} panel={single} project={project} />
        ) : (
          <PanelProperties panel={single} project={project} />
        ))}
      {carcass && <CabinetProperties carcass={carcass} project={project} />}
      {unit && selected.length > 1 && <UnitProperties drawer={unit} project={project} />}
      {selected.length > 1 && !carcass && !unit && <MultiProperties panels={selected} project={project} selection={selection} />}
      {selected.length === 0 && <ProjectSummary project={project} />}
    </aside>
  )
}
