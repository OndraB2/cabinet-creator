import { useState } from 'react'
import type { Axis, Drawer, Face, Panel, Project } from '../model/types'
import { AXES, faceAxes, fmt, materialOf } from '../model/geometry'
import { cutPart } from '../model/cutlist'
import { jointBetween } from '../model/joints'
import { unitOf } from '../model/drawers'
import { handleResult } from '../store/actions'
import { cabinetOf, cabinetPrefix, wholeCabinet } from '../model/names'
import { groupParts } from '../model/groups'
import { cabinetSize } from '../model/resize'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { NumInput } from './NumInput'
import { Rich } from './Rich'
import { useT } from '../i18n'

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
  const t = useT().props
  const size = cabinetSize(project, panelId)
  if (!size) return null
  return (
    <>
      <h3>{t.cabinetSize}</h3>
      <div className="cabinet-size">
        {AXES.map((a) => (
          <label key={a} className="field field--compact">
            <span>{t.dim[a]}</span>
            <NumInput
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
  const faces = faceAxes(panel).flatMap((a) => [`${a}-`, `${a}+`] as Face[])
  const joints = project.joints.filter((j) => j.butt === panel.id || j.over === panel.id)
  const nameOf = (id: string) => project.panels.find((p) => p.id === id)?.name ?? '?'
  const { common, props: t } = useT()

  return (
    <div className="props">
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
              {t.dim[a]}
            </span>,
            <NumInput
              key={`${a}s`}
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
            <NumInput key={`${a}p`} value={panel.pos[a]} onCommit={(v) => store.setDimension(panel.id, 'pos', a, v)} />,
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
      <div className="edges">
        {faces.map((f) => (
          <label key={f} className="field field--compact">
            <span>{t.face[f]}</span>
            <select
              value={panel.edges[f] ?? ''}
              onChange={(e) =>
                store.updatePanel(panel.id, (p) => {
                  if (e.target.value) p.edges[f] = e.target.value
                  else delete p.edges[f]
                })
              }
            >
              <option value="">{common.noBand}</option>
              {project.bands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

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
            <button className="small icon" title={t.removeJoint} onClick={() => store.deleteJoint(j.id)}>
              ✕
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
      <p>
        <strong>{label}</strong> – {t.cabinetBoards(carcass.length)}
      </p>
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

/** Drawer parts are generated: show their size and let the user edit the whole drawer stack. */
function DrawerPartProperties({ panel, project }: { panel: Panel; project: Project }) {
  const drawer = project.drawers.find((d) => d.id === panel.drawerId)
  const part = cutPart(project, panel)
  const t = useT().props
  if (!drawer) return null
  return (
    <div className="props">
      <p>
        <strong>{panel.name}</strong>
      </p>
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
      <p className="hint">{t.partOf(drawer.kind === 'doors', drawer.name, drawer.count)}</p>
      <div className="row">
        <OpenToggle panel={panel} kind={drawer.kind} />
        <button className="primary" onClick={() => useUiStore.getState().editDrawer(drawer)}>
          {drawer.kind === 'doors' ? t.editDoors : t.editDrawers}
        </button>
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

  return (
    <aside className="sidebar sidebar--right">
      <h2>{t.heading}</h2>
      {selected.length === 1 &&
        (selected[0].drawerId ? (
          <DrawerPartProperties panel={selected[0]} project={project} />
        ) : (
          <PanelProperties panel={selected[0]} project={project} />
        ))}
      {carcass && <CabinetProperties carcass={carcass} project={project} />}
      {selected.length > 1 && !carcass && (
        <div className="props">
          <p>
            <Rich text={t.selected(selected.length)} />
          </p>
          {selected.length === 2 && <PairActions project={project} selection={selection} />}
        </div>
      )}
      {selected.length === 0 && (
        <div className="props help">
          <p>
            <strong>{t.helpTitle}</strong>
          </p>
          <ol>
            {t.help.map((item) => (
              <li key={item}>
                <Rich text={item} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </aside>
  )
}
