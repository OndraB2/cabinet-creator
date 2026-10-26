// All dimensions are in millimetres.
// Coordinate system: x = width (left → right), y = height (up), z = depth (back → front).

export type Axis = 'x' | 'y' | 'z'
export type Vec3 = Record<Axis, number>

/** A face of a panel's box, e.g. 'z+' = front face, 'y-' = bottom face. */
export type Face = `${Axis}${'-' | '+'}`

export interface Material {
  id: string
  name: string
  thickness: number
  /** Material has a grain / decor direction that must follow the part length. */
  grain: boolean
  color: string
}

export interface EdgeBand {
  id: string
  name: string
  thickness: number
  color: string
}

export interface Panel {
  id: string
  name: string
  materialId: string
  /** Minimum corner of the box. */
  pos: Vec3
  /** Box size; size[thicknessAxis] always equals the material thickness. */
  size: Vec3
  thicknessAxis: Axis
  /** Axis the grain runs along (one of the two non-thickness axes). */
  grainAxis: Axis
  /** Edge banding per edge face (only faces off the thickness axis are meaningful). */
  edges: Partial<Record<Face, string>>
}

/**
 * The `butt` panel ends against a face of the `over` panel.
 * `axis` is the over panel's thickness axis. With buttEnd 'min' the butt panel lies on the
 * + side of `over` and its min end touches over's max face; with 'max' the opposite.
 */
export interface Joint {
  id: string
  over: string
  butt: string
  axis: Axis
  buttEnd: 'min' | 'max'
  /** Gap between the butt end and the over face (e.g. a setback). */
  offset: number
  /**
   * Instead of butting against the over panel, the end lines up with the over panel's outer
   * face on the same side, `offset` inwards (an overlay back held back from the carcass edges).
   */
  flush?: boolean
}

export interface Settings {
  /** Subtract edge band thickness from the cut size. */
  deductBanding: boolean
  /** Extra material per banded edge for pre-milling on the edgebander. */
  premillAllowance: number
}

export interface Project {
  /** Data version, used to add new default materials to older saved projects. */
  version?: number
  name: string
  panels: Panel[]
  joints: Joint[]
  materials: Material[]
  bands: EdgeBand[]
  settings: Settings
}
