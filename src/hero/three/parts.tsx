// Copied from reinventwp-next src/content/HomePage/sections/hero/three/parts.tsx (the homepage hero); keep the two in step.
import { RoundedBox } from '@react-three/drei'
import type { ReactNode } from 'react'
import textures from './textures'

type Vec3 = [number, number, number]

/**
 * What a part is made of:
 * - matte: plaster, stone, painted timber (the default), slightly rough to the light;
 * - boards: upright timber boards with grain;
 * - gloss: a smooth, slightly shiny surface (the old `smooth`);
 * - glass: tinted glazing that mirrors the sky;
 * - paint: car paint under a clear coat;
 * - metal: brushed steel or aluminium.
 */
type Finish = 'matte' | 'boards' | 'gloss' | 'glass' | 'paint' | 'metal'

interface PartProps {
  at: Vec3
  color: string
  rotation?: Vec3
  /** Glow colour and strength, for lamps, windows and neon. */
  glow?: string
  glowStrength?: number
  opacity?: number
  /** Smooth, slightly shiny surface. Same as `finish="gloss"`. */
  smooth?: boolean
  finish?: Finish
}

type SurfaceProps = Pick<PartProps, 'color' | 'glow' | 'glowStrength' | 'opacity' | 'smooth' | 'finish'> & { flat?: boolean }

function Surface({ color, glow, glowStrength = 1.4, opacity, smooth, finish, flat = false }: SurfaceProps) {
  const kind: Finish = finish ?? (smooth ? 'gloss' : 'matte')
  const shared = {
    color,
    depthWrite: opacity === undefined,
    emissive: glow ?? '#000000',
    emissiveIntensity: glow ? glowStrength : 0,
    flatShading: flat,
    opacity: opacity ?? 1,
    transparent: opacity !== undefined,
  }

  if (kind === 'glass') return <meshPhysicalMaterial {...shared} clearcoat={1} clearcoatRoughness={0.03} envMapIntensity={2.2} metalness={0.35} roughness={0.04} />
  if (kind === 'paint') return <meshPhysicalMaterial {...shared} clearcoat={1} clearcoatRoughness={0.08} envMapIntensity={1.4} metalness={0.55} roughness={0.38} />
  if (kind === 'metal') return <meshStandardMaterial {...shared} envMapIntensity={1.2} metalness={0.85} roughness={0.32} />
  if (kind === 'gloss') return <meshStandardMaterial {...shared} envMapIntensity={1.1} metalness={0.25} roughness={0.3} />
  if (kind === 'boards') return <meshStandardMaterial {...shared} bumpMap={textures.boards()} bumpScale={1.6} map={textures.boards()} metalness={0} roughness={0.78} />
  return <meshStandardMaterial {...shared} bumpMap={textures.grain()} bumpScale={0.9} metalness={0} roughness={0.86} />
}

function Part({ at, rotation, children, flat, ...surface }: PartProps & { children: ReactNode; flat?: boolean }) {
  return (
    <mesh position={at} rotation={rotation}>
      {children}
      <Surface {...surface} flat={flat} />
    </mesh>
  )
}

/**
 * A box: `size` is [width, height, depth]. Its edges are very slightly rounded, as every real edge is, so they catch
 * a line of light; a sheet thinner than the rounding stays a plain box.
 */
function Block({ size, at, rotation, ...surface }: PartProps & { size: Vec3 }) {
  const thinnest = Math.min(...size)
  if (thinnest < 0.07) return <Part at={at} rotation={rotation} {...surface}><boxGeometry args={size} /></Part>

  return (
    <RoundedBox args={size} position={at} radius={Math.min(0.016, thinnest * 0.2)} rotation={rotation} smoothness={2}>
      <Surface {...surface} />
    </RoundedBox>
  )
}

/** A four-sided pyramid, for roofs. `radius` is from the centre to a corner. */
function Pyramid({ radius, height, at, ...part }: PartProps & { radius: number; height: number }) {
  return <Part {...part} at={at} flat rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[radius, height, 4]} /></Part>
}

/** A round post or drum; give `radiusTop` for a taper. */
function Rod({ radius, radiusTop, height, sides = 24, ...part }: PartProps & { radius: number; radiusTop?: number; height: number; sides?: number }) {
  return <Part {...part}><cylinderGeometry args={[radiusTop ?? radius, radius, height, Math.max(sides, 16)]} /></Part>
}

const parts = { Block, Pyramid, Rod, Surface }

export default parts
export type { Vec3 }
