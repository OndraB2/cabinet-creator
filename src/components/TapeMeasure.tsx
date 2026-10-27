import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import type { Axis, Panel, Room, Vec3 } from '../model/types'
import { AXES, fmt } from '../model/geometry'
import { AXIS_COLOR, roomHit, snapPlanes, snapToPlanes, tapeAxis, tapeEnd } from '../model/measure'
import { MAX_TAPES, useUiStore, type Tape } from '../store/uiStore'

/** Snap distance on screen. */
const SNAP_PX = 8

interface Hover {
  point: Vec3
  /** Axis of the face pointed at, if any. */
  normal: Axis | null
}

const toVec = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z })
const tuple = (v: Vec3): THREE.Vector3Tuple => [v.x, v.y, v.z]
const mid = (a: Vec3, b: Vec3): THREE.Vector3Tuple => [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]
const length = (t: Tape) => Math.abs(t.to[t.axis] - t.from[t.axis])

/** Screen position in pixels of a point seen by the camera, for choosing the axis. */
const screenOf =
  ({ camera, size }: { camera: THREE.Camera; size: { width: number; height: number } }) =>
  (v: Vec3): [number, number] => {
    const p = new THREE.Vector3(v.x, v.y, v.z).project(camera)
    return [(p.x * size.width) / 2, (p.y * size.height) / 2]
  }

function isPanel(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (o.userData.panelId) return true
  return false
}

/** Tape line with its length; labels stay mounted and are only hidden (see Measures). */
function TapeLabel({ tape, live = false }: { tape: Tape | null; live?: boolean }) {
  return (
    <Html
      position={tape ? mid(tape.from, tape.to) : [0, 0, 0]}
      center
      zIndexRange={[30, 0]}
      style={{ pointerEvents: 'none', display: tape ? undefined : 'none' }}
    >
      <div
        className={`dim-label dim-label--tape${live ? ' dim-label--live' : ''}`}
        style={tape ? { borderColor: AXIS_COLOR[tape.axis], color: AXIS_COLOR[tape.axis] } : undefined}
      >
        {tape && `${tape.axis.toUpperCase()} ${fmt(length(tape))}`}
      </div>
    </Html>
  )
}

function Dot({ at, kind }: { at: Vec3 | null; kind: 'hover' | 'start' }) {
  return (
    <Html
      position={at ? tuple(at) : [0, 0, 0]}
      center
      zIndexRange={[31, 0]}
      style={{ pointerEvents: 'none', display: at ? undefined : 'none' }}
    >
      <div className={`tape-dot tape-dot--${kind}`} />
    </Html>
  )
}

/**
 * Tape measure: click a start and an end point; the distance is measured along one axis only
 * and both points snap onto panel faces (and the room's walls) near the pointer.
 */
export function TapeMeasure({ panels, room }: { panels: Panel[]; room: Room | undefined }) {
  const measuring = useUiStore((s) => s.measuring)
  const lock = useUiStore((s) => s.measureLock)
  const tapes = useUiStore((s) => s.tapes)
  const gl = useThree((s) => s.gl)
  const get = useThree((s) => s.get)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const [from, setFrom] = useState<Vec3 | null>(null)
  const [hover, setHover] = useState<Hover | null>(null)

  if (!measuring && (from || hover)) {
    setFrom(null)
    setHover(null)
  }

  // The pointer handlers read the latest values without being re-attached on every move.
  const planes = useMemo(() => snapPlanes(panels, room), [panels, room])
  const live = useRef({ planes, room, from, hover })
  useEffect(() => {
    live.current = { planes, room, from, hover }
  })

  useEffect(() => {
    if (!measuring) return
    const el = gl.domElement
    let down = { x: 0, y: 0 }

    const pick = (e: PointerEvent): Hover | null => {
      const { camera, scene, raycaster, size } = get()
      const rect = el.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / size.width) * 2 - 1, -((e.clientY - rect.top) / size.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const { ray } = raycaster
      const { planes, room, from } = live.current

      let hit: Hover | null = null
      const panelHit = raycaster.intersectObjects(scene.children, true).find((h) => (h.object as THREE.Mesh).isMesh && isPanel(h.object))
      if (panelHit) {
        const n = panelHit.face ? panelHit.face.normal.clone().transformDirection(panelHit.object.matrixWorld) : null
        hit = { point: toVec(panelHit.point), normal: n ? AXES.reduce((a, b) => (Math.abs(n[b]) > Math.abs(n[a]) ? b : a)) : null }
      } else {
        hit = roomHit(toVec(ray.origin), toVec(ray.direction), room)
        if (!hit) {
          // Into empty space: on a plane facing the camera through the start, else the floor.
          const plane = from
            ? new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(from.x, from.y, from.z))
            : new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
          const p = ray.intersectPlane(plane, new THREE.Vector3())
          hit = p && { point: toVec(p), normal: from ? null : 'y' }
        }
      }
      if (!hit) return null

      // SNAP_PX on screen, in millimetres at the hit point.
      const at = new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z)
      const threshold =
        camera instanceof THREE.OrthographicCamera
          ? SNAP_PX / camera.zoom
          : (SNAP_PX * 2 * camera.position.distanceTo(at) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2))) /
            size.height
      return { point: snapToPlanes(hit.point, planes, threshold), normal: hit.normal }
    }

    const onMove = (e: PointerEvent) => setHover(pick(e))
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      // a drag turns the view, it is not a click
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return
      const { from } = live.current
      if (e.button === 2) {
        setFrom(null)
        return
      }
      if (e.button !== 0) return
      const h = pick(e)
      if (!h) return
      if (!from) {
        setFrom(h.point)
        return
      }
      const axis = tapeAxis(from, h.point, h.normal, useUiStore.getState().measureLock, screenOf(get()))
      const to = tapeEnd(from, h.point, axis)
      if (Math.abs(to[axis] - from[axis]) > 0.05) useUiStore.getState().addTape({ from, to, axis })
      setFrom(null)
    }
    const onLeave = () => setHover(null)

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [measuring, gl, get])

  const current: Tape | null = (() => {
    if (!from || !hover) return null
    const axis = tapeAxis(from, hover.point, hover.normal, lock, screenOf({ camera, size }))
    return { from, to: tapeEnd(from, hover.point, axis), axis }
  })()
  // Dashed guide from the measured end to where the pointer actually is.
  const guide = current && AXES.some((a) => Math.abs(current.to[a] - hover!.point[a]) > 0.5)

  const line = (t: Tape, key: string | number, live = false) => (
    <Line
      key={key}
      points={[tuple(t.from), tuple(t.to)]}
      color={AXIS_COLOR[t.axis]}
      lineWidth={live ? 2 : 2.5}
      depthTest={false}
      renderOrder={10}
    />
  )

  return (
    <>
      {tapes.map((t, i) => line(t, i))}
      {current && line(current, 'live', true)}
      {current && guide && (
        <Line
          points={[tuple(current.to), tuple(hover!.point)]}
          color="#868e96"
          lineWidth={1}
          dashed
          dashSize={8}
          gapSize={6}
          depthTest={false}
          renderOrder={10}
        />
      )}
      {Array.from({ length: MAX_TAPES }, (_, i) => (
        <TapeLabel key={i} tape={tapes[i] ?? null} />
      ))}
      <TapeLabel tape={current} live />
      <Dot at={measuring ? from : null} kind="start" />
      <Dot at={measuring ? (hover?.point ?? null) : null} kind="hover" />
    </>
  )
}
