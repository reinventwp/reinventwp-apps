// Copied from reinventwp-next src/content/HomePage/sections/hero/three/ModernHouse3D.tsx (the homepage hero); keep the two in step.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import parts from './parts'
import textures from './textures'

const { Block, Rod } = parts
const SLAB = '#EEF1F4'
const FRAME = '#2C333B'
const PLASTER = '#F4F5F2'
const TIMBER = '#B98A58'

/** Tinted glazing that mirrors the sky, with a dark room behind it so it has depth. */
function Glazing({ at, size }: { at: [number, number, number]; size: [number, number, number] }) {
  const [x, y, z] = at
  const [width, height] = size

  return (
    <group>
      <Block at={[x, y, z - 0.12]} color="#1B2430" size={[width, height, 0.02]} />
      <Block at={[x + width * 0.22, y - height * 0.2, z - 0.09]} color="#FFD9A0" glow="#FFC477" glowStrength={0.9} size={[0.1, 0.16, 0.02]} />
      <Block at={[x, y, z]} color="#4C7391" finish="glass" opacity={0.74} size={[width, height, 0.03]} />
    </group>
  )
}

/** A thin dark frame around an opening, with upright bars. */
function Frame({ at, size, bars = 0 }: { at: [number, number, number]; size: [number, number]; bars?: number }) {
  const [x, y, z] = at
  const [width, height] = size
  const bar = 0.035

  return (
    <group>
      <Block at={[x, y + height / 2, z]} color={FRAME} finish="metal" size={[width + bar, bar, 0.06]} />
      <Block at={[x, y - height / 2, z]} color={FRAME} finish="metal" size={[width + bar, bar, 0.06]} />
      <Block at={[x - width / 2, y, z]} color={FRAME} finish="metal" size={[bar, height, 0.06]} />
      <Block at={[x + width / 2, y, z]} color={FRAME} finish="metal" size={[bar, height, 0.06]} />
      {Array.from({ length: bars }, (_, index) => x - width / 2 + ((index + 1) * width) / (bars + 1)).map((barX) => (
        <Block at={[barX, y, z]} color={FRAME} finish="metal" key={barX} size={[bar * 0.8, height, 0.05]} />
      ))}
    </group>
  )
}

const LEAF_GREENS = ['#2F6F3E', '#3F8A4F', '#4E9E5C', '#5BAB67', '#376F40']

/**
 * A crown of leaves: a few hundred small clumps in several greens, packed into a rounded shape. Many small pieces
 * that shade each other are what make it read as foliage and not as one moulded ball.
 */
function Foliage({ at, size, count = 260, seed = 5 }: { at: [number, number, number]; size: [number, number, number]; count?: number; seed?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null)

  useEffect(() => {
    if (!mesh.current) return
    const place = new THREE.Object3D()
    const tint = new THREE.Color()
    let state = seed * 7919
    const random = () => {
      state = (state * 16807) % 2147483647
      return state / 2147483647
    }
    for (let index = 0; index < count; index += 1) {
      // A point in the outer part of a ball: leaves grow at the surface, the middle is branches and shade.
      const angle = random() * Math.PI * 2
      const height = random() * 2 - 1
      const ring = Math.sqrt(1 - height * height)
      const depth = 0.55 + random() * 0.45
      place.position.set(Math.cos(angle) * ring * depth * size[0], height * depth * size[1], Math.sin(angle) * ring * depth * size[2])
      place.rotation.set(random() * 3, random() * 3, random() * 3)
      place.scale.setScalar(0.7 + random() * 0.8)
      place.updateMatrix()
      mesh.current.setMatrixAt(index, place.matrix)
      // Darker underneath and inside, lighter on top, as a crown lit from above is.
      const shade = 0.72 + ((height + 1) / 2) * 0.4 * depth
      mesh.current.setColorAt(index, tint.set(LEAF_GREENS[Math.floor(random() * LEAF_GREENS.length)]).multiplyScalar(shade))
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  }, [count, seed, size])

  return (
    <instancedMesh args={[undefined, undefined, count]} position={at} ref={mesh}>
      <icosahedronGeometry args={[0.13, 0]} />
      <meshStandardMaterial flatShading roughness={0.9} />
    </instancedMesh>
  )
}

const CROWN: [number, number, number] = [0.95, 0.72, 0.9]
const SHRUB_A: [number, number, number] = [0.36, 0.26, 0.34]
const SHRUB_B: [number, number, number] = [0.27, 0.2, 0.26]

/** A tree: a tapered trunk with two boughs, and a crown of leaves. */
function Tree({ at }: { at: [number, number, number] }) {
  const [x, , z] = at

  return (
    <group>
      <Rod at={[x, 0.62, z]} color="#5C4029" height={1.25} radius={0.1} radiusTop={0.06} />
      <Rod at={[x + 0.2, 1.3, z + 0.05]} color="#5C4029" height={0.6} radius={0.045} radiusTop={0.025} rotation={[0, 0, -0.75]} />
      <Rod at={[x - 0.18, 1.32, z - 0.04]} color="#5C4029" height={0.55} radius={0.04} radiusTop={0.02} rotation={[0, 0, 0.7]} />
      <Foliage at={[x, 1.85, z]} size={CROWN} />
    </group>
  )
}

/** A side view cut out of a sheet and given width: the body, then the windows a touch wider so they sit proud of it. */
function profile(points: [number, number][], width: number, round: number): THREE.ExtrudeGeometry {
  const outline = new THREE.Shape()
  points.forEach(([x, y], index) => (index === 0 ? outline.moveTo(x, y) : outline.lineTo(x, y)))
  outline.closePath()
  const solid = new THREE.ExtrudeGeometry(outline, { bevelEnabled: true, bevelSegments: 4, bevelSize: round, bevelThickness: round, curveSegments: 8, depth: width - round * 2 })
  solid.translate(0, 0, -(width - round * 2) / 2)
  return solid
}

/** The car's side view: boot, roof, windscreen, bonnet, nose. */
const BODY: [number, number][] = [[-0.66, 0.16], [-0.68, 0.36], [-0.56, 0.43], [-0.36, 0.6], [0.06, 0.61], [0.32, 0.44], [0.6, 0.39], [0.69, 0.3], [0.68, 0.16]]
const WINDOWS: [number, number][] = [[-0.5, 0.445], [-0.33, 0.575], [0.04, 0.585], [0.27, 0.445]]

/** An electric car, shaped from its side view like a real body shell: paint under a clear coat, dark glass, wheels in arches, lights. */
function Car({ at }: { at: [number, number, number] }) {
  const [x, , z] = at
  const body = useMemo(() => profile(BODY, 0.6, 0.045), [])
  const windows = useMemo(() => profile(WINDOWS, 0.62, 0.012), [])

  return (
    <group position={[x, 0, z]}>
      <mesh geometry={body}>
        <parts.Surface color="#2C6FBE" finish="paint" />
      </mesh>
      <mesh geometry={windows}>
        <parts.Surface color="#10161D" finish="glass" />
      </mesh>
      <Block at={[0.69, 0.3, 0.2]} color="#FFF6DA" glow="#FFF1C2" glowStrength={1.6} size={[0.03, 0.05, 0.13]} />
      <Block at={[0.69, 0.3, -0.2]} color="#FFF6DA" glow="#FFF1C2" glowStrength={1.6} size={[0.03, 0.05, 0.13]} />
      <Block at={[-0.68, 0.33, 0]} color="#D7322C" glow="#FF4A3F" glowStrength={0.9} size={[0.03, 0.04, 0.5]} />
      {[-0.42, 0.42].map((wheelX) => [-0.27, 0.27].map((wheelZ) => (
        <group key={`${wheelX}-${wheelZ}`}>
          <Rod at={[wheelX, 0.15, wheelZ]} color="#111418" height={0.12} radius={0.15} rotation={[Math.PI / 2, 0, 0]} sides={32} />
          <Rod at={[wheelX, 0.15, wheelZ + (wheelZ > 0 ? 0.045 : -0.045)]} color="#C7CDD4" finish="metal" height={0.04} radius={0.09} rotation={[Math.PI / 2, 0, 0]} sides={24} />
        </group>
      )))}
    </group>
  )
}

/**
 * The same plot, rebuilt: a modern house with a rendered ground floor, a timber upper floor that overhangs, glazing
 * in dark frames, solar panels and an electric car on charge. Built from real-world parts (plinth, frames, sills,
 * fascia, paving) so it reads as a building, not a block.
 */
export default function ModernHouse3D() {
  return (
    <group>
      {/* Plinth and ground floor. */}
      <Block at={[0, 0.04, 0]} color="#8E949B" size={[2.9, 0.1, 1.9]} />
      <Block at={[0, 0.58, 0]} color={PLASTER} size={[2.8, 1, 1.8]} />
      <Glazing at={[-0.5, 0.55, 0.9]} size={[1.4, 0.78, 0.03]} />
      <Frame at={[-0.5, 0.55, 0.92]} bars={2} size={[1.4, 0.78]} />

      {/* Front door, with its frame, handle and step. */}
      <Block at={[0.85, 0.5, 0.91]} color="#9A6A3C" finish="boards" size={[0.42, 0.84, 0.05]} />
      <Frame at={[0.85, 0.5, 0.92]} size={[0.42, 0.84]} />
      <Block at={[0.99, 0.5, 0.95]} color="#D5DADF" finish="metal" size={[0.025, 0.2, 0.025]} />
      <Block at={[0.85, 0.05, 1.12]} color="#B9BEC4" size={[0.7, 0.06, 0.42]} />
      <Block at={[1.2, 0.86, 0.93]} color="#FFF3D0" glow="#FFE2A0" glowStrength={1.2} size={[0.06, 0.1, 0.04]} />

      {/* First-floor slab and the terrace's glass rail. */}
      <Block at={[0, 1.12, 0.1]} color={SLAB} size={[3.02, 0.1, 2.12]} />
      <Block at={[-1.2, 1.4, 1.08]} color="#9CC7E6" finish="glass" opacity={0.35} size={[0.6, 0.44, 0.02]} />
      <Block at={[-1.2, 1.63, 1.08]} color="#C9D0D7" finish="metal" size={[0.64, 0.025, 0.04]} />
      <Block at={[-1.49, 1.4, 0.3]} color="#9CC7E6" finish="glass" opacity={0.35} size={[0.02, 0.44, 1.56]} />
      <Block at={[-1.49, 1.63, 0.3]} color="#C9D0D7" finish="metal" size={[0.04, 0.025, 1.6]} />

      {/* Upper floor: a timber box that overhangs on the right. */}
      <Block at={[0.75, 1.65, -0.05]} color={TIMBER} finish="boards" size={[2.8, 0.95, 1.7]} />
      <Glazing at={[0.75, 1.66, 0.8]} size={[1.9, 0.5, 0.03]} />
      <Frame at={[0.75, 1.66, 0.82]} bars={2} size={[1.9, 0.5]} />
      <Block at={[0.75, 1.39, 0.84]} color={SLAB} size={[2, 0.03, 0.08]} />
      <Rod at={[2, 0.57, 0.65]} color="#B4BBC3" finish="metal" height={1.02} radius={0.04} />

      {/* Roof slab with its fascia, and the solar panels on their frames. */}
      <Block at={[0.75, 2.17, -0.05]} color={SLAB} size={[3.02, 0.1, 1.92]} />
      <Block at={[0.75, 2.2, -0.05]} color="#6D747C" size={[2.86, 0.06, 1.76]} />
      {[0.2, 1.25].map((x) => (
        <group key={x} position={[x, 2.33, -0.05]} rotation={[-0.3, 0, 0]}>
          <Block at={[0, 0, 0]} color="#C9D0D7" finish="metal" size={[0.9, 0.035, 0.6]} />
          <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.84, 0.54]} />
            <meshPhysicalMaterial clearcoat={1} clearcoatRoughness={0.05} envMapIntensity={1.8} map={textures.solar()} metalness={0.4} roughness={0.2} />
          </mesh>
        </group>
      ))}

      {/* Tree and shrubs. */}
      <Tree at={[-2.5, 0, 0.55]} />
      <Foliage at={[-1.6, 0.2, 1.25]} count={70} seed={6} size={SHRUB_A} />
      <Foliage at={[-1.98, 0.15, 1.5]} count={46} seed={7} size={SHRUB_B} />
      <Foliage at={[1.6, 0.16, 1.2]} count={50} seed={8} size={SHRUB_B} />

      {/* A paved path to the door, and the driveway. */}
      {[1.45, 1.85, 2.25, 2.65].map((z) => (
        <Block at={[0.85, 0.02, z]} color="#C9CDD2" key={z} size={[0.62, 0.035, 0.32]} />
      ))}
      <Block at={[2.3, 0.015, 1.95]} color="#A9AEB5" size={[1.7, 0.03, 1.1]} />

      {/* The car, and its charger. */}
      <Car at={[2.3, 0, 1.95]} />
      <Block at={[2.9, 0.3, 1.25]} color="#E6E9EC" size={[0.09, 0.6, 0.09]} />
      <Block at={[2.9, 0.5, 1.3]} color="#35D07F" glow="#35D07F" glowStrength={2} size={[0.04, 0.04, 0.02]} />
    </group>
  )
}
