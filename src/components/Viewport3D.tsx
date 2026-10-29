import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  Edges,
  Grid,
  Html,
  Line,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
  TransformControls,
} from '@react-three/drei'
import type { Panel, Project, Room, RoomWall } from '../model/types'
import { bbox, fmt, materialOf, pcenter, pmax, pmin, faceAxes } from '../model/geometry'
import { movedProject, snapDelta } from '../model/snapping'
import { clearGaps } from '../model/measure'
import { pasteInside, planAt } from '../model/place'
import {
  buildDrawer,
  cabinetSpan,
  defaultDrawer,
  extensionShare,
  findCompartment,
  hingeOf,
  sameRefs,
  unitOf,
} from '../model/drawers'
import { cabinetOf } from '../model/names'
import { insertBetween } from '../model/insert'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { selectCabinet } from '../store/actions'
import { PanelMesh } from './PanelMesh'
import { TapeMeasure } from './TapeMeasure'
import { DuplicateTool } from './DuplicateTool'
import { recentToolClick } from './pointPick'
import { tr, useT, type Messages } from '../i18n'

/** Clicks right after a drag must not change the selection. */
let lastDragEnd = 0
const recentlyDragged = () => performance.now() - lastDragEnd < 300

function useDisplayProject(): Project {
  const project = useProjectStore((s) => s.project)
  const drag = useUiStore((s) => s.drag)
  return useMemo(() => (drag ? movedProject(project, drag.ids, drag.delta) : project), [project, drag])
}

type Controls = { target: THREE.Vector3; update(): void }

/** Lowest the camera may fly to (mm above the floor). */
const FLOOR_CLEARANCE = 100

/**
 * Navigation on top of the orbit controls:
 * - zooming in close to the orbit point keeps flying forward instead of slowing to a crawl,
 * - double-click sets the orbit point to the board (or floor) under the pointer, and on a board
 *   selects its whole cabinet.
 */
function NavigationHelpers() {
  const gl = useThree((s) => s.gl)
  const get = useThree((s) => s.get)

  useEffect(() => {
    const el = gl.domElement
    const onWheel = (e: WheelEvent) => {
      const { camera, controls } = get()
      const c = controls as unknown as Controls | null
      if (!c || !(camera instanceof THREE.PerspectiveCamera) || e.deltaY >= 0) return
      const dist = camera.position.distanceTo(c.target)
      if (dist > 600) return
      // Close to the orbit point: move camera and orbit point forward together.
      const forward = new THREE.Vector3().subVectors(c.target, camera.position).normalize()
      let step = Math.min(400, Math.max(60, Math.abs(e.deltaY)))
      // Never fly through the floor.
      if (forward.y < 0) step = Math.min(step, (camera.position.y - FLOOR_CLEARANCE) / -forward.y)
      if (step <= 1) return
      camera.position.addScaledVector(forward, step)
      c.target.addScaledVector(forward, step)
      c.update()
    }
    const onDoubleClick = (e: MouseEvent) => {
      const { camera, controls, scene, raycaster, size } = get()
      const c = controls as unknown as Controls | null
      if (!c) return
      const rect = el.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / size.width) * 2 - 1, -((e.clientY - rect.top) / size.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      // Boards first (room surfaces are not pickable), then the floor.
      const hit = raycaster.intersectObjects(scene.children, true).find((h) => (h.object as THREE.Mesh).isMesh)
      const point = hit?.point ?? raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
      if (!point) return
      c.target.copy(point)
      c.update()
      // the tools use clicks for themselves
      const ui = useUiStore.getState()
      if (ui.placing || ui.measuring || ui.duplicating) return
      // the nearest board – the selection arrows or dimension lines may be hit before it
      const panelOf = (o: THREE.Object3D | null): string | undefined => {
        for (; o; o = o.parent) if (o.userData.panelId) return o.userData.panelId
      }
      const id = raycaster
        .intersectObjects(scene.children, true)
        .map((h) => panelOf(h.object))
        .find(Boolean)
      if (id) selectCabinet(id)
    }
    el.addEventListener('wheel', onWheel, { passive: true })
    el.addEventListener('dblclick', onDoubleClick)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('dblclick', onDoubleClick)
    }
  }, [gl, get])

  return null
}

function CameraRig() {
  const fitToken = useUiStore((s) => s.fitToken)
  const cameraKey = useThree((s) => s.camera.uuid)
  const controlsReady = useThree((s) => s.controls !== null)
  const get = useThree((s) => s.get)

  // Refit only on request or camera switch, not on every edit.
  useEffect(() => {
    const { camera, size } = get()
    const controls = get().controls as unknown as { target: THREE.Vector3; update(): void } | null
    if (!controls) return
    const view = useUiStore.getState().view
    const { panels, room } = useProjectStore.getState().project
    const box = bbox(panels) ?? { min: { x: 0, y: 0, z: 0 }, max: { x: 600, y: 720, z: 560 } }
    if (room?.enabled) {
      // Frame the whole room together with anything standing outside it.
      box.min = { x: Math.min(box.min.x, 0), y: Math.min(box.min.y, 0), z: Math.min(box.min.z, 0) }
      box.max = { x: Math.max(box.max.x, room.width), y: Math.max(box.max.y, room.height), z: Math.max(box.max.z, room.depth) }
    }
    const c = new THREE.Vector3(
      (box.min.x + box.max.x) / 2,
      (box.min.y + box.max.y) / 2,
      (box.min.z + box.max.z) / 2,
    )
    const ext = new THREE.Vector3(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z)
    const far = 20000 + ext.length()

    if (camera instanceof THREE.OrthographicCamera) {
      const [dir, up, w, h] =
        view === 'front'
          ? [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), ext.x, ext.y]
          : view === 'side'
            ? [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), ext.z, ext.y]
            : [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), ext.x, ext.z]
      camera.up.copy(up)
      camera.position.copy(c).addScaledVector(dir, far / 2)
      camera.zoom = Math.min(size.width / (w * 1.3 + 100), size.height / (h * 1.3 + 100))
      camera.updateProjectionMatrix()
    } else if (camera instanceof THREE.PerspectiveCamera) {
      camera.up.set(0, 1, 0)
      const radius = Math.max(ext.length() / 2, 300)
      const dist = (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05
      camera.position.copy(c).addScaledVector(new THREE.Vector3(0.75, 0.55, 1.3).normalize(), dist)
    }
    controls.target.copy(c)
    controls.update()
  }, [fitToken, cameraKey, controlsReady, get])

  return null
}

function SelectionGizmo({ project }: { project: Project }) {
  const selection = useUiStore((s) => s.selection)
  const dragging = useUiStore((s) => s.drag !== null)
  const [pivot, setPivot] = useState<THREE.Group | null>(null)
  const start = useRef<THREE.Vector3 | null>(null)
  const camera = useThree((s) => s.camera)
  const height = useThree((s) => s.size.height)

  const selected = project.panels.filter((p) => selection.includes(p.id) && !p.drawerId)
  const box = bbox(selected)

  useEffect(() => {
    if (!pivot || !box || dragging) return
    pivot.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2)
  })

  /** Snap distance worth ~10 screen pixels, in millimetres. */
  const snapThreshold = () => {
    if (camera instanceof THREE.OrthographicCamera) return 10 / camera.zoom
    const cam = camera as THREE.PerspectiveCamera
    const dist = cam.position.distanceTo(pivot!.position)
    return (10 * 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / height
  }

  return (
    <>
      <group ref={setPivot} />
      {pivot && box && (
        <TransformControls
          object={pivot}
          mode="translate"
          size={0.8}
          onMouseDown={() => {
            start.current = pivot.position.clone()
          }}
          onObjectChange={() => {
            if (!start.current) return
            const raw = pivot.position.clone().sub(start.current)
            const ids = selected.map((p) => p.id)
            const d = snapDelta(useProjectStore.getState().project, ids, raw, snapThreshold())
            pivot.position.set(start.current.x + d.x, start.current.y + d.y, start.current.z + d.z)
            useUiStore.getState().setDrag({ ids, delta: d })
          }}
          onMouseUp={() => {
            const drag = useUiStore.getState().drag
            start.current = null
            lastDragEnd = performance.now()
            useUiStore.getState().setDrag(null)
            if (drag) useProjectStore.getState().movePanels(drag.ids, drag.delta)
          }}
        />
      )}
    </>
  )
}

interface LabelSlot {
  position: THREE.Vector3Tuple
  text: string
  kind: 'dim' | 'gap'
  line?: [THREE.Vector3Tuple, THREE.Vector3Tuple]
}

/** 3 dimensions + 2 gaps. */
const LABEL_SLOTS = 5

function measureSlots(project: Project, selection: string[], t: Messages['view']): LabelSlot[] {
  if (selection.length !== 1) return []
  const panel = project.panels.find((p) => p.id === selection[0])
  if (!panel) return []

  // Label the three edges meeting at the front-bottom-left corner.
  const corner = { x: pmin(panel, 'x'), y: pmin(panel, 'y'), z: pmax(panel, 'z') }
  const isFace = new Set(faceAxes(panel))
  const dims = (['x', 'y', 'z'] as const).map((a): LabelSlot => {
    const p = { ...corner, [a]: pcenter(panel, a) }
    return {
      position: [p.x, p.y, p.z],
      text: `${isFace.has(a) ? '' : `${t.thicknessShort} `}${fmt(panel.size[a])}`,
      kind: 'dim',
    }
  })
  const gaps = clearGaps(project, panel).map((g): LabelSlot => {
    const from: THREE.Vector3Tuple = [g.from.x, g.from.y, g.from.z]
    const to: THREE.Vector3Tuple = [g.to.x, g.to.y, g.to.z]
    return {
      position: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
      text: `${t.clearance} ${fmt(g.value)}`,
      kind: 'gap',
      line: [from, to],
    }
  })
  return [...dims, ...gaps]
}

/**
 * Dimensions of the selected panel and clear gaps to its neighbours. The Html labels stay
 * mounted and are only hidden: unmounting drei's Html mid-render trips a React 19 warning.
 */
function Measures({ project }: { project: Project }) {
  const selection = useUiStore((s) => s.selection)
  const slots = measureSlots(project, selection, useT().view)

  return (
    <>
      {Array.from({ length: LABEL_SLOTS }, (_, i) => {
        const slot = slots[i]
        return (
          <Html
            key={i}
            position={slot?.position ?? [0, 0, 0]}
            center
            zIndexRange={[10, 0]}
            style={{ pointerEvents: 'none', display: slot ? undefined : 'none' }}
          >
            <div className={`dim-label dim-label--${slot?.kind ?? 'dim'}`}>{slot?.text}</div>
          </Html>
        )
      })}
      {slots.map(
        (slot, i) =>
          slot.line && (
            <Line key={i} points={slot.line} color="#d6336c" lineWidth={2} dashed dashSize={10} gapSize={6} />
          ),
      )}
    </>
  )
}

/**
 * Wall placement in the room. Each wall is drawn in its own 2D frame (u along the wall seen
 * from inside, v up) and turned so it faces into the room.
 */
function wallFrame(room: Room, wall: RoomWall) {
  const { width: w, depth: d } = room
  switch (wall) {
    case 'back':
      return { position: [0, 0, 0] as THREE.Vector3Tuple, rotationY: 0, length: w, toU: (a: number) => a }
    case 'front':
      return { position: [w, 0, d] as THREE.Vector3Tuple, rotationY: Math.PI, length: w, toU: (a: number) => w - a }
    case 'left':
      return { position: [0, 0, d] as THREE.Vector3Tuple, rotationY: Math.PI / 2, length: d, toU: (a: number) => d - a }
    case 'right':
      return { position: [w, 0, 0] as THREE.Vector3Tuple, rotationY: -Math.PI / 2, length: d, toU: (a: number) => a }
  }
}

/**
 * One wall with holes for its windows and doors, plus their frames, glass and door leaves.
 * Windows and doors show even when the wall itself is switched off, and from both sides.
 */
function WallView({ room, wall, showWall }: { room: Room; wall: RoomWall; showWall: boolean }) {
  const frame = wallFrame(room, wall)
  const openings = room.openings
    .filter((o) => o.wall === wall)
    .map((o) => {
      // Clip to the wall so a mistyped size cannot break the wall shape.
      const [a0, a1] = [frame.toU(o.offset), frame.toU(o.offset + o.width)].sort((x, y) => x - y)
      const u0 = Math.max(1, a0)
      const u1 = Math.min(frame.length - 1, a1)
      const v0 = Math.max(o.sill, 0)
      const v1 = Math.min(o.sill + o.height, room.height - 1)
      return { o, u0, u1, v0, v1 }
    })
    .filter((x) => x.u1 - x.u0 > 1 && x.v1 - x.v0 > 1)

  const geometry = useMemo(() => {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(frame.length, 0)
    shape.lineTo(frame.length, room.height)
    shape.lineTo(0, room.height)
    shape.closePath()
    for (const { u0, u1, v0, v1 } of openings) {
      // A door hole reaches the floor: lift it a hair so the shape stays a proper hole.
      const hole = new THREE.Path()
      const b = Math.max(v0, 0.5)
      hole.moveTo(u0, b)
      hole.lineTo(u0, v1)
      hole.lineTo(u1, v1)
      hole.lineTo(u1, b)
      hole.closePath()
      shape.holes.push(hole)
    }
    return new THREE.ShapeGeometry(shape)
    // openings are derived from room; recompute when the room changes
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [room, wall])

  const FRAME = 60
  return (
    <group position={frame.position} rotation={[0, frame.rotationY, 0]}>
      {showWall && (
        <mesh geometry={geometry} raycast={() => null}>
          <meshStandardMaterial color="#f3f1ec" roughness={1} />
          <Edges color="#b9b4aa" />
        </mesh>
      )}
      {openings.map(({ o, u0, u1, v0, v1 }) => {
        const cu = (u0 + u1) / 2
        const cv = (v0 + v1) / 2
        const ow = u1 - u0
        const oh = v1 - v0
        return (
          <group key={o.id}>
            {/* Frame: a box around the opening reaching into the wall. */}
            <mesh position={[cu, cv, -FRAME / 2]} raycast={() => null}>
              <boxGeometry args={[ow, oh, FRAME]} />
              <meshStandardMaterial color="#ffffff" side={THREE.BackSide} roughness={0.8} />
              <Edges color={o.kind === 'window' ? '#6d8fb3' : '#8a6a46'} />
            </mesh>
            {o.kind === 'window' ? (
              <mesh position={[cu, cv, -FRAME / 2]} raycast={() => null}>
                <planeGeometry args={[ow - 20, oh - 20]} />
                <meshStandardMaterial color="#a9cbe6" transparent opacity={0.45} roughness={0.1} side={THREE.DoubleSide} />
              </mesh>
            ) : (
              <mesh position={[cu, cv, -FRAME + 5]} raycast={() => null}>
                <planeGeometry args={[ow - 10, oh - 5]} />
                <meshStandardMaterial color="#c4a27c" roughness={0.9} side={THREE.DoubleSide} />
              </mesh>
            )}
          </group>
        )
      })}
    </group>
  )
}

/**
 * The room: floor and walls as one-sided surfaces facing inwards, so from outside you look
 * straight through a wall. Never picked by clicks. Labels stay mounted (see Measures).
 */
function RoomView({ room }: { room: Room | undefined }) {
  const on = !!room?.enabled
  const w = room?.width ?? 0
  const d = room?.depth ?? 0
  const t = useT().view
  return (
    <>
      {room && on && (
        <>
          <mesh position={[w / 2, -1, d / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <planeGeometry args={[w, d]} />
            <meshStandardMaterial color="#e6dfd2" roughness={1} />
          </mesh>
          {(['left', 'back', 'right', 'front'] as const)
            .filter((wall) => room.walls[wall] || room.openings.some((o) => o.wall === wall))
            .map((wall) => (
              <WallView key={wall} room={room} wall={wall} showWall={room.walls[wall]} />
            ))}
        </>
      )}
      <Html position={[w / 2, 0, d]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none', display: on ? undefined : 'none' }}>
        <div className="dim-label dim-label--room">{`${t.room} ${fmt(w)}`}</div>
      </Html>
      <Html position={[0, 0, d / 2]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none', display: on ? undefined : 'none' }}>
        <div className="dim-label dim-label--room">{`${t.roomDepth} ${fmt(d)}`}</div>
      </Html>
    </>
  )
}

/** Ghost of what a click would insert. The label stays mounted (see Measures). */
function PlacePreview() {
  const hover = useUiStore((s) => s.placeHover)
  const box = hover ? bbox(hover.preview) : null
  const center: THREE.Vector3Tuple = box
    ? [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z]
    : [0, 0, 0]
  return (
    <>
      {hover?.preview.map((p) => (
        <mesh key={p.id} position={[pcenter(p, 'x'), pcenter(p, 'y'), pcenter(p, 'z')]} raycast={() => null}>
          <boxGeometry args={[p.size.x, p.size.y, p.size.z]} />
          <meshBasicMaterial color="#2f9e44" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      ))}
      <Html position={center} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none', display: hover ? undefined : 'none' }}>
        <div className="dim-label dim-label--place">{hover?.label}</div>
      </Html>
    </>
  )
}

const sizeLabel = (p: Panel) => {
  const [u, v] = faceAxes(p)
  return `${fmt(p.size[u])} × ${fmt(p.size[v])}`
}

/** Work out what would be inserted where the pointer is. */
function hoverPlace(e: ThreeEvent<PointerEvent>) {
  const ui = useUiStore.getState()
  if (!ui.placing) return
  e.stopPropagation()
  // Step just off the hovered face so the point lies in the space in front of it.
  const point = e.point.clone()
  if (e.face) point.addScaledVector(e.face.normal, 0.5)
  const at = { x: point.x, y: point.y, z: point.z }
  const project = useProjectStore.getState().project

  if (ui.placing === 'paste') {
    const r = ui.clipboard && pasteInside(project, at, ui.clipboard)
    if (!r || typeof r === 'string') {
      ui.setPlaceHover(null)
      return
    }
    const preview = r.project.panels.filter((p) => r.newIds.includes(p.id))
    ui.setPlaceHover({
      key: JSON.stringify(preview.map((p) => [p.pos, p.size])),
      preview,
      label: tr().view.pastePreview(preview.length, sizeLabel(preview[0])),
      pastePoint: at,
    })
    return
  }

  if (ui.placing === 'doors') {
    const pick = findCompartment(project, at)
    if (!pick) {
      ui.setPlaceHover(null)
      return
    }
    // Doors cover the whole cabinet, unless it already has drawers: then just the compartment.
    const hasDrawers = project.drawers.some(
      (d) => d.kind !== 'doors' && cabinetOf(project, pick.left).some((p) => p.id === d.left),
    )
    const refs = hasDrawers ? pick : cabinetSpan(project, pick)
    const doors = defaultDrawer(project, refs, ui.doorPrefs, 'doors')
    const build = buildDrawer(project, doors)
    if (!build || build.panels.length === 0 || project.drawers.some((d) => sameRefs(d, refs))) {
      ui.setPlaceHover(null)
      return
    }
    const label = tr().view.doorsPreview(build.panels.length, sizeLabel(build.panels[0]))
    ui.setPlaceHover({ key: JSON.stringify([refs, build.panels.map((p) => [p.pos, p.size])]), preview: build.panels, label, drawer: doors, pick })
    return
  }

  if (ui.placing === 'drawer') {
    const refs = findCompartment(project, at)
    const taken = refs && project.drawers.some((d) => sameRefs(d, refs))
    const drawer = refs && !taken ? defaultDrawer(project, refs, ui.drawerPrefs) : null
    const build = drawer && buildDrawer(project, drawer)
    if (!drawer || !build) {
      ui.setPlaceHover(null)
      return
    }
    const fronts = build.panels.filter((p) => p.id.endsWith('_front'))
    const label = tr().view.drawersPreview(drawer.count, fronts[0] ? sizeLabel(fronts[0]) : '?')
    ui.setPlaceHover({ key: JSON.stringify([refs, build.panels.map((p) => [p.pos, p.size])]), preview: build.panels, label, drawer })
    return
  }

  const plan = planAt(project, at, ui.placing, ui.placePrefs)
  const result = plan && insertBetween(project, plan.a, plan.b, plan.options)
  if (!plan || !result || typeof result === 'string') {
    ui.setPlaceHover(null)
    return
  }
  const preview = result.project.panels.filter((p) => result.newIds.includes(p.id))
  const key = JSON.stringify([plan.a, plan.b, preview.map((p) => [p.pos, p.size])])
  const label =
    preview.length > 1
      ? `${preview.length}× ${plan.options.name}: ${sizeLabel(preview[0])}`
      : `${plan.options.names?.[0] ?? plan.options.name}: ${sizeLabel(preview[0])}`
  ui.setPlaceHover({ plan, preview, key, label })
}

function placeAtHover() {
  const ui = useUiStore.getState()
  const hover = ui.placeHover
  if (!hover) return
  if (hover.drawer) {
    // Drawers have many settings: confirm them in the dialog.
    ui.setPlacing(null)
    ui.editDrawer(hover.drawer, hover.pick)
    return
  }
  if (hover.pastePoint && ui.clipboard) {
    const r = useProjectStore.getState().paste(hover.pastePoint, ui.clipboard)
    if (typeof r === 'string') ui.notify(r)
    ui.setPlaceHover(null)
    return
  }
  if (!hover.plan) return
  const r = useProjectStore.getState().insertBetween(hover.plan.a, hover.plan.b, hover.plan.options)
  if (typeof r === 'string') ui.notify(r)
  ui.setPlaceHover(null)
}

/**
 * Shows an open drawer pulled out or an open door swung 90° around its hinge. View only:
 * the panel itself stays where it is in the project.
 */
function OpenTransform({
  project,
  panel,
  opened,
  children,
}: {
  project: Project
  panel: Panel
  opened: Set<string>
  children: ReactNode
}) {
  const unit = panel.drawerId ? unitOf(panel.id) : null
  const drawer = unit && opened.has(unit) ? project.drawers.find((d) => d.id === panel.drawerId) : undefined
  if (!unit || !drawer) return <>{children}</>

  if (drawer.kind === 'doors') {
    const hinge = hingeOf(drawer, Number(unit.slice(unit.lastIndexOf('_') + 1)))
    // Pivot on the back edge at the hinge side; the free edge swings to the front.
    const pivot: THREE.Vector3Tuple = [hinge === 'left' ? pmin(panel, 'x') : pmax(panel, 'x'), 0, pmin(panel, 'z')]
    return (
      <group position={pivot} rotation={[0, hinge === 'left' ? -Math.PI / 2 : Math.PI / 2, 0]}>
        <group position={[-pivot[0], 0, -pivot[2]]}>{children}</group>
      </group>
    )
  }
  const side = project.panels.find((p) => p.id === `${unit}_sideL`)
  const out = (side?.size.z ?? 400) * extensionShare(drawer)
  return <group position={[0, 0, out]}>{children}</group>
}

export function Viewport3D() {
  const project = useDisplayProject()
  const selection = useUiStore((s) => s.selection)
  const view = useUiStore((s) => s.view)
  const down = useRef({ x: 0, y: 0 })

  const placing = useUiStore((s) => s.placing)
  const measuring = useUiStore((s) => s.measuring)
  const duplicating = useUiStore((s) => !!s.duplicating)
  const hiddenIds = useUiStore((s) => s.hidden)
  const hidden = useMemo(() => new Set(hiddenIds), [hiddenIds])
  const openedIds = useUiStore((s) => s.opened)
  const opened = useMemo(() => new Set(openedIds), [openedIds])

  const onPanelClick = (panel: Panel) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    // the tape measure and duplicating handle their own clicks
    const ui = useUiStore.getState()
    if (e.delta > 4 || recentlyDragged() || recentToolClick() || ui.measuring || ui.duplicating) return
    if (ui.placing) placeAtHover()
    else ui.select(panel.id, e.shiftKey || e.ctrlKey || e.metaKey)
  }

  return (
    <div
      className={placing || measuring || duplicating ? 'viewport-canvas viewport-canvas--placing' : 'viewport-canvas'}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY }
        // Working in the 3D view: leave any text field so keyboard shortcuts apply.
        const active = document.activeElement
        if (active instanceof HTMLElement && active.closest('input, select, textarea')) active.blur()
      }}
    >
      <Canvas
        onPointerMissed={(e) => {
          // a double click counts as missed on boards without a handler of their own; it selects the cabinet
          if (e.type === 'dblclick') return
          const moved = Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y)
          const ui = useUiStore.getState()
          if (moved > 4 || recentlyDragged() || recentToolClick() || ui.placing || ui.measuring || ui.duplicating) return
          useUiStore.getState().setSelection([])
        }}
      >
        <color attach="background" args={['#f4f5f7']} />
        {view === '3d' ? (
          <PerspectiveCamera makeDefault fov={40} near={10} far={200000} position={[1500, 1200, 2500]} />
        ) : (
          <OrthographicCamera makeDefault near={-1} far={200000} position={[0, 0, 10000]} />
        )}
        <OrbitControls
          makeDefault
          enableRotate={view === '3d'}
          enableDamping={false}
          zoomToCursor
          zoomSpeed={1.5}
          minDistance={50}
          maxDistance={200000}
        />
        <NavigationHelpers />
        <CameraRig />
        <ambientLight intensity={1.6} />
        <directionalLight position={[3000, 5000, 4000]} intensity={1.6} />
        <directionalLight position={[-3000, 2000, -2000]} intensity={0.6} />
        <Grid
          infiniteGrid
          cellSize={100}
          sectionSize={1000}
          cellColor="#d5d8de"
          sectionColor="#b3b8c2"
          fadeDistance={30000}
          position={[0, -0.5, 0]}
        />
        {project.panels
          .filter((p) => !hidden.has(p.id))
          .map((p) => (
            <OpenTransform key={p.id} project={project} panel={p} opened={opened}>
              <PanelMesh
                panel={p}
                material={materialOf(project, p)}
                bands={project.bands}
                selected={selection.includes(p.id)}
                onClick={onPanelClick(p)}
                onPointerMove={placing ? hoverPlace : undefined}
                onPointerOut={placing ? () => useUiStore.getState().setPlaceHover(null) : undefined}
              />
            </OpenTransform>
          ))}
        <SelectionGizmo project={project} />
        <RoomView room={project.room} />
        <Measures project={project} />
        <PlacePreview />
        <TapeMeasure panels={project.panels.filter((p) => !hidden.has(p.id))} room={project.room} />
        <DuplicateTool project={project} />
      </Canvas>
    </div>
  )
}
