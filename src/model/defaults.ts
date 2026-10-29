import type { Axis, EdgeBand, Material, Panel, Project, Room, Vec3 } from './types'
import { longestFaceAxis, newId } from './geometry'
import { tr } from '../i18n'

export const DEFAULT_MATERIALS: Material[] = [
  { id: 'm_dtd_white', name: 'DTD bílá 18 mm', thickness: 18, grain: false, color: '#ece9e2' },
  { id: 'm_dtd_oak', name: 'DTD dub 18 mm', thickness: 18, grain: true, color: '#c9a273' },
  { id: 'm_dtd_white25', name: 'DTD bílá 25 mm', thickness: 25, grain: false, color: '#ece9e2' },
  { id: 'm_dtd_oak25', name: 'DTD dub 25 mm', thickness: 25, grain: true, color: '#c9a273' },
  { id: 'm_mdf', name: 'MDF 18 mm', thickness: 18, grain: false, color: '#b9a88e' },
  { id: 'm_hdf', name: 'HDF 3 mm', thickness: 3, grain: false, color: '#a58f73' },
]

export const DEFAULT_BANDS: EdgeBand[] = [
  { id: 'b_abs2', name: 'ABS 2 mm', thickness: 2, color: '#e07a2f' },
  { id: 'b_abs1', name: 'ABS 1 mm', thickness: 1, color: '#d1a23c' },
  { id: 'b_abs05', name: 'ABS 0,5 mm', thickness: 0.5, color: '#4f8fd6' },
]

export const DEFAULT_ROOM: Room = {
  enabled: false,
  width: 3600,
  depth: 3000,
  height: 2600,
  walls: { left: true, back: true, right: true, front: false },
  openings: [],
}

/** A default material or band named in the current language. */
export const localDefault = <T extends Material | EdgeBand>(x: T, names: Record<string, string>): T => ({
  ...x,
  name: names[x.id] ?? x.name,
})

export const PROJECT_VERSION = 2

/** Default materials introduced in each data version, added once to older projects. */
export const MATERIALS_ADDED_IN: Record<number, string[]> = {
  2: ['m_dtd_white25', 'm_dtd_oak25'],
}

export function emptyProject(): Project {
  return {
    version: PROJECT_VERSION,
    name: tr().names.newProject,
    panels: [],
    joints: [],
    materials: DEFAULT_MATERIALS.map((m) => localDefault(m, tr().names.materials)),
    bands: DEFAULT_BANDS.map((b) => localDefault(b, tr().names.bands)),
    drawers: [],
    settings: { deductBanding: true, premillAllowance: 0 },
  }
}

export function makePanel(
  name: string,
  materialId: string,
  thicknessAxis: Axis,
  pos: Vec3,
  size: Vec3,
  grainAxis?: Axis,
): Panel {
  const p: Panel = {
    id: newId('p'),
    name,
    materialId,
    pos: { ...pos },
    size: { ...size },
    thicknessAxis,
    grainAxis: 'x',
    edges: {},
  }
  p.grainAxis = grainAxis && grainAxis !== thicknessAxis ? grainAxis : longestFaceAxis(p)
  return p
}
