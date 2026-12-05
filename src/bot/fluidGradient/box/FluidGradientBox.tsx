import {
  Box,
  type BoxProps,
  type SxProps,
  type Theme,
  useTheme,
} from "@mui/material";
import { useMemo, type ReactNode } from "react";
import fluidGradient, {
  type FluidGradientColorPack,
} from "../palette";
import type { FluidGradientOrbExternalForce } from "../core/externalForce";
import forcePhysics, {
  type FluidGradientOrbForcePhysics,
} from "../core/forcePhysics";
import type { FluidGradientOrbDebugView } from "../core/types";
import FluidGradientOrbV2Canvas from "../core/FluidGradientCanvas";
import { createAiVisemeShape } from "../orb/FluidGradientOrbCanvas";

export interface FluidGradientBoxProps extends Omit<BoxProps, "children"> {
  /** Application content rendered above the fluid gradient. */
  children: ReactNode;
  /** Current spoken word or other text used to generate the force shape. @defaultValue "" */
  shapeReference?: string;
  /** Four-color palette and background colors. Defaults to the active theme palette. */
  colorPack?: FluidGradientColorPack;
  /** Strength of the four fluid colors, from 0 (hidden) to 1 (full). @defaultValue 0.8 */
  colorIntensity?: number;
  /** Autonomous gradient animation speed, from 0 (still) to 2 (fast). @defaultValue 1 */
  movementSpeed?: number;
  /** Normalized audio energy from 0 (silent) to 1 (peak). Non-finite values become 0. @defaultValue 0 */
  loudness?: number;
  /** Grain overlay opacity from 0 (none) to 1 (strong). @defaultValue 1 */
  noiseIntensity?: number;
  /** Grain texture tile size in pixels, clamped from 24 to 320. @defaultValue 128 */
  noiseSize?: number;
  /** White surface overlay opacity from 0 (transparent) to 1 (opaque). @defaultValue 0.18 */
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
  /** MUI system styles applied only to the foreground content wrapper. */
  contentSx?: SxProps<Theme>;
}

const noiseTexture =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")";

/** Keeps a v2 tuning value inside its supported range. */
const clamp = (value: number, minimum: number, maximum: number) =>
  Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : minimum;

/** Renders a rectangular fluid-gradient surface behind application content. */
export default function FluidGradientBox({
  children,
  shapeReference = "",
  colorPack,
  colorIntensity = 0.8,
  movementSpeed = 1,
  loudness = 0,
  noiseIntensity = 1,
  noiseSize = 128,
  surfaceOpacity = 0.18,
  butterflyEffect = 1,
  forceDistance = 32,
  forcePhysics: selectedForcePhysics = forcePhysics.defaultMode,
  loudnessSensitivity = 100,
  debugView = "combined",
  contentSx,
  sx,
  ...boxProps
}: FluidGradientBoxProps) {
  const theme = useTheme();
  const resolvedColorPack =
    colorPack ??
    theme.fluidGradient?.default ??
    fluidGradient.palette.fallback;
  const colorStrength = clamp(colorIntensity, 0, 1);
  const loudnessStrength = clamp(loudness, 0, 1);
  const grainStrength = clamp(noiseIntensity, 0, 1);
  const grainSize = clamp(noiseSize, 24, 320);
  const glassStrength = clamp(surfaceOpacity, 0, 1);
  const forceShape = useMemo(
    () => createAiVisemeShape(shapeReference),
    [shapeReference],
  );
  const externalForce = useMemo<FluidGradientOrbExternalForce>(
    () => ({
      butterflyEffect: clamp(butterflyEffect, 0, 3),
      distance: clamp(forceDistance, 0, 100),
      energy: loudnessStrength,
      physics: selectedForcePhysics,
      sensitivity: clamp(loudnessSensitivity, 0, 200),
      shape: forceShape,
    }),
    [
      butterflyEffect,
      forceDistance,
      forceShape,
      loudnessSensitivity,
      loudnessStrength,
      selectedForcePhysics,
    ],
  );

  return (
    <Box
      {...boxProps}
      sx={[
        {
          position: "relative",
          overflow: "hidden",
          isolation: "isolate",
          backgroundColor:
            debugView === "force" ? "#ffffff" : resolvedColorPack.background,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <FluidGradientOrbV2Canvas
        colorPack={resolvedColorPack}
        colorIntensity={colorStrength}
        movementSpeed={clamp(movementSpeed, 0, 2)}
        loudness={0}
        debugView={debugView === "force" ? "force" : "base"}
        externalForce={debugView === "base" ? undefined : externalForce}
        surface="box"
      />

      {debugView !== "force" && (
        <Box
          aria-hidden="true"
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 1,
            pointerEvents: "none",
            backgroundColor: resolvedColorPack.surface || "#ffffff",
            opacity: glassStrength,
          }}
        />
      )}

      {debugView === "combined" && (
        <Box
          sx={[
            { position: "relative", zIndex: 2 },
            ...(Array.isArray(contentSx) ? contentSx : [contentSx]),
          ]}
        >
          {children}
        </Box>
      )}

      {debugView !== "force" && grainStrength > 0 && (
        <Box
          aria-hidden="true"
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 3,
            pointerEvents: "none",
            backgroundImage: noiseTexture,
            backgroundSize: `${grainSize}px ${grainSize}px`,
            mixBlendMode: "overlay",
            opacity: grainStrength * 0.5,
          }}
        />
      )}
    </Box>
  );
}
