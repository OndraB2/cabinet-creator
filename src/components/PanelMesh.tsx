import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Edges } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { Axis, EdgeBand, Face, Material, Panel } from '../model/types'
import { AXES, faceAxes } from '../model/geometry'
import { lookOf } from '../model/decor'
import { useUiStore } from '../store/uiStore'
import { decorTexture, panelGeometry } from './decorTexture'

interface Props {
  panel: Panel
  material: Material
  bands: EdgeBand[]
  selected: boolean
  onClick: (e: ThreeEvent<MouseEvent>) => void
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void
}

/** Thin slab inside a banded edge face, so edge banding is visible in the model. */
function BandStrip({ panel, face, band }: { panel: Panel; face: Face; band: EdgeBand }) {
  const axis = face[0] as Axis
  const sign = face[1] === '+' ? 1 : -1
  const w = Math.max(band.thickness, 1.5)
  const size = AXES.map((a) => (a === axis ? w : panel.size[a] + 0.4)) as [number, number, number]
  const pos = AXES.map((a) => (a === axis ? sign * (panel.size[a] / 2 - w / 2 + 0.2) : 0)) as [number, number, number]
  return (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={band.color} roughness={0.6} />
    </mesh>
  )
}

/** Lines on both large faces running along the grain direction. */
function useGrainLines(panel: Panel, show: boolean) {
  return useMemo(() => {
    if (!show) return null
    const t = panel.thicknessAxis
    const g = panel.grainAxis
    const across = faceAxes(panel).find((a) => a !== g)!
    const idx = { x: 0, y: 1, z: 2 }
    const pts: number[] = []
    for (const side of [-1, 1]) {
      for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        for (const end of [-1, 1]) {
          const v = [0, 0, 0]
          v[idx[t]] = side * (panel.size[t] / 2 + 0.3)
          v[idx[across]] = (f - 0.5) * panel.size[across]
          v[idx[g]] = end * panel.size[g] * 0.45
          pts.push(...v)
        }
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [panel, show])
}

export function PanelMesh({ panel, material, bands, selected, onClick, onPointerMove, onPointerOut }: Props) {
  const center: [number, number, number] = [
    panel.pos.x + panel.size.x / 2,
    panel.pos.y + panel.size.y / 2,
    panel.pos.z + panel.size.z / 2,
  ]
  const textures = useUiStore((s) => s.textures)
  // Picking points (tape, moving, duplicating) goes by the board edges: the band strips are left
  // out then, as with the Edging button – the board keeps its finished size, band included.
  const showBands = useUiStore((s) => s.showBands && !s.measuring && !s.duplicating)
  const look = textures ? lookOf(material) : 'plain'
  const geometry = useMemo(() => panelGeometry(panel, look), [panel, look])
  useEffect(() => () => geometry.dispose(), [geometry])
  const map = look === 'plain' ? null : decorTexture(look, material.color)
  // a textured wood shows its grain already
  const grain = useGrainLines(panel, material.grain && look !== 'wood')
  const color = useMemo(() => {
    // the texture carries the colour; the material only tints it when selected
    const c = new THREE.Color(map ? '#ffffff' : material.color)
    return selected ? c.lerp(new THREE.Color('#4f8cff'), 0.45) : c
  }, [map, material.color, selected])
  // Selection glows on its own, so a face in shadow (the inside of a side) still reads as selected.
  const emissive = selected ? '#2b63d6' : '#000000'

  return (
    // panelId: the tape measure picks panels with its own raycast
    <group position={center} userData={{ panelId: panel.id }}>
      <mesh geometry={geometry} onClick={onClick} onPointerMove={onPointerMove} onPointerOut={onPointerOut}>
        {/* keyed: switching a map on or off needs a new shader */}
        <meshStandardMaterial
          key={map ? 'map' : 'plain'}
          map={map}
          color={color}
          emissive={emissive}
          emissiveIntensity={0.45}
          roughness={0.85}
          polygonOffset
          polygonOffsetFactor={1}
        />
        <Edges color={selected ? '#1f5fd6' : '#3a3a3a'} lineWidth={selected ? 2 : 1} />
      </mesh>
      {/* the board is drawn at its finished size; the bands are strips over its edges */}
      {showBands &&
        Object.entries(panel.edges).map(([face, bandId]) => {
          const band = bands.find((b) => b.id === bandId)
          if (!band || face[0] === panel.thicknessAxis) return null
          return <BandStrip key={face} panel={panel} face={face as Face} band={band} />
        })}
      {grain && (
        <lineSegments geometry={grain}>
          <lineBasicMaterial color="#000000" transparent opacity={0.22} />
        </lineSegments>
      )}
    </group>
  )
}
