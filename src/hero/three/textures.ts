// Copied from reinventwp-next src/content/HomePage/sections/hero/three/textures.ts (the homepage hero); keep the two in step.
import * as THREE from 'three'

/*
 * Surface detail drawn once on small canvases (no image files to download): a fine grain that roughens plaster, stone
 * and leaves, timber boards, and a lawn. Real surfaces are never one flat colour; this is most of what stops the
 * houses reading as plastic toys.
 */

const cache = new Map<string, THREE.Texture>()

/** A repeatable pseudo-random number from a seed, so every visit draws the same grain. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

function draw(key: string, size: number, paint: (context: CanvasRenderingContext2D, random: () => number) => void, color = false): THREE.Texture {
  const cached = cache.get(key)
  if (cached) return cached

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) paint(context, seeded(key.length * 7919 + 13))
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  cache.set(key, texture)
  return texture
}

/** Fine speckle, as a height map: used as a bump on matte surfaces. */
function grain(): THREE.Texture {
  return draw('grain', 256, (context, random) => {
    context.fillStyle = '#808080'
    context.fillRect(0, 0, 256, 256)
    for (let index = 0; index < 9000; index += 1) {
      const shade = Math.floor(96 + random() * 64)
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade})`
      context.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 2)
    }
  })
}

/** Upright timber boards with grain; multiplied with the part's colour. */
function boards(): THREE.Texture {
  return draw('boards', 512, (context, random) => {
    const count = 8
    const width = 512 / count
    for (let board = 0; board < count; board += 1) {
      const light = 205 + Math.floor(random() * 50)
      context.fillStyle = `rgb(${light}, ${light}, ${light})`
      context.fillRect(board * width, 0, width, 512)
      for (let line = 0; line < 26; line += 1) {
        const x = board * width + random() * width
        context.strokeStyle = `rgba(60, 40, 20, ${0.05 + random() * 0.12})`
        context.lineWidth = 0.6 + random() * 1.4
        context.beginPath()
        context.moveTo(x, 0)
        context.bezierCurveTo(x + random() * 6 - 3, 170, x + random() * 6 - 3, 340, x + random() * 4 - 2, 512)
        context.stroke()
      }
      context.fillStyle = 'rgba(30, 18, 8, 0.55)'
      context.fillRect(board * width, 0, 2.5, 512)
    }
  }, true)
}

/** A lawn seen from a distance: mottled, never one flat green. Multiplied with the land's colour. */
function lawn(): THREE.Texture {
  return draw('lawn', 512, (context, random) => {
    context.fillStyle = '#C4C4C4'
    context.fillRect(0, 0, 512, 512)
    for (let index = 0; index < 5200; index += 1) {
      const light = 110 + Math.floor(random() * 145)
      context.fillStyle = `rgba(${light}, ${light}, ${light}, ${0.25 + random() * 0.35})`
      const size = 2 + random() * 7
      context.beginPath()
      context.ellipse(random() * 512, random() * 512, size, size * (0.5 + random() * 0.6), random() * Math.PI, 0, Math.PI * 2)
      context.fill()
    }
  }, true)
}

/** Dark-blue solar cells with their silver grid. */
function solar(): THREE.Texture {
  return draw('solar', 256, (context) => {
    context.fillStyle = '#16345F'
    context.fillRect(0, 0, 256, 256)
    context.strokeStyle = 'rgba(190, 215, 245, 0.75)'
    context.lineWidth = 3
    for (let line = 0; line <= 256; line += 64) {
      context.beginPath()
      context.moveTo(line, 0)
      context.lineTo(line, 256)
      context.moveTo(0, line)
      context.lineTo(256, line)
      context.stroke()
    }
    context.strokeStyle = 'rgba(190, 215, 245, 0.25)'
    context.lineWidth = 1
    for (let line = 0; line <= 256; line += 16) {
      context.beginPath()
      context.moveTo(0, line)
      context.lineTo(256, line)
      context.stroke()
    }
  }, true)
}

const textures = { boards, grain, lawn, solar }

export default textures
