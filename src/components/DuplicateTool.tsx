import { useMemo, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import type { Panel, Project, Vec3 } from '../model/types'
import { AXES, EPS, bbox, fmt, pcenter } from '../model/geometry'
import { AXIS_COLOR } from '../model/measure'
import { duplicatePanels } from '../model/duplicate'
import { movedProject } from '../model/snapping'
import { groupParts } from '../model/groups'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { handleResult } from '../store/actions'
import { Dot } from './TapeMeasure'
import { pickPoint, snapTargets, tuple, usePointerTool } from './pointPick'

/** Move from the base point to `target`, only along the locked axis if there is one. */
function offsetTo(base: Vec3, target: Vec3, lock: 'x' | 'y' | 'z' | null): Vec3 {
  const d = { x: target.x - base.x, y: target.y - base.y, z: target.z - base.z }
  return lock ? { x: 0, y: 0, z: 0, [lock]: d[lock] } : d
}

/**
 * Duplicating with a base point: click a point on the selected panels, then the point it should
 * go to; the copy is moved by the difference. Points snap like the tape measure's. In `move`
 * mode the panels themselves go there (placing a cabinet inserted from the library).
 */
export function DuplicateTool({ project, shown }: { project: Project; shown: Panel[] }) {
  const duplicating = useUiStore((s) => s.duplicating)
  const lock = useUiStore((s) => s.measureLock)
  const get = useThree((s) => s.get)
  const [hover, setHover] = useState<Vec3 | null>(null)

  if (!duplicating && hover) setHover(null)

  const base = duplicating?.base ?? null
  // The base point catches on the panels being copied – with the fronts and doors of their
  // drawers, the corners one sees – the target on everything. The outer corners of whole
  // cabinets come first: putting a cabinet corner to corner is the usual aim.
  const targets = useMemo(() => {
    const ids = duplicating?.ids ?? []
    const drawers = new Set(project.drawers.filter((d) => ids.includes(d.left)).map((d) => d.id))
    // where they show: open drawers and doors are picked on as they are drawn
    const byId = new Map(shown.map((p) => [p.id, p]))
    const show = (ps: Panel[]) => ps.map((p) => byId.get(p.id) ?? p)
    const panels = base ? shown : shown.filter((p) => ids.includes(p.id) || (p.drawerId && drawers.has(p.drawerId)))
    const groups = base
      ? groupParts(project).cabinets.map((c) => show([...c.panels, ...c.drawers.flatMap((d) => d.panels)]))
      : [panels]
    return snapTargets(panels, groups)
  }, [project, shown, duplicating?.ids, base])
  const pick = (e: PointerEvent) => pickPoint(e, get(), targets, project.room, base, true)?.point ?? null

  usePointerTool(!!duplicating, {
    move: (e) => setHover(pick(e)),
    click(e) {
      const ui = useUiStore.getState()
      const point = pick(e)
      if (!duplicating || !point) return
      if (!base) {
        ui.setDuplicating({ ...duplicating, base: point })
        return
      }
      const offset = offsetTo(base, point, ui.measureLock)
      if (AXES.every((a) => Math.abs(offset[a]) < EPS)) return
      ui.setDuplicating(null)
      if (duplicating.mode !== 'copy') {
        useProjectStore.getState().movePanels(duplicating.ids, offset)
        ui.setSelection(duplicating.ids)
      } else handleResult(useProjectStore.getState().duplicatePanels(duplicating.ids, offset))
    },
    // back to picking the base point
    rightClick: () => duplicating && useUiStore.getState().setDuplicating({ ...duplicating, base: null }),
    leave: () => setHover(null),
  })

  const offset = base && hover ? offsetTo(base, hover, lock) : null
  const offsetKey = offset && AXES.map((a) => Math.round(offset[a] * 10)).join()
  const preview = useMemo(() => {
    if (!duplicating || !offset) return []
    if (duplicating.mode !== 'copy') {
      // the panels that end up somewhere else: the moved ones with their drawer parts
      const before = new Map(project.panels.map((p) => [p.id, p.pos]))
      const moved = movedProject(project, duplicating.ids, offset).panels
      return moved.filter((p) => AXES.some((a) => Math.abs(p.pos[a] - (before.get(p.id)?.[a] ?? Infinity)) > EPS))
    }
    const before = new Set(project.panels.map((p) => p.id))
    return duplicatePanels(project, duplicating.ids, offset).project.panels.filter((p) => !before.has(p.id))
    // offset changes identity on every move; its rounded key is what matters
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [project, duplicating, offsetKey])
  const box = bbox(preview)
  const end = base && offset ? { x: base.x + offset.x, y: base.y + offset.y, z: base.z + offset.z } : null
  const moved = offset ? AXES.filter((a) => Math.abs(offset[a]) >= 0.05) : []

  return (
    <>
      {preview.map((p) => (
        <mesh key={p.id} position={[pcenter(p, 'x'), pcenter(p, 'y'), pcenter(p, 'z')]} raycast={() => null}>
          <boxGeometry args={[p.size.x, p.size.y, p.size.z]} />
          <meshBasicMaterial color="#7c5cff" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      ))}
      {base && end && (
        <Line
          points={[tuple(base), tuple(end)]}
          color={lock ? AXIS_COLOR[lock] : '#6741d9'}
          lineWidth={2}
          dashed
          dashSize={10}
          gapSize={6}
          depthTest={false}
          renderOrder={10}
        />
      )}
      <Html
        position={box ? [(box.min.x + box.max.x) / 2, box.max.y, box.max.z] : [0, 0, 0]}
        center
        zIndexRange={[20, 0]}
        style={{ pointerEvents: 'none', display: box && moved.length ? undefined : 'none' }}
      >
        <div className="dim-label dim-label--place">
          {moved.map((a) => `${a.toUpperCase()} ${offset![a] > 0 ? '+' : ''}${fmt(offset![a])}`).join('  ')}
        </div>
      </Html>
      <Dot at={duplicating ? base : null} kind="start" />
      <Dot at={duplicating ? (end ?? hover) : null} kind="hover" />
    </>
  )
}
