import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import type { Vec3 } from '../model/types'
import { tuple } from './pointPick'
import { add, labelAt, type Dim3 } from './dimPlacement'

/** Shared by the 3D previews in the dialogs (drawer, carcass): dimensions drawn around parts. */

/**
 * Keeps the dimension numbers (plain elements over the canvas) on their lines as the view
 * turns. Moved directly, without re-rendering; drei's Html loses a label now and then.
 */
export function LabelPositions<K extends string>({
  dims,
  move,
}: {
  dims: Dim3<K>[]
  /** Puts a label at a point on the canvas, or hides it (behind the camera). */
  move: (key: K, x: number, y: number, visible: boolean) => void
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
export function Dimension({ dim, color, focus }: { dim: Dim3; color: string; focus: string | null }) {
  const a2 = add(dim.a, dim.off)
  const b2 = add(dim.b, dim.off)
  const lit = focus === dim.key
  const opacity = focus && !lit ? 0.25 : 1
  // always on top: the dimensions read through the panels around them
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
