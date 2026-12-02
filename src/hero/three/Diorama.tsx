// Copied from reinventwp-next src/content/HomePage/sections/hero/three/Diorama.tsx (the homepage hero); keep the two in step.
import { Environment, Lightformer } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import eras from './eras'
import FutureHome3D from './FutureHome3D'
import ModernHouse3D from './ModernHouse3D'
import OldHouse3D from './OldHouse3D'
import textures from './textures'

export interface DioramaProps {
  /** Which scene of the story to show: 0 old, 1 modern, 2 future. */
  scene: number
  /** Seconds a change of scene takes. */
  changeS: number
  /** The pointer over the hero, from -1 to 1 on each axis. */
  pointer: RefObject<{ x: number; y: number }>
  /** Called once the first frame is drawn. */
  onReady: () => void
}

const TAU = Math.PI * 2
/** Three-quarter view of the house. */
const BASE_TURN = -0.45
const FOV = 30
/** Where the camera starts; every frame it is placed again to fit the panel (see `fitCamera`). */
const CAMERA: [number, number, number] = [0, 7, 22]
/** The diorama's height, from under the rock to the top of the tallest roof, and its width, in scene units. */
const MODEL = { height: 6.6, width: 8, below: 2.7 }
/** Room the headline and company line take at the top of the panel, in pixels. */
const COPY_PX = 290

/**
 * How far back the camera sits, and the height it looks at, so the diorama fills the room under the copy without
 * touching it, sits just above the bottom edge, and never grows wider than about half the panel.
 */
function fitCamera(width: number, height: number): { distance: number; lookY: number } {
  const room = Math.max(160, height - COPY_PX)
  const pxPerUnit = Math.min((room * 0.92) / MODEL.height, (width * 0.5) / MODEL.width)
  const visible = height / pxPerUnit
  return { distance: visible / (2 * Math.tan((FOV * Math.PI) / 360)), lookY: visible / 2 - MODEL.below - (room * 0.04) / pxPerUnit }
}

/** The plain material of a light panel in the reflection, so its colour can follow the scene. */
const glow = (panel: THREE.Mesh | null): THREE.MeshBasicMaterial | null => (panel ? (panel.material as THREE.MeshBasicMaterial) : null)

/** Tufts of grass scattered over the plot, so the lawn has a height and an edge instead of being a flat disc. */
function Tufts({ material }: { material: RefObject<THREE.MeshStandardMaterial | null> }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const COUNT = 320

  useEffect(() => {
    if (!mesh.current) return
    const place = new THREE.Object3D()
    let state = 17
    const random = () => {
      state = (state * 16807) % 2147483647
      return state / 2147483647
    }
    for (let index = 0; index < COUNT; index += 1) {
      // More tufts towards the edge, where a real lawn is longer; none where the house and the drive stand.
      const distance = 1.9 + Math.sqrt(random()) * 2
      const angle = random() * TAU
      place.position.set(Math.cos(angle) * distance, 0.03, Math.sin(angle) * distance)
      place.rotation.set((random() - 0.5) * 0.5, random() * TAU, (random() - 0.5) * 0.5)
      const size = 0.45 + random() * 0.6
      place.scale.set(size, size * (0.7 + random() * 0.9), size)
      place.updateMatrix()
      mesh.current.setMatrixAt(index, place.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
  }, [])

  return (
    <instancedMesh args={[undefined, undefined, COUNT]} ref={mesh} userData={{ noShadow: true }}>
      <coneGeometry args={[0.035, 0.14, 4]} />
      <meshStandardMaterial ref={material} roughness={0.95} />
    </instancedMesh>
  )
}

/** The plot's underside: a cone of rock, pushed in and out so it looks broken off, not turned on a lathe. */
function useRock(): THREE.BufferGeometry {
  return useMemo(() => {
    const cone = new THREE.ConeGeometry(3.72, 1.9, 44, 9)
    const position = cone.attributes.position
    const point = new THREE.Vector3()
    for (let index = 0; index < position.count; index += 1) {
      point.fromBufferAttribute(position, index)
      // The rim (which sits under the lawn once the cone is turned over) stays round; the rest is rough.
      const rough = THREE.MathUtils.smoothstep(-point.y, -0.9, 0.2)
      const lump =
        Math.sin(point.x * 2.3 + point.y * 3.1) * Math.cos(point.z * 2.7 - point.y * 1.9) * 0.6 +
        Math.sin(point.x * 6.1 - point.z * 5.3 + point.y * 7.7) * 0.4
      point.x *= 1 + lump * 0.2 * rough
      point.z *= 1 + lump * 0.2 * rough
      point.y += lump * 0.14 * rough
      position.setXYZ(index, point.x, point.y, point.z)
    }
    cone.computeVertexNormals()
    return cone
  }, [])
}

/** Slow start, slow stop. */
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

function Stage({ scene, changeS, pointer, onReady }: DioramaProps) {
  const world = useRef<THREE.Group>(null)
  const old = useRef<THREE.Group>(null)
  const modern = useRef<THREE.Group>(null)
  const future = useRef<THREE.Group>(null)
  const sun = useRef<THREE.DirectionalLight>(null)
  const sky = useRef<THREE.HemisphereLight>(null)
  const land = useRef<THREE.MeshStandardMaterial>(null)
  const rock = useRef<THREE.MeshStandardMaterial>(null)
  const soil = useRef<THREE.MeshStandardMaterial>(null)
  const bank = useRef<THREE.MeshStandardMaterial>(null)
  const tufts = useRef<THREE.MeshStandardMaterial>(null)
  const skyGlow = useRef<THREE.Mesh>(null)
  const sunGlow = useRef<THREE.Mesh>(null)
  const groundGlow = useRef<THREE.Mesh>(null)
  /** The change in progress: from one scene to another, `progress` 0 to 1. */
  const change = useRef({ from: scene, to: scene, progress: 1 })
  const eased = useRef({ x: 0, y: 0 })
  const drawn = useRef(false)
  const look = useMemo(() => new THREE.Vector3(), [])
  const rockShape = useRock()
  const lawn = useMemo(() => {
    const map = textures.lawn().clone()
    map.repeat.set(3, 3)
    map.needsUpdate = true
    return map
  }, [])

  useEffect(() => {
    if (scene !== change.current.to) change.current = { from: change.current.to, to: scene, progress: 0 }
  }, [scene])

  useEffect(() => {
    world.current?.traverse((object) => {
      if (!(object as THREE.Mesh).isMesh || object.userData.noShadow) return
      Object.assign(object, { castShadow: true, receiveShadow: true })
    })
  }, [])

  useFrame(({ camera, clock, size }, delta) => {
    const step = change.current
    step.progress = Math.min(1, step.progress + delta / changeS)
    const blend = easeInOut(step.progress)
    const from = eras[step.from]
    const to = eras[step.to]

    // The island makes one full turn per change; the old home shrinks away in the first half, the new one grows in the second.
    const { smoothstep } = THREE.MathUtils
    ;[old, modern, future].forEach((home, index) => {
      if (!home.current) return
      let presence = 0
      if (index === step.to) presence = smoothstep(step.progress, 0.45, 1)
      else if (index === step.from) presence = 1 - smoothstep(step.progress, 0, 0.55)
      home.current.visible = presence > 0.001
      home.current.scale.setScalar(Math.max(presence, 0.001))
    })

    eased.current.x += ((pointer.current?.x ?? 0) - eased.current.x) * Math.min(1, delta * 3)
    eased.current.y += ((pointer.current?.y ?? 0) - eased.current.y) * Math.min(1, delta * 3)
    if (world.current) world.current.rotation.y = BASE_TURN + blend * TAU + Math.sin(clock.elapsedTime * 0.3) * 0.22 + eased.current.x * 0.45

    sun.current?.color.lerpColors(from.sun, to.sun, blend)
    sun.current?.position.lerpVectors(from.sunPosition, to.sunPosition, blend)
    if (sun.current) sun.current.intensity = THREE.MathUtils.lerp(from.sunStrength, to.sunStrength, blend)
    sky.current?.color.lerpColors(from.sky, to.sky, blend)
    sky.current?.groundColor.lerpColors(from.bounce, to.bounce, blend)
    if (sky.current) sky.current.intensity = THREE.MathUtils.lerp(from.skyStrength, to.skyStrength, blend)
    land.current?.color.lerpColors(from.land, to.land, blend)
    rock.current?.color.lerpColors(from.rock, to.rock, blend)
    soil.current?.color.lerpColors(from.rock, to.rock, blend).multiplyScalar(0.72)
    bank.current?.color.lerpColors(from.rock, to.rock, blend).multiplyScalar(0.55)
    tufts.current?.color.lerpColors(from.land, to.land, blend).multiplyScalar(0.6)

    // What shiny surfaces mirror follows the scene too: the sky above, the sun where it stands, the land below.
    const skyStrength = THREE.MathUtils.lerp(from.skyStrength, to.skyStrength, blend)
    glow(skyGlow.current)?.color.lerpColors(from.sky, to.sky, blend).multiplyScalar(skyStrength * 1.5)
    glow(groundGlow.current)?.color.lerpColors(from.bounce, to.bounce, blend).multiplyScalar(0.5)
    glow(sunGlow.current)?.color.lerpColors(from.sun, to.sun, blend).multiplyScalar(THREE.MathUtils.lerp(from.sunStrength, to.sunStrength, blend) * 3)
    sunGlow.current?.position.lerpVectors(from.sunPosition, to.sunPosition, blend).setLength(18)
    sunGlow.current?.lookAt(0, 0, 0)

    const { distance, lookY } = fitCamera(size.width, size.height)
    // A low viewpoint, nearer eye level: looking down from above is what makes a scene read as a model on a table.
    camera.position.set(eased.current.x * 1.2, lookY + distance * 0.1 - eased.current.y * 0.9, distance)
    camera.lookAt(look.set(0, lookY, 0))

    if (!drawn.current) {
      drawn.current = true
      onReady()
    }
  })

  return (
    <>
      <hemisphereLight ref={sky} />
      <directionalLight castShadow ref={sun} shadow-bias={-0.0003} shadow-mapSize={[2048, 2048]} shadow-normalBias={0.03} shadow-radius={5}>
        <orthographicCamera args={[-7, 7, 7, -7, 0.5, 40]} attach="shadow-camera" />
      </directionalLight>

      {/* What glass, paint and metal mirror: drawn here, with no image to download, and tinted every frame. */}
      {/* Kept low as a light, so the sun still throws clear shadows; glass, paint and metal turn it up for themselves. */}
      <Environment environmentIntensity={0.3} frames={Infinity} resolution={128}>
        <Lightformer form="rect" position={[0, 14, 0]} ref={skyGlow} rotation={[Math.PI / 2, 0, 0]} scale={[40, 40, 1]} />
        <Lightformer form="rect" position={[0, -10, 0]} ref={groundGlow} rotation={[-Math.PI / 2, 0, 0]} scale={[40, 40, 1]} />
        <Lightformer form="circle" ref={sunGlow} scale={5} />
      </Environment>

      <group ref={world}>
        {/* A floating plot of land: lawn on top, a band of soil, broken rock underneath. */}
        <mesh position={[0, -0.2, 0]}>
          <cylinderGeometry args={[4, 3.92, 0.4, 72]} />
          {/* The slab's cut side is earth; only its top is lawn. */}
          <meshStandardMaterial attach="material-0" bumpMap={textures.grain()} bumpScale={3} ref={bank} roughness={1} />
          <meshStandardMaterial attach="material-1" bumpMap={textures.grain()} bumpScale={2.4} map={lawn} ref={land} roughness={0.95} />
          <meshStandardMaterial attach="material-2" color="#3A2A1C" roughness={1} />
        </mesh>
        <mesh position={[0, -0.52, 0]}>
          <cylinderGeometry args={[3.92, 3.74, 0.26, 72]} />
          <meshStandardMaterial bumpMap={textures.grain()} bumpScale={3} ref={soil} roughness={1} />
        </mesh>
        <mesh geometry={rockShape} position={[0, -1.58, 0]} rotation={[Math.PI, 0, 0]}>
          <meshStandardMaterial bumpMap={textures.grain()} bumpScale={4} flatShading ref={rock} roughness={1} />
        </mesh>
        <Tufts material={tufts} />

        <group ref={old}><OldHouse3D /></group>
        <group ref={modern}><ModernHouse3D /></group>
        <group ref={future}><FutureHome3D /></group>
      </group>
    </>
  )
}

/** The story in 3D: a floating plot of land whose home is rebuilt as the scene changes. Stops drawing off screen. */
export default function Diorama(props: DioramaProps) {
  const frame = useRef<HTMLDivElement>(null)
  const [onScreen, setOnScreen] = useState(true)

  useEffect(() => {
    if (!frame.current) return undefined
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting))
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div aria-hidden ref={frame} style={{ inset: 0, position: 'absolute' }}>
      <Canvas
        camera={{ far: 120, fov: FOV, near: 0.5, position: CAMERA }}
        dpr={[1, 1.75]}
        frameloop={onScreen ? 'always' : 'never'}
        gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        shadows="soft"
      >
        <Stage {...props} />
      </Canvas>
    </div>
  )
}
