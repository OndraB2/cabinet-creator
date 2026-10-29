import type { CSSProperties } from 'react'
import { fmt } from '../model/geometry'
import { DIM_COLOR, PART_KEY, readableScale, type DrawerSection as Section, type SectionDim, type SectionKey } from '../model/drawerSection'
import { useT } from '../i18n'
import { Drawer3D } from './Drawer3D'
import { ViewportBoundary } from './ViewportBoundary'

const W = 340
const H = 230
/** Room for the dimension columns and rows around the drawing. */
const LEFT = 86
const RIGHT = 40
const TOP = 10
const BOTTOM = 40
/** Vertical dimensions, from the drawing outwards on the left (the front height goes right). */
const COLUMN: Partial<Record<SectionKey, number>> = { bottomRaise: 0, boxGap: 1, boxHeight: 2 }

interface Props {
  section: Section
  focus: SectionKey | null
  onFocus: (key: SectionKey | null) => void
}

/** Names of the dimensions: the same as their fields in the dialog. */
function useDimLabels(): Record<SectionKey, string> {
  const { drawer: t } = useT()
  return {
    frontHeight: t.section.frontHeight,
    boxHeight: t.section.boxHeight,
    bottomRaise: t.bottomRaise,
    boxGap: t.gapBelow,
    runnerLength: t.runnerLength,
    free: t.section.free,
    sideInset: t.sideInset,
    clearance: t.clearance,
    front: '',
    box: '',
    wallF: '',
    bottom: '',
  }
}

/**
 * The lowest drawer in 3D with its dimensions, to turn around with the mouse (a 2D side
 * section without WebGL), and a list of the dimensions under it. Pointing at a dimension or a
 * part lights it up together with its field in the dialog.
 */
export function DrawerPreview(props: Props) {
  const { drawer: t } = useT()
  const label = useDimLabels()
  const { section, focus, onFocus } = props
  return (
    <div className="drawer-section">
      <h3>{t.section.title}</h3>
      <ViewportBoundary fallback={<SideSection {...props} />}>
        <Drawer3D {...props} />
      </ViewportBoundary>
      <ul className="drawer-section__legend">
        {section.dims.map((dm) => (
          <li
            key={dm.key}
            className={focus === dm.key ? 'lit' : undefined}
            style={{ '--dim': DIM_COLOR[dm.key] } as CSSProperties}
            onMouseEnter={() => onFocus(dm.key)}
            onMouseLeave={() => onFocus(null)}
          >
            <span>
              <i className="dim-dot" style={{ background: DIM_COLOR[dm.key] }} />
              {label[dm.key]}
            </span>
            <strong>{fmt(dm.to - dm.from)} mm</strong>
          </li>
        ))}
      </ul>
      <p className="hint">{t.section.hint}</p>
    </div>
  )
}

/**
 * Side section of the lowest drawer: the back on the left, the front on the right. Drawn to a
 * readable scale (see readableScale) – the numbers are the real sizes.
 */
function SideSection({ section, focus, onFocus }: Props) {
  const { drawer: t } = useT()
  const label = useDimLabels()
  const { parts, floor } = section
  // across the width does not show in a side view
  const dims = section.dims.filter((dm) => dm.axis !== 'x')
  const zs = [section.back, section.front, ...parts.flatMap((p) => [p.z0, p.z1])]
  const ys = [floor.y0, floor.y1, ...parts.flatMap((p) => [p.y0, p.y1])]
  const zMin = Math.min(...zs)
  const zMax = Math.max(...zs)
  const sz = readableScale(zs, W - LEFT - RIGHT, 14)
  const sy = readableScale(ys, H - TOP - BOTTOM, 16)
  const X = (z: number) => LEFT + sz(z)
  const Y = (y: number) => H - BOTTOM - sy(y)
  const lit = (key: SectionKey) => (focus === key ? ' lit' : '')
  const hover = (key: SectionKey) => ({ onMouseEnter: () => onFocus(key), onMouseLeave: () => onFocus(null) })

  const dimension = (dm: SectionDim) => {
    const value = fmt(dm.to - dm.from)
    if (dm.axis === 'y') {
      const right = dm.key === 'frontHeight'
      const x = right ? X(zMax) + 16 : X(zMin) - 16 - 24 * (COLUMN[dm.key] ?? 0)
      // extension lines from the drawing edge out to the dimension line
      const edge = right ? X(zMax) + 2 : X(zMin) - 2
      const [y0, y1] = [Y(dm.from), Y(dm.to)]
      return (
        <g key={dm.key} className={`sec-dim${lit(dm.key)}`} {...hover(dm.key)}>
          <title>{`${label[dm.key]}: ${value} mm`}</title>
          <line className="ext" x1={edge} y1={y0} x2={x} y2={y0} />
          <line className="ext" x1={edge} y1={y1} x2={x} y2={y1} />
          <line x1={x} y1={y0} x2={x} y2={y1} />
          <line x1={x - 3} y1={y0 + 3} x2={x + 3} y2={y0 - 3} />
          <line x1={x - 3} y1={y1 + 3} x2={x + 3} y2={y1 - 3} />
          <text transform={`translate(${x - 4} ${(y0 + y1) / 2}) rotate(-90)`} textAnchor="middle">
            {value}
          </text>
          {/* wide invisible target, easier to point at than the thin line */}
          <rect className="hit" x={x - 10} y={y1} width={14} height={y0 - y1} />
        </g>
      )
    }
    const y = H - BOTTOM + 22
    const [x0, x1] = [X(dm.from), X(dm.to)]
    const base = Y(floor.y0) + 2
    return (
      <g key={dm.key} className={`sec-dim${lit(dm.key)}`} {...hover(dm.key)}>
        <title>{`${label[dm.key]}: ${value} mm`}</title>
        <line className="ext" x1={x0} y1={base} x2={x0} y2={y + 3} />
        <line className="ext" x1={x1} y1={base} x2={x1} y2={y + 3} />
        <line x1={x0} y1={y} x2={x1} y2={y} />
        <line x1={x0 - 3} y1={y + 3} x2={x0 + 3} y2={y - 3} />
        <line x1={x1 - 3} y1={y + 3} x2={x1 + 3} y2={y - 3} />
        <text x={(x0 + x1) / 2} y={y - 4} textAnchor="middle">
          {value}
        </text>
        <rect className="hit" x={x0} y={y - 12} width={x1 - x0} height={16} />
      </g>
    )
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.section.title}>
      <rect
        className="floor"
        x={X(Math.max(floor.z0, zMin))}
        y={Y(floor.y1)}
        width={X(Math.min(floor.z1, zMax)) - X(Math.max(floor.z0, zMin))}
        height={Y(floor.y0) - Y(floor.y1)}
      />
      <line className="limit" x1={X(section.back)} y1={TOP} x2={X(section.back)} y2={Y(floor.y1)} />
      <line className="limit" x1={X(section.front)} y1={TOP} x2={X(section.front)} y2={Y(floor.y1)} />
      {parts.map((p) => (
        <rect
          key={p.role}
          className={`sec-part sec-part--${p.role}${lit(PART_KEY[p.role])}`}
          x={X(p.z0)}
          y={Y(p.y1)}
          width={X(p.z1) - X(p.z0)}
          height={Y(p.y0) - Y(p.y1)}
          {...hover(PART_KEY[p.role])}
        />
      ))}
      {dims.map(dimension)}
    </svg>
  )
}
