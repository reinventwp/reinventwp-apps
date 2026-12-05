import { Box, type BoxProps } from "@mui/material";
import { useEffect, useRef } from "react";
import type { FluidGradientColorPack } from "../palette";
import type { FluidGradientOrbForceShape } from "../core/externalForce";
import type { FluidGradientOrbForcePhysics } from "../core/forcePhysics";
import type { FluidGradientOrbDebugView } from "../core/types";

interface FluidGradientOrbCanvasProps extends Pick<BoxProps, "sx"> {
  colorPack: FluidGradientColorPack;
  colorIntensity: number;
  loudness: number;
  movementSpeed: number;
  forceDistance: number;
  forcePhysics: FluidGradientOrbForcePhysics;
  loudnessSensitivity: number;
  shapeReference?: string;
  debugView: FluidGradientOrbDebugView;
}

type AiVisemeShape = FluidGradientOrbForceShape;

interface ForcePhysicsResponse {
  offsetX: number;
  offsetY: number;
  radiusScale: number;
  rotation: number;
  stretchX: number;
  stretchY: number;
}

type CanvasRuntimeProps = FluidGradientOrbCanvasProps;

const TWO_PI = Math.PI * 2;
const FORCE_DEBUG_RESOLUTION = 176;
const colorChannelCache = new Map<string, [number, number, number]>();
const NEUTRAL_SHAPE: AiVisemeShape = {
  aspectX: 1,
  aspectY: 1,
  orientation: 0,
  pinch: 0.015,
  turbulence: 0.16,
  harmonic3: 0.018,
  harmonic4: 0.012,
  harmonic5: 0.008,
  phase3: 0,
  phase4: 1.2,
  phase5: 2.4,
};

/** Keeps a number inside a closed interval. */
const clamp = (value: number, minimum = 0, maximum = 1) =>
  Math.min(maximum, Math.max(minimum, value));

/** Creates a stable unsigned hash so the same word always forms the same mouth. */
const hashWord = (word: string) => {
  let hash = 2166136261;

  for (let index = 0; index < word.length; index += 1) {
    hash ^= word.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
};

/** Converts a hash segment into a repeatable value between zero and one. */
const hashUnit = (hash: number, shift: number) =>
  ((hash >>> shift) & 0xff) / 255;

/** Counts phonetic character groups without pretending to be a human lip model. */
const countCharacters = (word: string, characters: string) =>
  [...word].reduce(
    (total, character) => total + (characters.includes(character) ? 1 : 0),
    0,
  );

/**
 * Maps a written word to a deterministic closed-loop "AI viseme".
 * Vowels influence aperture, consonant families influence pinching and edge detail,
 * and the word hash supplies non-semantic topology so repeated words remain recognizable.
 */
export const createAiVisemeShape = (sourceWord: string): AiVisemeShape => {
  const lowerWord = sourceWord.trim().toLocaleLowerCase();
  const latinWord = lowerWord.replace(/[^a-z0-9]/g, "");
  const word = latinWord || lowerWord || "silence";
  const length = Math.max([...word].length, 1);
  const hash = hashWord(word);
  const openVowels = countCharacters(word, "ao") / length;
  const narrowVowels = countCharacters(word, "eiy") / length;
  const roundedVowels = countCharacters(word, "ouwq") / length;
  const closedConsonants = countCharacters(word, "bmp") / length;
  const fricatives = countCharacters(word, "fsvzxhcj") / length;
  const hardConsonants = countCharacters(word, "kgtd") / length;
  const vowelPresence = countCharacters(word, "aeiouy") / length;

  const verticalAperture =
    0.9 + openVowels * 0.72 + vowelPresence * 0.18 - closedConsonants * 0.38;
  const horizontalAperture =
    0.94 + narrowVowels * 0.62 + closedConsonants * 0.12 - roundedVowels * 0.2;

  return {
    aspectX: clamp(horizontalAperture, 0.72, 1.34),
    aspectY: clamp(verticalAperture, 0.7, 1.38),
    orientation: (hashUnit(hash, 0) - 0.5) * 1.05,
    pinch: clamp(0.025 + closedConsonants * 0.2 + hardConsonants * 0.075, 0, 0.22),
    turbulence: clamp(
      0.18 + fricatives * 0.78 + hardConsonants * 0.28 + hashUnit(hash, 8) * 0.18,
      0.12,
      0.86,
    ),
    harmonic3: 0.018 + hashUnit(hash, 0) * 0.04 + fricatives * 0.055,
    harmonic4: 0.012 + hashUnit(hash, 8) * 0.035 + closedConsonants * 0.04,
    harmonic5: 0.008 + hashUnit(hash, 16) * 0.026 + hardConsonants * 0.045,
    phase3: hashUnit(hash, 0) * TWO_PI,
    phase4: hashUnit(hash, 8) * TWO_PI,
    phase5: hashUnit(hash, 16) * TWO_PI,
  };
};

/** Smoothly approaches a target without depending on the monitor update rate. */
const damp = (current: number, target: number, response: number, delta: number) =>
  current + (target - current) * (1 - Math.exp(-response * delta));

/** Converts loudness and sensitivity into force-shape expansion without changing opacity. */
const calculateLoudnessShapeScale = (energy: number, sensitivity: number) =>
  1 +
  Math.pow(clamp(energy), 0.68) *
    0.28 *
    clamp(sensitivity / 100, 0, 2);

/** Calculates a distinct cloud displacement response for each force material. */
const calculateForcePhysicsResponse = (
  physics: FluidGradientOrbForcePhysics,
  centerX: number,
  centerY: number,
  index: number,
  size: number,
  shape: AiVisemeShape,
  time: number,
  energy: number,
  shapeScale: number,
): ForcePhysicsResponse => {
  const strength = Math.pow(clamp(energy), 0.68);
  const physicalX = centerX;
  const physicalY = -centerY;
  const radialLength = Math.max(Math.hypot(physicalX, physicalY), 0.001);
  const radialX = physicalX / radialLength;
  const radialY = physicalY / radialLength;
  const tangentX = -radialY;
  const tangentY = radialX;
  const radialAngle = Math.atan2(radialY, radialX);

  if (physics === "magnet") {
    const pulse = 0.82 + Math.sin(time * 1.45 + index * 1.7) * 0.18;
    const attraction = size * strength * (0.055 + shape.pinch * 0.12) * pulse;

    return {
      offsetX: -radialX * attraction,
      offsetY: -radialY * attraction,
      radiusScale: 0.9 + strength * 0.14,
      rotation: radialAngle,
      stretchX: 0.78 + strength * 0.08,
      stretchY: 1.12 + strength * 0.22,
    };
  }

  if (physics === "solid") {
    const boundaryRadius = 0.58 * shapeScale;
    const collision = Math.exp(-Math.abs(radialLength - boundaryRadius) * 8);
    const wakeDirection = index % 2 === 0 ? 1 : -1;
    const normalPush = size * strength * (0.035 + collision * 0.075);
    const wake =
      size * strength * collision * (0.07 + shape.turbulence * 0.055) * wakeDirection;

    return {
      offsetX: radialX * normalPush + tangentX * wake,
      offsetY: radialY * normalPush + tangentY * wake,
      radiusScale: 0.76 + strength * collision * 0.18,
      rotation: radialAngle + Math.PI / 2,
      stretchX: 1.2 + strength * collision * 0.38,
      stretchY: 0.7 + (1 - collision) * 0.18,
    };
  }

  const windAngle = shape.orientation + Math.sin(time * 0.42) * 0.72;
  const windX = Math.cos(windAngle);
  const windY = Math.sin(windAngle);
  const windTravel = size * strength * (0.08 + shape.turbulence * 0.055);
  const swirl =
    Math.sin(time * 1.3 + index * 1.65) *
    size *
    strength *
    (0.04 + shape.turbulence * 0.05);

  return {
    offsetX: windX * windTravel + tangentX * swirl,
    offsetY: windY * windTravel + tangentY * swirl,
    radiusScale: 0.88 + strength * 0.24,
    rotation: windAngle,
    stretchX: 1.08 + strength * 0.7,
    stretchY: 0.82 - strength * 0.16,
  };
};

/** Interpolates every numeric feature of an AI viseme. */
const dampShape = (
  current: AiVisemeShape,
  target: AiVisemeShape,
  response: number,
  delta: number,
) => {
  const next = { ...current };

  (Object.keys(next) as Array<keyof AiVisemeShape>).forEach((key) => {
    next[key] = damp(current[key], target[key], response, delta);
  });

  return next;
};

/** Resolves a CSS color once so radial clouds can fade without whitening. */
const resolveColorChannels = (color: string): [number, number, number] => {
  const cached = colorChannelCache.get(color);

  if (cached) return cached;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  canvas.width = 1;
  canvas.height = 1;

  if (!context) return [255, 255, 255];

  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  const channels: [number, number, number] = [red, green, blue];
  colorChannelCache.set(color, channels);
  return channels;
};

/** Creates a transparent stop from the same hue instead of fading toward white. */
const transparentColor = (color: string) => {
  const [red, green, blue] = resolveColorChannels(color);
  return `rgba(${red}, ${green}, ${blue}, 0)`;
};

/** Calculates the closed-loop topology shared by force debugging and cloud displacement. */
const calculateForceTopology = (
  shape: AiVisemeShape,
  angle: number,
  time: number,
  energy: number,
) => {
  const harmonics =
    Math.sin(angle * 3 + shape.phase3) * shape.harmonic3 +
    Math.sin(angle * 4 + shape.phase4) * shape.harmonic4 +
    Math.sin(angle * 5 + shape.phase5) * shape.harmonic5;
  const pinch =
    -shape.pinch * Math.pow(Math.abs(Math.cos(angle - shape.orientation)), 8);
  const turbulence =
    Math.sin(angle * 9 + time * 0.76 + shape.phase4) *
      shape.turbulence *
      (0.012 + energy * 0.028) +
    Math.sin(angle * 14 - time * 0.48 + shape.phase5) *
      shape.turbulence *
      (0.006 + energy * 0.014);

  return harmonics + pinch + turbulence;
};

/** Draws continuous smoke-force magnitude as a soft grayscale density field. */
const drawForceDebug = (
  context: CanvasRenderingContext2D,
  size: number,
  shape: AiVisemeShape,
  time: number,
  energy: number,
  forceDistance: number,
  loudnessSensitivity: number,
  bufferCanvas: HTMLCanvasElement,
  bufferContext: CanvasRenderingContext2D,
) => {
  const resolution = FORCE_DEBUG_RESOLUTION;
  const rotationCosine = Math.cos(shape.orientation);
  const rotationSine = Math.sin(shape.orientation);
  const image = bufferContext.createImageData(resolution, resolution);
  const activeMagnitude = Math.pow(clamp(energy), 0.68);
  const distance = clamp(forceDistance / 100);
  const shapeScale = calculateLoudnessShapeScale(
    energy,
    loudnessSensitivity,
  );

  for (let y = 0; y < resolution; y += 1) {
    for (let x = 0; x < resolution; x += 1) {
      const pointX = ((x + 0.5) / resolution) * 2 - 1;
      const pointY = ((y + 0.5) / resolution) * 2 - 1;
      const rotatedX = pointX * rotationCosine + pointY * rotationSine;
      const rotatedY = -pointX * rotationSine + pointY * rotationCosine;
      const localX = rotatedX / Math.max(shape.aspectX, 0.01);
      const localY = rotatedY / Math.max(shape.aspectY, 0.01);
      const angle = Math.atan2(localY, localX);
      const radialDistance = Math.hypot(localX, localY);
      const topology = calculateForceTopology(shape, angle, time, energy);
      const loopRadius = 0.57 * shapeScale * (1 + topology);
      const distanceFromLoop = radialDistance - loopRadius;
      const smokeWidth =
        0.012 + distance * 0.16 + activeMagnitude * distance * 0.03;
      const mainDensity = Math.exp(
        -(distanceFromLoop * distanceFromLoop) /
          Math.max(smokeWidth * smokeWidth * 2, 0.0001),
      );
      const inwardCurl = Math.exp(
        -Math.pow(distanceFromLoop + 0.19 + Math.sin(angle * 3 - time) * 0.035, 2) /
          (0.008 + distance * 0.052),
      );
      const outwardCurl = Math.exp(
        -Math.pow(distanceFromLoop - 0.2 + Math.sin(angle * 2 + time * 0.7) * 0.045, 2) /
          (0.012 + distance * 0.072),
      );
      const angularDensity =
        0.7 +
        Math.sin(angle * 2.4 - time * 0.72 + shape.phase3) * 0.12 +
        Math.sin(angle * 7.1 + time * 0.43 + shape.phase5) *
          shape.turbulence *
          0.12;
      const magnitude =
        (mainDensity * angularDensity + inwardCurl * 0.28 + outwardCurl * 0.2) *
        activeMagnitude;
      const ink = clamp(Math.pow(Math.max(magnitude, 0), 0.82) * 0.94);
      const shade = Math.round(255 * (1 - ink));
      const offset = (y * resolution + x) * 4;

      image.data[offset] = shade;
      image.data[offset + 1] = shade;
      image.data[offset + 2] = shade;
      image.data[offset + 3] = 255;
    }
  }

  bufferContext.putImageData(image, 0, 0);
  context.globalCompositeOperation = "source-over";
  context.globalAlpha = 1;
  context.imageSmoothingEnabled = true;
  context.drawImage(bufferCanvas, 0, 0, size, size);
};

/** Paints only the transparent smoke-driven color displacement over the v2 base. */
const drawForceOverlay = (
  context: CanvasRenderingContext2D,
  size: number,
  props: CanvasRuntimeProps,
  shape: AiVisemeShape,
  time: number,
  energy: number,
) => {
  const center = size / 2;
  const activeEnergy = Math.pow(clamp(energy), 0.68);
  const shapeScale = calculateLoudnessShapeScale(
    energy,
    props.loudnessSensitivity,
  );

  if (activeEnergy < 0.002) return;

  context.globalCompositeOperation = "source-over";

  [3, 2, 1, 0].forEach((index) => {
    const color = props.colorPack.colors[index];
    const centers = [
      [-0.52 + Math.sin(time * 0.92) * 0.34, 0.37 + Math.cos(time * 0.76) * 0.28],
      [0.32 + Math.cos(time * 0.84 + 1.3) * 0.38, 0.48 + Math.sin(time * 0.72 + 0.7) * 0.28],
      [0.5 + Math.sin(time * 0.78 + 2.2) * 0.36, -0.36 + Math.cos(time * 0.94 + 0.4) * 0.3],
      [-0.3 + Math.cos(time * 0.69 + 2.7) * 0.38, -0.46 + Math.sin(time * 0.88 + 1.8) * 0.3],
    ];
    const [centerX, centerY] = centers[index] ?? centers[0];
    const baseAngle = Math.atan2(centerY, centerX);
    const forceAngle = baseAngle + shape.orientation;
    const topology = calculateForceTopology(shape, forceAngle, time, energy);
    const physics = calculateForcePhysicsResponse(
      props.forcePhysics,
      centerX,
      centerY,
      index,
      size,
      shape,
      time,
      energy,
      shapeScale,
    );
    const shapeForce = topology * size * energy * 2.15 * shapeScale;
    const forceDistance =
      size * energy * (0.07 + shape.turbulence * 0.04) * shapeScale;
    const forceX =
      Math.cos(forceAngle) * forceDistance * shape.aspectX + shapeForce;
    const forceY =
      Math.sin(forceAngle) * forceDistance * shape.aspectY - shapeForce * 0.72;
    const x =
      center + centerX * size * 0.5 * shapeScale + forceX + physics.offsetX;
    const y =
      center - centerY * size * 0.5 * shapeScale + forceY + physics.offsetY;
    const radius = size * (
      0.3 +
      Math.sin(time * (0.1 + index * 0.007) + index) * 0.02 +
      Math.abs(topology) * energy * 0.16 +
      (shapeScale - 1) * 0.12
    ) * physics.radiusScale;

    context.save();
    context.translate(x, y);
    context.rotate(physics.rotation);
    context.scale(physics.stretchX, physics.stretchY);

    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.3, color);
    gradient.addColorStop(1, transparentColor(color));

    context.globalAlpha =
      activeEnergy * (0.16 + props.colorIntensity * 0.2);
    context.fillStyle = gradient;
    context.fillRect(-size * 2, -size * 2, size * 4, size * 4);
    context.restore();
  });
};

export default function FluidGradientOrbCanvas({
  colorPack,
  colorIntensity,
  loudness,
  movementSpeed,
  forceDistance,
  forcePhysics,
  loudnessSensitivity,
  shapeReference,
  debugView,
  sx,
}: FluidGradientOrbCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef<CanvasRuntimeProps>({
    colorPack,
    colorIntensity,
    loudness,
    movementSpeed,
    forceDistance,
    forcePhysics,
    loudnessSensitivity,
    shapeReference,
    debugView,
  });

  useEffect(() => {
    propsRef.current = {
      colorPack,
      colorIntensity,
      loudness,
      movementSpeed,
      forceDistance,
      forcePhysics,
      loudnessSensitivity,
      shapeReference,
      debugView,
    };
  }, [
    colorIntensity,
    colorPack,
    loudness,
    movementSpeed,
    forceDistance,
    forcePhysics,
    loudnessSensitivity,
    shapeReference,
    debugView,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");

    if (!canvas || !context) return;

    let width = 1;
    let height = 1;
    let animationFrame = 0;
    let previousTime = performance.now();
    let visualTime = 0;
    let smoothedEnergy = 0;
    let currentShape = { ...NEUTRAL_SHAPE };
    let targetWord = "";
    let targetShape = { ...NEUTRAL_SHAPE };
    const forceBufferCanvas = document.createElement("canvas");
    const forceBufferContext = forceBufferCanvas.getContext("2d");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    forceBufferCanvas.width = FORCE_DEBUG_RESOLUTION;
    forceBufferCanvas.height = FORCE_DEBUG_RESOLUTION;

    if (!forceBufferContext) return;

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(bounds.width));
      height = Math.max(1, Math.round(bounds.height));
      canvas.width = Math.max(1, Math.round(width * pixelRatio));
      canvas.height = Math.max(1, Math.round(height * pixelRatio));
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    resize();

    const render = (now: number) => {
      const delta = clamp((now - previousTime) / 1000, 0, 0.05);
      const props = propsRef.current;
      const nextWord =
        props.shapeReference?.trim().toLocaleLowerCase() ?? "";
      previousTime = now;

      if (nextWord !== targetWord) {
        targetWord = nextWord;
        targetShape = nextWord ? createAiVisemeShape(nextWord) : { ...NEUTRAL_SHAPE };
      }

      const speed = clamp(props.movementSpeed, 0, 2);
      const motionScale = reducedMotion.matches ? 0.08 : 1;
      visualTime += delta * speed * motionScale;
      const targetEnergy = clamp(props.loudness);
      const energyResponse = targetEnergy > smoothedEnergy ? 18 : 7;
      smoothedEnergy = damp(smoothedEnergy, targetEnergy, energyResponse, delta);
      currentShape = dampShape(
        currentShape,
        targetShape,
        targetWord ? 12 + smoothedEnergy * 4 : 4.5,
        delta,
      );

      const drawSize = Math.max(width, height);
      context.clearRect(0, 0, width, height);
      context.save();
      context.translate((width - drawSize) / 2, (height - drawSize) / 2);
      if (props.debugView === "force") {
        drawForceDebug(
          context,
          drawSize,
          currentShape,
          visualTime,
          smoothedEnergy,
          props.forceDistance,
          props.loudnessSensitivity,
          forceBufferCanvas,
          forceBufferContext,
        );
      } else if (props.debugView === "combined") {
        drawForceOverlay(
          context,
          drawSize,
          props,
          currentShape,
          visualTime,
          smoothedEnergy,
        );
      }
      context.restore();

      animationFrame = requestAnimationFrame(render);
    };

    animationFrame = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <Box
      component="canvas"
      ref={canvasRef}
      sx={[
        {
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
          pointerEvents: "none",
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}
