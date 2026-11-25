import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, PerspectiveCamera } from '@react-three/drei'
import type { Panel, Project } from '../model/types'
import { EPS, fmt, materialOf, pmax, pmin } from '../model/geometry'
import { createCarcass, type CarcassOptions } from '../model/templates'
import { useProjectStore } from '../store/projectStore'
import { useT } from '../i18n'
import { PanelMesh } from './PanelMesh'
import { ViewportBoundary } from './ViewportBoundary'
import { Dimension, LabelPositions } from './Dims3D'
import { add, labelAt, v, type Dim3 } from './dimPlacement'

/** What a field of the carcass dialog points at in the preview: a dimension or parts. */
export type CarcassKey =
  | 'width'
  | 'height'
  | 'depth'
  | 'backInset'
  | 'shelfSetback'
  | 'material'
  | 'bottom'
  | 'top'
  | 'back'
  | 'backMaterial'
  | 'shelves'
  | 'frontBand'

type Role = 'side' | 'bottom' | 'top' | 'back' | 'shelf'
type DimKey = 'width' | 'height' | 'depth' | 'backInset' | 'shelfSetback'

const DIM_COLOR: Record<DimKey, string> = {
  width: '#e8590c',
  height: '#7048e8',
  depth: '#1c7ed6',
  backInset: '#c2255c',
  shelfSetback: '#2f9e44',
}

/** How far dimension lines stand off the carcass (mm). */
const OFF = 80

/** The field a part answers to when pointed at. */
const PART_KEY: Record<Role, CarcassKey> = { side: 'material', bottom: 'bottom', top: 'top', back: 'back', shelf: 'shelves' }

interface Part {
  panel: Panel
  role: Role
}

/** Built at the origin, so its outer size runs from 0 to width / height / depth. */
function build(project: Project, o: CarcassOptions): { parts: Part[] } | { error: string } {
  const r = createCarcass({ ...project, panels: [], joints: [], drawers: [] }, o, v(0, 0, 0))
  if (typeof r === 'string') return { error: r }
  const role = (p: Panel): Role => {
    if (p.thicknessAxis === 'x') return 'side'
    if (p.thicknessAxis === 'z') return 'back'
    if (pmin(p, 'y') < EPS) return 'bottom'
    if (o.top !== 'none' && pmax(p, 'y') > o.height - EPS) return 'top'
    return 'shelf'
  }
  return { parts: r.panels.map((panel) => ({ panel, role: role(panel) })) }
}

/** Whether a part lights up for the field pointed at. */
function lit(part: Part, focus: CarcassKey | null): boolean {
  if (!focus) return false
  if (focus === 'material') return part.role !== 'back'
  if (focus === 'backMaterial') return part.role === 'back'
  if (focus === 'frontBand') return !!part.panel.edges['z+']
  return PART_KEY[part.role] === focus
}

function placeDims(parts: Part[], o: CarcassOptions): Dim3<DimKey>[] {
  const { width: W, height: H, depth: D } = o
  const dims: Dim3<DimKey>[] = [
    { key: 'width', a: v(0, 0, D), b: v(W, 0, D), off: v(0, -OFF, 0), value: W },
    { key: 'height', a: v(W, 0, D), b: v(W, H, D), off: v(OFF, 0, 0), value: H },
    { key: 'depth', a: v(W, H, 0), b: v(W, H, D), off: v(OFF, 0, 0), value: D },
  ]
  const back = parts.find((p) => p.role === 'back')?.panel
  if (back && o.back === 'overlay') {
    const [x, y, z] = [pmax(back, 'x'), pmin(back, 'y'), pmin(back, 'z')]
    dims.push({ key: 'backInset', a: v(x, y, z), b: v(W, y, z), off: v(0, -OFF, 0), value: W - x })
  }
  // on the top shelf, at its right end
  const shelf = parts.filter((p) => p.role === 'shelf').sort((a, b) => pmax(b.panel, 'y') - pmax(a.panel, 'y'))[0]?.panel
  if (shelf) {
    const [x, y, z] = [pmax(shelf, 'x'), pmax(shelf, 'y'), pmax(shelf, 'z')]
    dims.push({ key: 'shelfSetback', a: v(x, y, z), b: v(x, y, D), off: v(0, OFF / 2, 0), value: D - z })
  }
  return dims
}

/**
 * Frames the carcass with its dimensions: from the front right and above on opening, after
 * that from wherever the user turned it – only the distance follows the size.
 */
function Frame({ box }: { box: THREE.Box3 }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const invalidate = useThree((s) => s.invalidate)
  const framed = useRef(false)
  const key = [box.min.toArray(), box.max.toArray()].flat().map(Math.round).join()
  useEffect(() => {
    if (!controls) return
    const c = box.getCenter(new THREE.Vector3())
    const radius = box.getSize(new THREE.Vector3()).length() / 2
    const dist = (radius / Math.sin(THREE.MathUtils.degToRad(35 / 2))) * 0.95
    const dir = framed.current
      ? camera.position.clone().sub(controls.target).normalize()
      : new THREE.Vector3(0.75, 0.45, 1).normalize()
    framed.current = true
    controls.target.copy(c)
    camera.position.copy(c).addScaledVector(dir, dist)
    controls.update()
    invalidate()
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, controls])
  return null
}

function Carcass3D({ parts, dims, focus, onFocus }: { parts: Part[]; dims: Dim3<DimKey>[]; focus: CarcassKey | null; onFocus: (key: CarcassKey | null) => void }) {
  const project = useProjectStore((s) => s.project)
  const labels = useRef<Partial<Record<DimKey, HTMLDivElement | null>>>({})
  const move = (key: DimKey, x: number, y: number, visible: boolean) => {
    const el = labels.current[key]
    if (!el) return
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    el.style.visibility = visible ? 'visible' : 'hidden'
  }
  const box = useMemo(() => {
    const b = new THREE.Box3()
    for (const { panel: p } of parts) {
      b.expandByPoint(new THREE.Vector3(pmin(p, 'x'), pmin(p, 'y'), pmin(p, 'z')))
      b.expandByPoint(new THREE.Vector3(pmax(p, 'x'), pmax(p, 'y'), pmax(p, 'z')))
    }
    for (const dim of dims) {
      for (const q of [add(dim.a, dim.off), add(dim.b, dim.off)]) b.expandByPoint(new THREE.Vector3(q.x, q.y, q.z))
      b.expandByPoint(labelAt(dim).addScalar(25))
    }
    return b
  }, [parts, dims])

  return (
    <div className="drawer-3d">
      <Canvas frameloop="demand">
        <color attach="background" args={['#fafbfc']} />
        <PerspectiveCamera makeDefault fov={35} near={5} far={50000} />
        <OrbitControls makeDefault enableDamping={false} />
        <Frame box={box} />
        <ambientLight intensity={1.6} />
        <directionalLight position={[3000, 5000, 4000]} intensity={1.6} />
        <directionalLight position={[-3000, 2000, -2000]} intensity={0.6} />
        {parts.map((part) => (
          <PanelMesh
            key={part.panel.id}
            panel={part.panel}
            material={materialOf(project, part.panel)}
            bands={project.bands}
            selected={lit(part, focus)}
            onClick={() => {}}
            onPointerMove={(e) => {
              e.stopPropagation()
              onFocus(PART_KEY[part.role])
            }}
            onPointerOut={() => onFocus(null)}
          />
        ))}
        {dims.map((dim) => (
          <Dimension key={dim.key} dim={dim} color={DIM_COLOR[dim.key]} focus={focus} />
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

/**
 * The carcass the dialog would create, in 3D with its dimensions, to turn around with the
 * mouse, and a list of the dimensions under it. Pointing at a field, a dimension or a part
 * lights up both.
 */
export function CarcassPreview({
  options,
  focus,
  onFocus,
}: {
  options: CarcassOptions
  focus: CarcassKey | null
  onFocus: (key: CarcassKey | null) => void
}) {
  const { common, carcass: t } = useT()
  const project = useProjectStore((s) => s.project)
  const result = useMemo(() => build(project, options), [project, options])
  const parts = 'parts' in result ? result.parts : null
  const dims = useMemo(() => (parts ? placeDims(parts, options) : []), [parts, options])
  const label: Record<DimKey, string> = {
    width: common.width,
    height: common.height,
    depth: common.depth,
    backInset: t.preview.backInset,
    shelfSetback: t.preview.shelfSetback,
  }
  return (
    <div className="drawer-section">
      <h3>{t.preview.title}</h3>
      {'error' in result ? (
        <p className="warning">{result.error}</p>
      ) : (
        <ViewportBoundary>
          <Carcass3D parts={result.parts} dims={dims} focus={focus} onFocus={onFocus} />
        </ViewportBoundary>
      )}
      <ul className="drawer-section__legend">
        {dims.map((dm) => (
          <li
            key={dm.key}
            className={focus === dm.key ? 'lit' : undefined}
            onMouseEnter={() => onFocus(dm.key)}
            onMouseLeave={() => onFocus(null)}
          >
            <span>
              <i className="dim-dot" style={{ background: DIM_COLOR[dm.key] }} />
              {label[dm.key]}
            </span>
            <strong>{fmt(dm.value)} mm</strong>
          </li>
        ))}
      </ul>
      <p className="hint">{t.preview.hint}</p>
    </div>
  )
}
