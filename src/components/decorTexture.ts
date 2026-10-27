import * as THREE from 'three'
import type { Look } from '../model/decor'
import type { Panel } from '../model/types'
import { AXES } from '../model/geometry'

/** Millimetres one texture tile covers: along the grain × across it (stone: both ways). */
export const TILE: Record<Exclude<Look, 'plain'>, [number, number]> = { wood: [2000, 500], stone: [1000, 1000] }

const cache = new Map<string, THREE.CanvasTexture>()

/** Small seeded generator, so a decor looks the same every time. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)

/** Sum of sines with whole-number frequencies over `n` samples: smooth and seamless when tiled. */
function periodic(n: number, from: number, to: number, falloff: number, random: () => number) {
  const out = new Float32Array(n)
  for (let k = from; k <= to; k++) {
    const a = 1 / Math.pow(k, falloff)
    const phase = random() * Math.PI * 2
    for (let i = 0; i < n; i++) out[i] += a * Math.sin((2 * Math.PI * k * i) / n + phase)
  }
  let max = 0
  for (const v of out) max = Math.max(max, Math.abs(v))
  for (let i = 0; i < n; i++) out[i] /= max || 1
  return out
}

/** Linear lookup in a periodic table at a fractional index. */
function sample(table: Float32Array, at: number) {
  const n = table.length
  const i = Math.floor(at)
  const f = at - i
  const a = table[((i % n) + n) % n]
  const b = table[(((i + 1) % n) + n) % n]
  return a + (b - a) * f
}

/**
 * Wood: canvas x runs along the grain. Bands of lighter and darker wood across the board,
 * waving gently along it, fine fibres and short pores; darker parts slightly warmer.
 */
function drawWood(img: ImageData, base: number[], random: () => number) {
  const { width: W, height: H, data } = img
  const bands = periodic(H, 2, 40, 0.7, random)
  const fibres = periodic(H, 60, 220, 0.3, random)
  const wave = periodic(W, 1, 6, 1.2, random)
  const wave2 = periodic(W, 3, 14, 1, random)
  const along = periodic(W, 1, 4, 1, random)
  for (let x = 0; x < W; x++) {
    const shift = wave[x] * H * 0.04
    for (let y = 0; y < H; y++) {
      const yy = y + shift + wave2[x] * 6 * Math.sin((2 * Math.PI * y) / H)
      const tone = 0.75 * sample(bands, yy) + 0.25 * sample(fibres, yy)
      const f = 1 + 0.15 * tone + 0.035 * along[x]
      const i = (y * W + x) * 4
      // darker wood gets a touch more red than blue
      data[i] = base[0] * f
      data[i + 1] = base[1] * Math.pow(f, 1.08)
      data[i + 2] = base[2] * Math.pow(f, 1.2)
      data[i + 3] = 255
    }
  }
  // pores: short dark streaks along the grain
  for (let n = 0; n < (W * H) / 220; n++) {
    const x0 = Math.floor(random() * W)
    const y = Math.floor(random() * H)
    const len = 8 + random() * 50
    const dark = 0.9 + random() * 0.06
    for (let k = 0; k < len; k++) {
      const i = (y * W + ((x0 + k) % W)) * 4
      data[i] *= dark
      data[i + 1] *= dark
      data[i + 2] *= dark
    }
  }
}

/** Stone / concrete: seamless value noise in a few octaves with fine speckles. */
function drawStone(img: ImageData, base: number[], random: () => number) {
  const { width: W, height: H, data } = img
  const octaves = [4, 8, 16, 32, 96].map((cells, o) => {
    const grid = Float32Array.from({ length: cells * cells }, () => random() * 2 - 1)
    return { cells, grid, amp: 1 / (o + 1) }
  })
  const smooth = (t: number) => t * t * (3 - 2 * t)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0
      for (const { cells, grid, amp } of octaves) {
        const gx = (x / W) * cells
        const gy = (y / H) * cells
        const x0 = Math.floor(gx)
        const y0 = Math.floor(gy)
        const [x1, y1] = [(x0 + 1) % cells, (y0 + 1) % cells]
        const [fx, fy] = [smooth(gx - x0), smooth(gy - y0)]
        const g = (cx: number, cy: number) => grid[cy * cells + cx]
        const top = g(x0, y0) + (g(x1, y0) - g(x0, y0)) * fx
        const bottom = g(x0, y1) + (g(x1, y1) - g(x0, y1)) * fx
        v += amp * (top + (bottom - top) * fy)
      }
      const speck = random() < 0.01 ? (random() - 0.5) * 0.25 : 0
      const f = 1 + 0.09 * v + speck
      const i = (y * W + x) * 4
      data[i] = base[0] * f
      data[i + 1] = base[1] * f
      data[i + 2] = base[2] * f
      data[i + 3] = 255
    }
  }
}

/**
 * Generated surface texture for a decor (cached per look and colour). Real decor photos are the
 * manufacturers' and would need the network; a generated wood or stone in the decor's colour is
 * close enough to show a customer.
 */
export function decorTexture(look: Exclude<Look, 'plain'>, color: string): THREE.CanvasTexture {
  const key = `${look}|${color}`
  const hit = cache.get(key)
  if (hit) return hit

  const [W, H] = look === 'wood' ? [2048, 512] : [1024, 1024]
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  const base = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const random = rng(hash(key))
  if (look === 'wood') drawWood(img, base, random)
  else drawStone(img, base, random)
  ctx.putImageData(img, 0, 0)

  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  cache.set(key, texture)
  return texture
}

/**
 * Box for a panel with texture coordinates in millimetres of the decor tile: u along the
 * panel's grain, v across it, so the wood runs the way the cut list says. Each panel starts at
 * its own place in the tile, so neighbours do not show the same pattern.
 */
export function panelGeometry(panel: Panel, look: Look): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(panel.size.x, panel.size.y, panel.size.z)
  if (look === 'plain') return geometry
  const [tu, tv] = TILE[look]
  const pos = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  const r = rng(hash(panel.id))
  const [du, dv] = [r(), r()]
  for (let i = 0; i < pos.count; i++) {
    const p = { x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) }
    const n = { x: Math.abs(normal.getX(i)), y: Math.abs(normal.getY(i)), z: Math.abs(normal.getZ(i)) }
    const face = AXES.reduce((a, b) => (n[b] > n[a] ? b : a))
    const [a, b] = AXES.filter((x) => x !== face)
    // on the faces along the grain u follows it; on the end faces just any two axes
    const along = a === panel.grainAxis || b === panel.grainAxis ? panel.grainAxis : a
    const across = along === a ? b : a
    uv.setXY(i, p[along] / tu + du, p[across] / tv + dv)
  }
  uv.needsUpdate = true
  return geometry
}
