import { useMemo, useRef, type CSSProperties } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { Edges, OrbitControls, PerspectiveCamera } from '@react-three/drei'
import type { Panel } from '../model/types'
import { fmt, materialOf, pcenter, pmax, pmin } from '../model/geometry'
import { DIM_COLOR, PART_KEY, type DrawerSection, type SectionKey, type SectionRole } from '../model/drawerSection'
import { useProjectStore } from '../store/projectStore'
import { PanelMesh } from './PanelMesh'
import { Dimension, LabelPositions } from './Dims3D'
import { add, labelAt, v, type Dim3 as Dim3Of } from './dimPlacement'

/** How far dimension lines stand off the drawer (mm). */
const OFF = 60

/** Part role from a generated drawer part id ("…_0_sideL" → side). */
function roleOf(p: Panel): SectionRole {
  const role = p.id.slice(p.id.lastIndexOf('_') + 1)
  return role === 'sideL' || role === 'sideR' ? 'side' : (role as SectionRole)
}

type Dim3 = Dim3Of<SectionKey>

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
          <Dimension key={dim.key} dim={dim} color={DIM_COLOR[dim.key] ?? '#495057'} focus={focus} />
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
