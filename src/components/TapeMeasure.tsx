import { useMemo, useState } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import type { Panel, Room, Vec3 } from '../model/types'
import { AXES, fmt } from '../model/geometry'
import { AXIS_COLOR, snapPlanes, tapeAxis, tapeEnd } from '../model/measure'
import { MAX_TAPES, useUiStore, type Tape } from '../store/uiStore'
import { pickPoint, screenOf, tuple, usePointerTool, type PointHit } from './pointPick'

const mid = (a: Vec3, b: Vec3): THREE.Vector3Tuple => [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]
const length = (t: Tape) => Math.abs(t.to[t.axis] - t.from[t.axis])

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

export function Dot({ at, kind }: { at: Vec3 | null; kind: 'hover' | 'start' }) {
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
  const get = useThree((s) => s.get)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const [from, setFrom] = useState<Vec3 | null>(null)
  const [hover, setHover] = useState<PointHit | null>(null)

  if (!measuring && (from || hover)) {
    setFrom(null)
    setHover(null)
  }

  const planes = useMemo(() => snapPlanes(panels, room), [panels, room])
  const pick = (e: PointerEvent) => pickPoint(e, get(), planes, room, from)

  usePointerTool(measuring, {
    move: (e) => setHover(pick(e)),
    click(e) {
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
    },
    rightClick: () => setFrom(null),
    leave: () => setHover(null),
  })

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
