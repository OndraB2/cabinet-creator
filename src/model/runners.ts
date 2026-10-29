import type { Drawer } from './types'

/**
 * Drawer settings a runner system dictates, from the makers' planning data. Only what the
 * maker states is set; the rest of the drawer stays as it is.
 */
export interface RunnerPreset {
  /** Also the key of its name and note (where the numbers come from) in the texts. */
  id: string
  values: Partial<
    Pick<
      Drawer,
      'runner' | 'sideClearance' | 'sideInset' | 'bottom' | 'bottomRaise' | 'boxGap' | 'overhang' | 'runnerLength'
    >
  >
}

export const RUNNER_PRESETS: RunnerPreset[] = [
  {
    id: 'blum-tandem',
    values: { runner: 'under', sideInset: 21, bottomRaise: 13, overhang: 'sidesFront', runnerLength: null },
  },
  {
    id: 'hettich-quadro-21',
    values: { runner: 'under', sideInset: 21, bottomRaise: 13, overhang: 'sides', runnerLength: null },
  },
  {
    id: 'hettich-quadro-23',
    values: {
      runner: 'under',
      sideInset: 23,
      bottom: 'inside',
      bottomRaise: 13,
      boxGap: 27.5,
      overhang: 'sides',
      runnerLength: null,
    },
  },
  {
    id: 'ball',
    values: { runner: 'ball', sideClearance: 13, runnerLength: null },
  },
]

/** New drawers start with this system (doors keep their own defaults). */
export const DEFAULT_PRESET = RUNNER_PRESETS.find((p) => p.id === 'hettich-quadro-23')!

/**
 * Apply a runner system: its values, and a bottom that can be recessed when the system asks
 * for one (a bottom nailed underneath cannot be).
 */
export function applyPreset(d: Drawer, preset: RunnerPreset): Drawer {
  const next = { ...d, ...preset.values, runnerPreset: preset.id }
  if (next.runner === 'ball') next.sideInset = undefined
  if (preset.values.bottomRaise !== undefined && next.bottom === 'under') next.bottom = 'groove'
  return next
}

const matches = (d: Drawer, p: RunnerPreset) =>
  Object.entries(p.values).every(([k, v]) => k === 'runnerLength' || d[k as keyof Drawer] === v)

/**
 * The preset the drawer follows: the one chosen, while its values are unchanged, else the first
 * one the settings match (two makers can share the numbers). None once a value is edited.
 */
export function matchPreset(d: Drawer): RunnerPreset | undefined {
  const chosen = RUNNER_PRESETS.find((p) => p.id === d.runnerPreset)
  if (chosen) return matches(d, chosen) ? chosen : undefined
  return RUNNER_PRESETS.find((p) => matches(d, p))
}
