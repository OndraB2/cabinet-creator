import { useEffect, useMemo, useRef, useState } from 'react'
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
import type { Panel, Project, Room } from '../model/types'
import { bbox, fmt, materialOf, pcenter, pmax, pmin, faceAxes } from '../model/geometry'
import { movedProject, snapDelta } from '../model/snapping'
import { clearGaps } from '../model/measure'
import { pasteInside, planAt } from '../model/place'
import { buildDrawer, defaultDrawer, findCompartment } from '../model/drawers'
import { insertBetween } from '../model/insert'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { PanelMesh } from './PanelMesh'

/** Clicks right after a drag must not change the selection. */
let lastDragEnd = 0
const recentlyDragged = () => performance.now() - lastDragEnd < 300

function useDisplayProject(): Project {
  const project = useProjectStore((s) => s.project)
  const drag = useUiStore((s) => s.drag)
  return useMemo(() => (drag ? movedProject(project, drag.ids, drag.delta) : project), [project, drag])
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

function measureSlots(project: Project, selection: string[]): LabelSlot[] {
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
      text: `${isFace.has(a) ? '' : 'tl. '}${fmt(panel.size[a])}`,
      kind: 'dim',
    }
  })
  const gaps = clearGaps(project, panel).map((g): LabelSlot => {
    const from: THREE.Vector3Tuple = [g.from.x, g.from.y, g.from.z]
    const to: THREE.Vector3Tuple = [g.to.x, g.to.y, g.to.z]
    return {
      position: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
      text: `světlost ${fmt(g.value)}`,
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
  const slots = measureSlots(project, selection)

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
 * The room: floor and walls as one-sided planes facing inwards, so from outside you look
 * straight through a wall. Never picked by clicks. Labels stay mounted (see Measures).
 */
function RoomView({ room }: { room: Room | undefined }) {
  const on = !!room?.enabled
  const w = room?.width ?? 0
  const d = room?.depth ?? 0
  const h = room?.height ?? 0
  const walls: { key: string; show: boolean; position: THREE.Vector3Tuple; rotation: THREE.Vector3Tuple; size: [number, number] }[] = [
    { key: 'left', show: !!room?.walls.left, position: [0, h / 2, d / 2], rotation: [0, Math.PI / 2, 0], size: [d, h] },
    { key: 'right', show: !!room?.walls.right, position: [w, h / 2, d / 2], rotation: [0, -Math.PI / 2, 0], size: [d, h] },
    { key: 'back', show: !!room?.walls.back, position: [w / 2, h / 2, 0], rotation: [0, 0, 0], size: [w, h] },
    { key: 'front', show: !!room?.walls.front, position: [w / 2, h / 2, d], rotation: [0, Math.PI, 0], size: [w, h] },
  ]
  return (
    <>
      {on && (
        <>
          <mesh position={[w / 2, -1, d / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <planeGeometry args={[w, d]} />
            <meshStandardMaterial color="#e6dfd2" roughness={1} />
          </mesh>
          {walls
            .filter((x) => x.show)
            .map((x) => (
              <mesh key={x.key} position={x.position} rotation={x.rotation} raycast={() => null}>
                <planeGeometry args={x.size} />
                <meshStandardMaterial color="#f3f1ec" roughness={1} />
                <Edges color="#b9b4aa" />
              </mesh>
            ))}
        </>
      )}
      <Html position={[w / 2, 0, d]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none', display: on ? undefined : 'none' }}>
        <div className="dim-label dim-label--room">{`místnost ${fmt(w)}`}</div>
      </Html>
      <Html position={[0, 0, d / 2]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none', display: on ? undefined : 'none' }}>
        <div className="dim-label dim-label--room">{`hloubka ${fmt(d)}`}</div>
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
      label: `Vložit ${preview.length}×: ${sizeLabel(preview[0])}`,
      pastePoint: at,
    })
    return
  }

  if (ui.placing === 'drawer') {
    const refs = findCompartment(project, at)
    const taken = refs && project.drawers.some((d) => d.left === refs.left && d.below === refs.below && d.above === refs.above)
    const drawer = refs && !taken ? defaultDrawer(project, refs, ui.drawerPrefs) : null
    const build = drawer && buildDrawer(project, drawer)
    if (!drawer || !build) {
      ui.setPlaceHover(null)
      return
    }
    const fronts = build.panels.filter((p) => p.id.endsWith('_front'))
    const label = `${drawer.count}× šuplík, čelo ${fronts[0] ? sizeLabel(fronts[0]) : '?'}`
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
    ui.editDrawer(hover.drawer)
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

export function Viewport3D() {
  const project = useDisplayProject()
  const selection = useUiStore((s) => s.selection)
  const view = useUiStore((s) => s.view)
  const down = useRef({ x: 0, y: 0 })

  const placing = useUiStore((s) => s.placing)
  const hiddenIds = useUiStore((s) => s.hidden)
  const hidden = useMemo(() => new Set(hiddenIds), [hiddenIds])

  const onPanelClick = (panel: Panel) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 4 || recentlyDragged()) return
    if (useUiStore.getState().placing) placeAtHover()
    else useUiStore.getState().select(panel.id, e.shiftKey || e.ctrlKey || e.metaKey)
  }

  return (
    <div
      className={placing ? 'viewport-canvas viewport-canvas--placing' : 'viewport-canvas'}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY }
        // Working in the 3D view: leave any text field so keyboard shortcuts apply.
        const active = document.activeElement
        if (active instanceof HTMLElement && active.closest('input, select, textarea')) active.blur()
      }}
    >
      <Canvas
        onPointerMissed={(e) => {
          const moved = Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y)
          if (moved > 4 || recentlyDragged() || useUiStore.getState().placing) return
          useUiStore.getState().setSelection([])
        }}
      >
        <color attach="background" args={['#f4f5f7']} />
        {view === '3d' ? (
          <PerspectiveCamera makeDefault fov={40} near={10} far={200000} position={[1500, 1200, 2500]} />
        ) : (
          <OrthographicCamera makeDefault near={-1} far={200000} position={[0, 0, 10000]} />
        )}
        <OrbitControls makeDefault enableRotate={view === '3d'} enableDamping={false} />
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
        {project.panels.filter((p) => !hidden.has(p.id)).map((p) => (
          <PanelMesh
            key={p.id}
            panel={p}
            material={materialOf(project, p)}
            bands={project.bands}
            selected={selection.includes(p.id)}
            onClick={onPanelClick(p)}
            onPointerMove={placing ? hoverPlace : undefined}
            onPointerOut={placing ? () => useUiStore.getState().setPlaceHover(null) : undefined}
          />
        ))}
        <SelectionGizmo project={project} />
        <RoomView room={project.room} />
        <Measures project={project} />
        <PlacePreview />
      </Canvas>
    </div>
  )
}
