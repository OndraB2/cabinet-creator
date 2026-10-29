import { useMemo } from 'react'
import type { Panel } from '../model/types'
import { AXES, EPS, materialOf, pcenter, pmax, pmin } from '../model/geometry'
import { emptyProject } from '../model/defaults'
import { insertCabinet, type CabinetTemplate } from '../model/cabinetFile'

/** Oblique view: the depth runs back up to the right at this angle, shortened by K. */
const ANGLE = (35 * Math.PI) / 180
const K = 0.5
const DX = K * Math.cos(ANGLE)
const DY = K * Math.sin(ANGLE)

/** A point on the drawing; y grows downwards in SVG. */
const at = (x: number, y: number, z: number): [number, number] => [x - DX * z, -(y - DY * z)]

/** Colour made lighter (f > 0) or darker (f < 0). */
function shade(hex: string, f: number): string {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex
  const n = parseInt(full.slice(1, 7), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)))
  return `rgb(${c.join(' ')})`
}

/** Front, top and right face of a board, as polygons. */
function faces(p: Panel): [number, number][][] {
  const [x0, x1, y0, y1, z0, z1] = [pmin(p, 'x'), pmax(p, 'x'), pmin(p, 'y'), pmax(p, 'y'), pmin(p, 'z'), pmax(p, 'z')]
  return [
    [at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1)],
    [at(x0, y1, z1), at(x1, y1, z1), at(x1, y1, z0), at(x0, y1, z0)],
    [at(x1, y0, z1), at(x1, y0, z0), at(x1, y1, z0), at(x1, y1, z1)],
  ]
}

/** Towards the viewer of this view: (DX, DY, 1). Larger is closer. */
const depth = (p: Panel) => DX * pcenter(p, 'x') + DY * pcenter(p, 'y') + pcenter(p, 'z')

/** `a` lies wholly on the far side of `b` along some axis, so it can never cover `b`. */
const behind = (a: Panel, b: Panel) => AXES.some((ax) => pmax(a, ax) <= pmin(b, ax) + EPS)

/**
 * Boards in drawing order, furthest first. The viewer looks from the right, above and front,
 * so a board wholly left of, below or behind another is drawn before it – a long carcass side
 * then covers the small drawer parts inside, which the distance of the centres alone gets
 * wrong. Boards with no such order between them (they do not overlap on the drawing) keep the
 * order of their centres; so does anything left in a cycle.
 */
function drawingOrder(panels: Panel[]): Panel[] {
  const byCentre = [...panels].sort((a, b) => depth(a) - depth(b))
  const after = new Map(byCentre.map((p) => [p, [] as Panel[]]))
  const waiting = new Map(byCentre.map((p) => [p, 0]))
  for (const a of byCentre) {
    for (const b of byCentre) {
      if (a !== b && behind(a, b) && !behind(b, a)) {
        after.get(a)!.push(b)
        waiting.set(b, waiting.get(b)! + 1)
      }
    }
  }
  const out: Panel[] = []
  const left = new Set(byCentre)
  while (left.size) {
    const next = byCentre.find((p) => left.has(p) && waiting.get(p) === 0) ?? byCentre.find((p) => left.has(p))!
    left.delete(next)
    out.push(next)
    for (const b of after.get(next)!) waiting.set(b, waiting.get(b)! - 1)
  }
  return out
}

/**
 * A saved cabinet drawn a little from the side, so it reads as a box: fronts as they are, the
 * depth running back up to the right, tops lighter and sides darker. Boards further from the
 * viewer are drawn first, so fronts and doors cover what is behind them.
 */
export function CabinetPreview({ cabinet, size = 64 }: { cabinet: CabinetTemplate; size?: number }) {
  const drawing = useMemo(() => {
    // built into an empty project: the drawers and doors get their parts back
    const project = insertCabinet(emptyProject(), cabinet, { x: 0, y: 0, z: 0 }).project
    const boards = drawingOrder(project.panels).map((p) => ({ id: p.id, color: materialOf(project, p).color, faces: faces(p) }))
    const points = boards.flatMap((b) => b.faces.flat())
    const xs = points.map(([x]) => x)
    const ys = points.map(([, y]) => y)
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    return { boards, box }
  }, [cabinet])

  if (!drawing.boards.length) return null
  const { boards, box } = drawing
  const pad = Math.max(box.w, box.h) * 0.05
  const line = Math.max(box.w, box.h) / 220
  return (
    <svg
      className="cabinet-preview"
      width={size}
      height={size}
      viewBox={`${box.x - pad} ${box.y - pad} ${box.w + 2 * pad} ${box.h + 2 * pad}`}
      aria-hidden
    >
      {boards.map((b) =>
        b.faces.map((f, i) => (
          <polygon
            key={`${b.id}-${i}`}
            points={f.map((q) => q.join(',')).join(' ')}
            fill={i === 0 ? b.color : shade(b.color, i === 1 ? 0.35 : -0.25)}
            stroke="#495057"
            strokeWidth={line}
            strokeLinejoin="round"
          />
        )),
      )}
    </svg>
  )
}
