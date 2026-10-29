import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Edges, Line, OrbitControls, PerspectiveCamera } from '@react-three/drei'
import type { Panel, Vec3 } from '../model/types'
import { fmt, materialOf, pcenter, pmax, pmin } from '../model/geometry'
import { DIM_COLOR, PART_KEY, type DrawerSection, type SectionKey, type SectionRole } from '../model/drawerSection'
import { useProjectStore } from '../store/projectStore'
import { PanelMesh } from './PanelMesh'
import { tuple } from './pointPick'

/** How far dimension lines stand off the drawer (mm). */
const OFF = 60

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z })

/** Part role from a generated drawer part id ("…_0_sideL" → side). */
function roleOf(p: Panel): SectionRole {
  const role = p.id.slice(p.id.lastIndexOf('_') + 1)
  return role === 'sideL' || role === 'sideR' ? 'side' : (role as SectionRole)
}

interface Dim3 {
  key: SectionKey
  /** The measured points and where the dimension line stands off from them. */
  a: Vec3
  b: Vec3
  off: Vec3
  value: number
}

/** Where each dimension of the section goes around the drawer in 3D. */
function placeDims(section: DrawerSection): Dim3[] {
  const find = (id: string) => section.panels.find((p) => p.id.endsWith(id))!
  const side = find('_sideR')
  const front = find('_front')
  const xR = pmax(side, 'x')
  const [z0, z1] = [pmin(side, 'z'), pmax(side, 'z')]
  const length = z1 - z0
  const below = section.floor.y0 - OFF / 2 - pmin(side, 'y')
  return section.dims.map((dm) => {
    const value = dm.to - dm.from
    const up = (x: number, z: number) => ({ a: v(x, dm.from, z), b: v(x, dm.to, z), off: v(OFF, 0, 0) })
    const place: Partial<Record<SectionKey, () => Omit<Dim3, 'key' | 'value'>>> = {
      frontHeight: () => up(pmax(front, 'x'), pmax(front, 'z')),
      boxHeight: () => up(xR, z0),
      bottomRaise: () => up(xR, z0 + length * 0.3),
      boxGap: () => up(xR, z0 + length * 0.6),
      runnerLength: () => ({ a: v(xR, pmin(side, 'y'), dm.from), b: v(xR, pmin(side, 'y'), dm.to), off: v(OFF, below, 0) }),
      free: () => ({ a: v(xR, pmin(side, 'y'), dm.from), b: v(xR, pmin(side, 'y'), dm.to), off: v(OFF, below, 0) }),
      sideInset: () => ({ a: v(dm.from, pmax(side, 'y'), z1 - 40), b: v(dm.to, pmax(side, 'y'), z1 - 40), off: v(0, OFF, 0) }),
      clearance: () => ({ a: v(dm.from, pmax(side, 'y'), z1 - 40), b: v(dm.to, pmax(side, 'y'), z1 - 40), off: v(0, OFF, 0) }),
    }
    return { key: dm.key, value, ...place[dm.key]!() }
  })
}

/** Beside the middle of the dimension line, further out: the number must not cover a short line. */
function labelAt(dim: Dim3): THREE.Vector3 {
  const a = add(dim.a, dim.off)
  const b = add(dim.b, dim.off)
  const out = new THREE.Vector3(dim.off.x, dim.off.y, dim.off.z).normalize().multiplyScalar(30)
  return new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).add(out)
}

/**
 * Keeps the dimension numbers (plain elements over the canvas) on their lines as the view
 * turns. Moved directly, without re-rendering; drei's Html loses a label now and then.
 */
function LabelPositions({
  dims,
  move,
}: {
  dims: Dim3[]
  /** Puts a label at a point on the canvas, or hides it (behind the camera). */
  move: (key: SectionKey, x: number, y: number, visible: boolean) => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => invalidate(), [dims, invalidate])
  useFrame(({ camera, size }) => {
    for (const dim of dims) {
      const p = labelAt(dim).project(camera)
      move(dim.key, ((p.x + 1) / 2) * size.width, ((1 - p.y) / 2) * size.height, p.z < 1)
    }
  })
  return null
}

/** A dot at a measured point or at an end of the dimension line. */
function Dot({ at, color, size, opacity }: { at: Vec3; color: string; size: number; opacity: number }) {
  return (
    <mesh position={tuple(at)} renderOrder={11} raycast={() => null}>
      <sphereGeometry args={[size, 12, 8]} />
      <meshBasicMaterial color={color} depthTest={false} transparent opacity={opacity} />
    </mesh>
  )
}

/**
 * A dimension in its own colour: dots on the two measured points, lines from them out to the
 * dimension line. With another one lit it steps back.
 */
function Dimension({ dim, focus }: { dim: Dim3; focus: SectionKey | null }) {
  const a2 = add(dim.a, dim.off)
  const b2 = add(dim.b, dim.off)
  const color = DIM_COLOR[dim.key] ?? '#495057'
  const lit = focus === dim.key
  const opacity = focus && !lit ? 0.25 : 1
  // always on top: the dimensions read through the carcass around the drawer
  const over = { depthTest: false, renderOrder: 10, transparent: true, opacity }
  return (
    <>
      <Line points={[tuple(dim.a), tuple(a2)]} color={color} lineWidth={lit ? 1.5 : 1} dashed dashSize={5} gapSize={3} {...over} />
      <Line points={[tuple(dim.b), tuple(b2)]} color={color} lineWidth={lit ? 1.5 : 1} dashed dashSize={5} gapSize={3} {...over} />
      <Line points={[tuple(a2), tuple(b2)]} color={color} lineWidth={lit ? 4 : 2.5} {...over} />
      {[dim.a, dim.b].map((p, i) => (
        <Dot key={`m${i}`} at={p} color={color} size={lit ? 5 : 3.5} opacity={opacity} />
      ))}
      {[a2, b2].map((p, i) => (
        <Dot key={`e${i}`} at={p} color={color} size={lit ? 4 : 3} opacity={opacity} />
      ))}
    </>
  )
}

/**
 * The lowest drawer in 3D, turned with the mouse: its parts as in the main view, the panels
 * around the compartment see-through, and the dimensions the dialog's fields set.
 */
export function Drawer3D({
  section,
  focus,
  onFocus,
}: {
  section: DrawerSection
  focus: SectionKey | null
  onFocus: (key: SectionKey | null) => void
}) {
  const project = useProjectStore((s) => s.project)
  const dims = useMemo(() => placeDims(section), [section])
  const labels = useRef<Record<string, HTMLDivElement | null>>({})
  const move = (key: SectionKey, x: number, y: number, visible: boolean) => {
    const el = labels.current[key]
    if (!el) return
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    el.style.visibility = visible ? 'visible' : 'hidden'
  }

  // Framed once on opening, so the view stays where the user turned it while fields change.
  const [target, position] = useMemo(() => {
    // the drawer together with its dimensions
    const box = new THREE.Box3()
    for (const p of section.panels) {
      box.expandByPoint(new THREE.Vector3(pmin(p, 'x'), pmin(p, 'y'), pmin(p, 'z')))
      box.expandByPoint(new THREE.Vector3(pmax(p, 'x'), pmax(p, 'y'), pmax(p, 'z')))
    }
    for (const dim of dims) {
      for (const q of [add(dim.a, dim.off), add(dim.b, dim.off)]) box.expandByPoint(new THREE.Vector3(q.x, q.y, q.z))
      // and the numbers beside them, with room for their width
      box.expandByPoint(labelAt(dim).addScalar(25))
    }
    const c = box.getCenter(new THREE.Vector3())
    const radius = box.getSize(new THREE.Vector3()).length() / 2
    const dist = (radius / Math.sin(THREE.MathUtils.degToRad(35 / 2))) * 0.95
    // from the right, where most dimensions stand, a little from the front and above
    return [c, c.clone().addScaledVector(new THREE.Vector3(1, 0.35, 0.6).normalize(), dist)]
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="drawer-3d">
      <Canvas frameloop="demand">
        <color attach="background" args={['#fafbfc']} />
        <PerspectiveCamera makeDefault fov={35} near={5} far={50000} position={position} />
        <OrbitControls makeDefault target={target} enableDamping={false} />
        <ambientLight intensity={1.6} />
        <directionalLight position={[3000, 5000, 4000]} intensity={1.6} />
        <directionalLight position={[-3000, 2000, -2000]} intensity={0.6} />
        {[...section.walls, section.floorPanel].map((p) => (
          <mesh key={p.id} position={[pcenter(p, 'x'), pcenter(p, 'y'), pcenter(p, 'z')]} raycast={() => null}>
            <boxGeometry args={[p.size.x, p.size.y, p.size.z]} />
            {/* the floor of the compartment a little more solid than its walls */}
            <meshBasicMaterial color="#8a94a6" transparent opacity={p === section.floorPanel ? 0.14 : 0.04} depthWrite={false} />
            {/* faint, so the dimensions stand out against them */}
            <Edges color="#dde1e7" />
          </mesh>
        ))}
        {section.panels.map((p) => {
          const key = PART_KEY[roleOf(p)]
          return (
            <PanelMesh
              key={p.id}
              panel={p}
              material={materialOf(project, p)}
              bands={project.bands}
              selected={focus === key}
              onClick={() => {}}
              onPointerMove={(e) => {
                e.stopPropagation()
                onFocus(key)
              }}
              onPointerOut={() => onFocus(null)}
            />
          )
        })}
        {dims.map((dim) => (
          <Dimension key={dim.key} dim={dim} focus={focus} />
        ))}
        <LabelPositions dims={dims} move={move} />
      </Canvas>
      {dims.map((dim) => (
        <div
          key={dim.key}
          ref={(el) => {
            labels.current[dim.key] = el
          }}
          className={focus === dim.key ? 'sec-label lit' : focus ? 'sec-label faded' : 'sec-label'}
          style={{ '--dim': DIM_COLOR[dim.key] } as CSSProperties}
          onMouseEnter={() => onFocus(dim.key)}
          onMouseLeave={() => onFocus(null)}
        >
          {fmt(dim.value)}
        </div>
      ))}
    </div>
  )
}
