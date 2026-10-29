import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThree, type RootState } from '@react-three/fiber'
import type { Axis, Panel, Room, Vec3 } from '../model/types'
import { AXES, bbox, pmax, pmin } from '../model/geometry'
import { roomHit, snapToPlanes, type SnapPlanes } from '../model/measure'

/** Snap distance on screen. */
const SNAP_PX = 8
/** Corners catch the pointer from further away: picking a corner exactly is the usual aim. */
const CORNER_PX = 14

export interface PointHit {
  point: Vec3
  /** Axis of the face pointed at, if any. */
  normal: Axis | null
}

export const toVec = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z })
export const tuple = (v: Vec3): THREE.Vector3Tuple => [v.x, v.y, v.z]

/** Screen position in pixels of a point seen by the camera, for choosing the axis. */
export const screenOf =
  ({ camera, size }: { camera: THREE.Camera; size: { width: number; height: number } }) =>
  (v: Vec3): [number, number] => {
    const p = new THREE.Vector3(v.x, v.y, v.z).project(camera)
    return [(p.x * size.width) / 2, (p.y * size.height) / 2]
  }

const boxCorners = (min: Vec3, max: Vec3): Vec3[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
    x: i & 1 ? max.x : min.x,
    y: i & 2 ? max.y : min.y,
    z: i & 4 ? max.z : min.z,
  }))

/** The eight corners of each panel. */
export function panelCorners(panels: Panel[]): Vec3[] {
  return panels.flatMap((p) => boxCorners({ x: pmin(p, 'x'), y: pmin(p, 'y'), z: pmin(p, 'z') }, { x: pmax(p, 'x'), y: pmax(p, 'y'), z: pmax(p, 'z') }))
}

/** The eight outer corners of each group of panels (a whole cabinet with its fronts). */
export function groupCorners(groups: Panel[][]): Vec3[] {
  return groups.flatMap((g) => {
    const box = bbox(g)
    return box ? boxCorners(box.min, box.max) : []
  })
}

function isPanel(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (o.userData.panelId) return true
  return false
}

/**
 * The point under the pointer on a panel (or the room), snapped onto the `planes` near it –
 * onto faces, edges and corners. Into empty space it lies on a plane through `from` – facing
 * the camera, or level with `flat` – else on the floor. With `corners`, one close to the pointer
 * on screen wins outright – from the first set that has one, so the outer corners of a whole
 * cabinet can come before the corners of its boards that lie a few millimetres off them.
 */
export function pickPoint(
  e: PointerEvent,
  { camera, scene, raycaster, size, gl }: RootState,
  planes: SnapPlanes,
  room: Room | undefined,
  from: Vec3 | null,
  corners: Vec3[][] = [],
  flat = false,
): PointHit | null {
  const rect = gl.domElement.getBoundingClientRect()
  const toScreen = screenOf({ camera, size })
  const pointer: [number, number] = [e.clientX - rect.left - size.width / 2, size.height / 2 - (e.clientY - rect.top)]
  for (const set of corners) {
    let corner: Vec3 | null = null
    let best = CORNER_PX
    for (const c of set) {
      const [x, y] = toScreen(c)
      const d = Math.hypot(x - pointer[0], y - pointer[1])
      if (d < best) {
        best = d
        corner = c
      }
    }
    if (corner) return { point: { ...corner }, normal: null }
  }

  const ndc = new THREE.Vector2(((e.clientX - rect.left) / size.width) * 2 - 1, -((e.clientY - rect.top) / size.height) * 2 + 1)
  raycaster.setFromCamera(ndc, camera)
  const { ray } = raycaster

  let hit: PointHit | null = null
  const panelHit = raycaster.intersectObjects(scene.children, true).find((h) => (h.object as THREE.Mesh).isMesh && isPanel(h.object))
  if (panelHit) {
    const n = panelHit.face ? panelHit.face.normal.clone().transformDirection(panelHit.object.matrixWorld) : null
    hit = { point: toVec(panelHit.point), normal: n ? AXES.reduce((a, b) => (Math.abs(n[b]) > Math.abs(n[a]) ? b : a)) : null }
  } else {
    hit = roomHit(toVec(ray.origin), toVec(ray.direction), room)
    if (!hit) {
      const level = !from || flat
      const plane = level
        ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -(from?.y ?? 0))
        : new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(from.x, from.y, from.z))
      const p = ray.intersectPlane(plane, new THREE.Vector3())
      hit = p && { point: toVec(p), normal: level ? 'y' : null }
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

/** The click a tool has just used must not also select the panel under the pointer. */
let lastToolClick = 0
export const recentToolClick = () => performance.now() - lastToolClick < 300

interface PointerTool {
  move(e: PointerEvent): void
  /** Left click (not a drag, which turns the view). */
  click(e: PointerEvent): void
  rightClick(): void
  leave(): void
}

/** Pointer handlers on the canvas while `active`; they always see the latest `tool`. */
export function usePointerTool(active: boolean, tool: PointerTool) {
  const gl = useThree((s) => s.gl)
  const latest = useRef(tool)
  useEffect(() => {
    latest.current = tool
  })

  useEffect(() => {
    if (!active) return
    const el = gl.domElement
    let down = { x: 0, y: 0 }
    const onMove = (e: PointerEvent) => latest.current.move(e)
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return
      lastToolClick = performance.now()
      if (e.button === 2) latest.current.rightClick()
      else if (e.button === 0) latest.current.click(e)
    }
    const onLeave = () => latest.current.leave()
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
  }, [active, gl])
}
