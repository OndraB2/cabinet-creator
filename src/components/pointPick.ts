import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThree, type RootState } from '@react-three/fiber'
import type { Axis, Panel, Room, Vec3 } from '../model/types'
import { AXES, bbox, pmax, pmin } from '../model/geometry'
import { roomHit } from '../model/measure'

/** How close on screen (px) the pointer must come to a corner or an edge to catch it. */
const CORNER_PX = 14
const EDGE_PX = 10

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

/** The twelve edges of a box: corner pairs differing along one axis. */
const boxEdges = (min: Vec3, max: Vec3): [Vec3, Vec3][] => {
  const c = boxCorners(min, max)
  return [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [1, 2, 4].filter((bit) => !(i & bit)).map((bit): [Vec3, Vec3] => [c[i], c[i | bit]]))
}

const panelBox = (p: Panel) => ({
  min: { x: pmin(p, 'x'), y: pmin(p, 'y'), z: pmin(p, 'z') },
  max: { x: pmax(p, 'x'), y: pmax(p, 'y'), z: pmax(p, 'z') },
})

/** What points catch on: sets of corners in order of preference, then edges. */
export interface SnapTargets {
  corners: Vec3[][]
  edges: [Vec3, Vec3][]
}

/**
 * Corners and edges of the boards, and of whole groups of them (a cabinet with its fronts):
 * the outer corners of a group come first, before the corners of its boards that lie a few
 * millimetres off them.
 */
export function snapTargets(panels: Panel[], groups: Panel[][] = []): SnapTargets {
  const groupBoxes = groups.map((g) => bbox(g)).filter((b) => !!b)
  const boxes = panels.map(panelBox)
  return {
    corners: [groupBoxes.flatMap((b) => boxCorners(b.min, b.max)), boxes.flatMap((b) => boxCorners(b.min, b.max))],
    edges: [...groupBoxes, ...boxes].flatMap((b) => boxEdges(b.min, b.max)),
  }
}

function isPanel(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (o.userData.panelId) return true
  return false
}

/**
 * Whether a point can be seen: no board between it and the camera. A point on a board's own
 * corner or edge meets that board right at it, which still counts as seen.
 */
function visibility(camera: THREE.Camera, scene: THREE.Scene): (v: Vec3) => boolean {
  const boards: THREE.Object3D[] = []
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && isPanel(o)) boards.push(o)
  })
  const caster = new THREE.Raycaster()
  const eye = new THREE.Vector3()
  const look = camera.getWorldDirection(new THREE.Vector3())
  return (v) => {
    const target = new THREE.Vector3(v.x, v.y, v.z)
    // from the camera; with a parallel (front, side, top) view, from far back along the view
    if (camera instanceof THREE.OrthographicCamera) eye.copy(target).addScaledVector(look, -100000)
    else camera.getWorldPosition(eye)
    const dist = eye.distanceTo(target)
    caster.set(eye, target.clone().sub(eye).normalize())
    caster.far = dist - (1 + dist * 0.001)
    return caster.intersectObjects(boards, false).length === 0
  }
}

/** Ctrl (Cmd on a Mac) held: pick any point, nothing to catch on. */
export const freePick = (e: PointerEvent) => e.ctrlKey || e.metaKey

/**
 * The point picked with the pointer. Normally it catches on a corner or an edge of the boards
 * (`targets`) close to the pointer on screen and in sight – corners first, from the first set
 * that has one – and there is none away from them. With Ctrl held it is any point: on a panel, the room, or in
 * empty space on a plane through `from` – facing the camera, or level with `flat` – else on the
 * floor.
 */
export function pickPoint(
  e: PointerEvent,
  { camera, scene, raycaster, size, gl }: RootState,
  targets: SnapTargets,
  room: Room | undefined,
  from: Vec3 | null,
  flat = false,
): PointHit | null {
  const rect = gl.domElement.getBoundingClientRect()
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / size.width) * 2 - 1, -((e.clientY - rect.top) / size.height) * 2 + 1)
  raycaster.setFromCamera(ndc, camera)
  const { ray } = raycaster

  if (!freePick(e)) {
    const toScreen = screenOf({ camera, size })
    const pointer: [number, number] = [e.clientX - rect.left - size.width / 2, size.height / 2 - (e.clientY - rect.top)]
    const px = (v: Vec3) => {
      const [x, y] = toScreen(v)
      return Math.hypot(x - pointer[0], y - pointer[1])
    }
    const seen = visibility(camera, scene)
    // the nearest on screen that is not hidden behind a board
    const nearest = (candidates: Vec3[], within: number) =>
      candidates
        .map((v) => ({ v, d: px(v) }))
        .filter((c) => c.d < within)
        .sort((a, b) => a.d - b.d)
        .find((c) => seen(c.v))?.v
    for (const set of targets.corners) {
      const corner = nearest(set, CORNER_PX)
      if (corner) return { point: { ...corner }, normal: null }
    }
    // on each edge, the point nearest to the pointer's ray
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const q = new THREE.Vector3()
    const onEdges = targets.edges.map(([p0, p1]) => {
      ray.distanceSqToSegment(a.set(p0.x, p0.y, p0.z), b.set(p1.x, p1.y, p1.z), undefined, q)
      return toVec(q)
    })
    const onEdge = nearest(onEdges, EDGE_PX)
    return onEdge ? { point: onEdge, normal: null } : null
  }

  const panelHit = raycaster.intersectObjects(scene.children, true).find((h) => (h.object as THREE.Mesh).isMesh && isPanel(h.object))
  if (panelHit) {
    const n = panelHit.face ? panelHit.face.normal.clone().transformDirection(panelHit.object.matrixWorld) : null
    return { point: toVec(panelHit.point), normal: n ? AXES.reduce((a, b) => (Math.abs(n[b]) > Math.abs(n[a]) ? b : a)) : null }
  }
  const wall = roomHit(toVec(ray.origin), toVec(ray.direction), room)
  if (wall) return wall
  const level = !from || flat
  const plane = level
    ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -(from?.y ?? 0))
    : new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(from.x, from.y, from.z))
  const p = ray.intersectPlane(plane, new THREE.Vector3())
  return p && { point: toVec(p), normal: level ? 'y' : null }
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
