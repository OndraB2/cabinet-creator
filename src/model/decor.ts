import type { Material } from './types'

/** How a board is drawn in the 3D view. */
export type Look = 'plain' | 'wood' | 'stone'

export const LOOK_LABEL: Record<Look, string> = { plain: 'Jednobarevná', wood: 'Dřevo', stone: 'Kámen / beton' }

/** Missing look (older projects, own materials): wood when the material has a grain. */
export const lookOf = (m: Material): Look => m.look ?? (m.grain ? 'wood' : 'plain')

// Stems matched at the start of a word of the folded name (no diacritics, lower case);
// the longest match wins, so "orechovec" beats "orech".
const SPECIES: [string, string][] = [
  ['dub', '#c39d6c'],
  ['oak', '#c39d6c'],
  ['orechovec', '#8f6443'],
  ['orech', '#7c5538'],
  ['walnut', '#7c5538'],
  ['jasan', '#d8c3a0'],
  ['ash', '#d8c3a0'],
  ['buk', '#d6a676'],
  ['beech', '#d6a676'],
  ['jilm', '#9d7b5a'],
  ['elm', '#9d7b5a'],
  ['kastan', '#8c5f3d'],
  ['wenge', '#413024'],
  ['tresen', '#a3633f'],
  ['cherry', '#a3633f'],
  ['briza', '#e0cda6'],
  ['birch', '#e0cda6'],
  ['javor', '#e4d1ac'],
  ['maple', '#e4d1ac'],
  ['borovice', '#d8b887'],
  ['pine', '#d8b887'],
  ['pinie', '#d6c19e'],
  ['akacie', '#b98859'],
  ['akat', '#b98859'],
  ['acacia', '#b98859'],
  ['hickory', '#b28b62'],
  ['teak', '#9c6b3f'],
  ['olse', '#c58f5f'],
  ['svestka', '#704433'],
  ['zebrano', '#b9996b'],
  ['mahagon', '#70362a'],
  ['eben', '#2d2421'],
  ['drevo', '#b08a60'],
  ['wood', '#b08a60'],
]

const STONE = ['beton', 'concrete', 'kamen', 'stone', 'mramor', 'marble', 'bridlice', 'slate', 'keramik', 'sterka', 'terrazzo', 'granit', 'travertin', 'ocel', 'kov', 'metal', 'rez', 'textil', 'len', 'juta']

const COLORS: [string, string][] = [
  ['bil', '#f1efea'],
  ['white', '#f1efea'],
  ['krem', '#eee4cf'],
  ['slonov', '#ebe0c6'],
  ['alabastr', '#ece8de'],
  ['perl', '#e4e0d6'],
  ['platin', '#e6e4df'],
  ['bez', '#d6c4a4'],
  ['beige', '#d6c4a4'],
  ['pisk', '#cdb38c'],
  ['sand', '#cdb38c'],
  ['kasmir', '#d6cab6'],
  ['mandl', '#d8c0a0'],
  ['taupe', '#9d8e7f'],
  ['sed', '#9b9b97'],
  ['grey', '#9b9b97'],
  ['gray', '#9b9b97'],
  ['grafit', '#4c4e51'],
  ['antracit', '#3e4043'],
  ['cern', '#252525'],
  ['black', '#252525'],
  ['modr', '#3f5f87'],
  ['blue', '#3f5f87'],
  ['zelen', '#5f7a5a'],
  ['green', '#5f7a5a'],
  ['cerven', '#a43b33'],
  ['red', '#a43b33'],
  ['zlut', '#e0b84b'],
  ['oranz', '#d8773b'],
  ['ruzov', '#d8a4a0'],
  ['hned', '#6f503a'],
  ['brown', '#6f503a'],
  ['karamel', '#b07a49'],
  ['cappuccino', '#a88c71'],
  ['latte', '#c4a888'],
  ['mocca', '#6b4e3b'],
  ['zlat', '#c99c56'],
  ['stribr', '#b9b9b9'],
  ['bronz', '#8b6b46'],
  ['kour', '#706b65'],
  ['tabak', '#7e5836'],
  ['konak', '#8b502e'],
  ['lanyz', '#5d4534'],
  ['cokolad', '#4b3327'],
  ['petrolej', '#2f5b64'],
  ['olivov', '#7a7a4b'],
  ['bordo', '#6b2530'],
  ['vanil', '#efe1bf'],
  ['beton', '#9b9893'],
  ['concrete', '#9b9893'],
  ['mramor', '#e5e2dc'],
  ['marble', '#e5e2dc'],
  ['bridlice', '#4f5155'],
  ['kov', '#8e9197'],
  ['ocel', '#8e9197'],
  ['keramik', '#b8b1a7'],
]

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
const toHex = (rgb: number[]) =>
  '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
const mix = (a: string, b: string, t: number) => {
  const [x, y] = [hex(a), hex(b)]
  return toHex(x.map((v, i) => v + (y[i] - v) * t))
}
const average = (cs: string[]) => toHex([0, 1, 2].map((i) => cs.reduce((s, c) => s + hex(c)[i], 0) / cs.length))

/** Longest stem from the table that starts a word, with the word's position. */
function longest(words: string[], table: [string, string][]) {
  let best: { stem: string; color: string; at: number } | null = null
  words.forEach((w, at) => {
    for (const [stem, color] of table) if (w.startsWith(stem) && stem.length > (best?.stem.length ?? 0)) best = { stem, color, at }
  })
  return best as { stem: string; color: string; at: number } | null
}

/**
 * Look and colour of a decor from its name in the supplier's price list, e.g.
 * "DTDL H3734 ST9 Ořech Dijon přírodní 2800/2070/12" → wood, walnut brown. The kind comes from
 * the species or material named, else from the Egger code letter (H wood, U/W plain, F stone);
 * the colour from the species and colour words, made lighter or darker by "světlý", "tm." etc.
 * Null when the name tells nothing.
 */
export function decorLook(name: string): { look: Look; color: string } | null {
  const words = fold(name)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  const code = words.find((w) => /^[a-z]{1,2}\d{2,}/.test(w))?.[0]

  const species = longest(words, SPECIES)
  const stone = words.some((w) => STONE.some((s) => w.startsWith(s)))
  const look: Look | null = species
    ? 'wood'
    : stone
      ? 'stone'
      : code === 'h'
        ? 'wood'
        : code === 'f'
          ? 'stone'
          : code === 'u' || code === 'w'
            ? 'plain'
            : null

  // Colour words other than the species, including compounds like "šedobéžový".
  const hues: string[] = []
  for (const w of words) {
    const found = COLORS.filter(([stem]) => w.includes(stem) && !(species && w.startsWith(species.stem)))
    // a word naming a material colour ("beton") counts once
    const own = found.filter(([stem]) => w.startsWith(stem)).sort((a, b) => b[0].length - a[0].length)[0]
    hues.push(...(own ? [own[1]] : found.map(([, c]) => c)))
  }
  if (!look && !hues.length) return null

  let color = species ? species.color : hues.length ? average(hues) : look === 'wood' ? '#b08a60' : '#c8c4bc'
  // a colour named with a species tints it: "šedý dub", "bílý jasan", "černý ořech"
  if (species && hues.length) color = mix(color, average(hues), 0.45)

  const light = words.some((w) => /^(svetl|sv$|bele|bel$|pale|light)/.test(w))
  const dark = words.some((w) => /^(tmav|tm$|dark|deep)/.test(w))
  if (light && !dark) color = mix(color, '#ffffff', 0.3)
  if (dark && !light) color = mix(color, '#000000', 0.35)

  return { look: look ?? 'plain', color }
}
