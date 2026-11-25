import * as THREE from 'three'
import type { Vec3 } from '../model/types'

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z })

export interface Dim3<K extends string = string> {
  key: K
  /** The measured points and where the dimension line stands off from them. */
  a: Vec3
  b: Vec3
  off: Vec3
  value: number
}

/** Beside the middle of the dimension line, further out: the number must not cover a short line. */
export function labelAt(dim: Dim3): THREE.Vector3 {
  const a = add(dim.a, dim.off)
  const b = add(dim.b, dim.off)
  const out = new THREE.Vector3(dim.off.x, dim.off.y, dim.off.z).normalize().multiplyScalar(30)
  return new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).add(out)
}
