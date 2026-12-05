import { Box, type BoxProps } from "@mui/material";
import { useMemo } from "react";
import fluidGradient, {
  type FluidGradientColorPack,
} from "../palette";
import FluidGradientOrbV2Canvas from "../core/FluidGradientCanvas";
import type { FluidGradientOrbDebugView } from "../core/types";
import forcePhysics, {
  type FluidGradientOrbForcePhysics,
} from "../core/forcePhysics";
import FluidGradientOrbCanvas, {
  createAiVisemeShape,
} from "./FluidGradientOrbCanvas";

export interface FluidGradientOrbProps extends Omit<BoxProps, "children"> {
  /** Current spoken word or other text used to generate the force shape. @defaultValue "" */
  shapeReference?: string;
  /** Orb width and height in CSS pixels. @defaultValue 20 */
  size?: number;
  /** Four-color palette and background colors. Defaults to a stable generated palette. */
  colorPack?: FluidGradientColorPack;
  /** Strength of the four fluid colors, from 0 (hidden) to 1 (full). @defaultValue 0.8 */
  colorIntensity?: number;
  /** Normalized audio energy from 0 (silent) to 1 (peak). Non-finite values become 0. @defaultValue 0 */
  loudness?: number;
  /** Autonomous gradient animation speed, from 0 (still) to 2 (fast). @defaultValue 1 */
  movementSpeed?: number;
  /** Grain overlay opacity from 0 (none) to 1 (strong). @defaultValue 0.45 */
  noiseIntensity?: number;
  /** Grain texture tile size in pixels, clamped from 24 to 320. @defaultValue 128 */
  noiseSize?: number;
  /** White surface overlay opacity from 0 (transparent) to 1 (opaque). @defaultValue 0.08 */
  surfaceOpacity?: number;
  /** Multiplier for how strongly the force disturbs the color clouds, from 0 to 3. @defaultValue 1 */
  butterflyEffect?: number;
  /** Force travel distance from 0 (tight) to 100 (widest spread). @defaultValue 32 */
  forceDistance?: number;
  /** Interaction model used by the invisible force. @defaultValue "blow" */
  forcePhysics?: FluidGradientOrbForcePhysics;
  /** Loudness-driven force expansion percentage, clamped from 0 to 200. @defaultValue 100 */
  loudnessSensitivity?: number;
  /** Renderer layer shown for visual debugging. @defaultValue "combined" */
  debugView?: FluidGradientOrbDebugView;
}

const noiseTexture =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")";

/** Keeps a visual control inside its supported range. */
const clamp = (value: number, minimum = 0, maximum = 1) =>
  Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : minimum;

/** Creates a stable hash used only to rotate generated fallback palettes. */
const hashValue = (value: string) => {
  let hash = 17;

  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }

  return hash >>> 0;
};

/** Creates a fallback palette without sharing implementation with earlier versions. */
const createFallbackPalette = (value: string): FluidGradientColorPack => {
  if (!value.trim()) return fluidGradient.palette.fallback;

  const hue = hashValue(value) % 360;
  return {
    background: `hsl(${(hue + 238) % 360}, 58%, 88%)`,
    colors: [
      `hsl(${hue}, 84%, 70%)`,
      `hsl(${(hue + 58) % 360}, 78%, 62%)`,
      `hsl(${(hue + 164) % 360}, 82%, 58%)`,
      `hsl(${(hue + 286) % 360}, 86%, 76%)`,
    ],
    surface: "#ffffff",
  };
};

/** Renders a standalone circular fluid-gradient visual. */
export default function FluidGradientOrb({
  shapeReference = "",
  size = 20,
  colorPack,
  colorIntensity = 0.8,
  loudness = 0,
  movementSpeed = 1,
  noiseIntensity = 0.45,
  noiseSize = 128,
  surfaceOpacity = 0.08,
  butterflyEffect = 1,
  forceDistance = 32,
  forcePhysics: selectedForcePhysics = forcePhysics.defaultMode,
  loudnessSensitivity = 100,
  debugView = "combined",
  sx,
  ...boxProps
}: FluidGradientOrbProps) {
  const fallbackPalette = useMemo(
    () => createFallbackPalette(shapeReference),
    [shapeReference],
  );
  const resolvedColorPack = colorPack ?? fallbackPalette;
  const colorStrength = clamp(colorIntensity);
  const grainStrength = clamp(noiseIntensity);
  const grainSize = clamp(noiseSize, 24, 320);
  const glassOpacity = clamp(surfaceOpacity);
  const forceShape = useMemo(
    () => createAiVisemeShape(shapeReference),
    [shapeReference],
  );
  const externalForce = useMemo(
    () => ({
      butterflyEffect: clamp(butterflyEffect, 0, 3),
      distance: clamp(forceDistance, 0, 100),
      energy: clamp(loudness),
      physics: selectedForcePhysics,
      sensitivity: clamp(loudnessSensitivity, 0, 200),
      shape: forceShape,
    }),
    [
      butterflyEffect,
      forceDistance,
      forceShape,
      loudness,
      loudnessSensitivity,
      selectedForcePhysics,
    ],
  );
  return (
    <Box
      {...boxProps}
      aria-hidden="true"
      sx={[
        {
          position: "relative",
          isolation: "isolate",
          flex: "0 0 auto",
          width: size,
          height: size,
          overflow: "hidden",
          borderRadius: "50%",
          backgroundColor:
            debugView === "force" ? "#ffffff" : resolvedColorPack.background,
          boxShadow:
            "inset 1px 1px 1px rgba(255,255,255,0.58), inset -2px -2px 5px rgba(15,23,42,0.14), 0 1px 3px rgba(15,23,42,0.12)",
          "&::before": {
            content: '\"\"',
            position: "absolute",
            inset: 0,
            zIndex: 1,
            pointerEvents: "none",
            backgroundColor: resolvedColorPack.surface || "#ffffff",
            opacity:
              debugView === "force"
                ? 0
                : glassOpacity + (1 - colorStrength) * 0.38,
          },
          "&::after": {
            content: '\"\"',
            position: "absolute",
            inset: 0,
            zIndex: 2,
            pointerEvents: "none",
            backgroundImage: noiseTexture,
            backgroundSize: `${grainSize}px ${grainSize}px`,
            mixBlendMode: "overlay",
            opacity: debugView === "force" ? 0 : grainStrength * 0.58,
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {debugView !== "force" && (
        <FluidGradientOrbV2Canvas
          colorPack={resolvedColorPack}
          colorIntensity={colorStrength}
          loudness={0}
          movementSpeed={clamp(movementSpeed, 0, 2)}
          debugView="base"
          externalForce={debugView === "combined" ? externalForce : undefined}
        />
      )}
      {debugView === "force" && (
        <FluidGradientOrbCanvas
          colorPack={resolvedColorPack}
          colorIntensity={colorStrength}
          loudness={clamp(loudness)}
          movementSpeed={clamp(movementSpeed, 0, 2)}
          forceDistance={clamp(forceDistance, 0, 100)}
          forcePhysics={selectedForcePhysics}
          loudnessSensitivity={clamp(loudnessSensitivity, 0, 200)}
          shapeReference={shapeReference}
          debugView={debugView}
        />
      )}
    </Box>
  );
}
