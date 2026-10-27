import type { Drawer } from './types'

/**
 * Drawer settings a runner system dictates, from the makers' planning data. Only what the
 * maker states is set; the rest of the drawer stays as it is.
 */
export interface RunnerPreset {
  id: string
  label: string
  /** Where the numbers come from, shown under the choice. */
  note: string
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
    label: 'Blum TANDEM / MOVENTO',
    note: 'Vnitřní šířka šuplíku = světlost − 42 mm, dno zapuštěné 13 mm od spodní hrany bočnic.',
    values: { runner: 'under', sideInset: 21, bottomRaise: 13, overhang: 'sidesFront', runnerLength: null },
  },
  {
    id: 'hettich-quadro-21',
    label: 'Hettich Quadro (IW 21)',
    note: 'IW 21: vnitřek bočnice 21 mm od stěny korpusu, bočnice přesahují dno o 12–13 mm.',
    values: { runner: 'under', sideInset: 21, bottomRaise: 13, overhang: 'sides', runnerLength: null },
  },
  {
    id: 'hettich-quadro-23',
    label: 'Hettich Quadro (IW 23)',
    note: 'IW 23: vnitřek bočnice 23 mm od stěny korpusu, dno mezi stěnami 13 mm nad spodní hranou bočnic, mezera pod dnem 27,5 mm, přední stěna stojí na dně.',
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
    label: 'Kuličkové boční (vůle 13 mm)',
    note: 'Boční kuličkové výsuvy: šuplík o 2 × 13 mm užší než světlost.',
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
