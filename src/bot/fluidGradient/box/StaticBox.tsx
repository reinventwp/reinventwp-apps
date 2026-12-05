import {
  Box,
  type BoxProps,
  type SxProps,
  type Theme,
} from "@mui/material";
import type { ReactNode } from "react";
import type { FluidGradientColorPack } from "../palette";
import {
  createOrbIconPalette,
  createStaticGradientBackground,
} from "../core/staticVisual";

export interface FluidGradientStaticBoxProps
  extends Omit<BoxProps, "children"> {
  /** Application content rendered above the static gradient. */
  children: ReactNode;
  /** Stable text seed used to generate the palette and cloud layout. @defaultValue "surface" */
  shapeReference?: string;
  /** Explicit palette. When omitted, one is generated from `shapeReference`. */
  colorPack?: FluidGradientColorPack;
  /** Light surface overlay opacity from 0 (transparent) to 1 (opaque). @defaultValue 0 */
  surfaceOpacity?: number;
  /** MUI system styles applied only to the foreground content wrapper. */
  contentSx?: SxProps<Theme>;
}

const clampOpacity = (value: number) =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Renders a WebGL-free static box using the same visual system as OrbIcon. */
export default function FluidGradientStaticBox({
  children,
  shapeReference = "surface",
  colorPack,
  surfaceOpacity = 0,
  contentSx,
  sx,
  ...boxProps
}: FluidGradientStaticBoxProps) {
  const resolvedColorPack =
    colorPack ?? createOrbIconPalette(shapeReference);

  return (
    <Box
      {...boxProps}
      sx={[
        {
          position: "relative",
          overflow: "hidden",
          isolation: "isolate",
          backgroundColor: resolvedColorPack.background,
          backgroundImage: createStaticGradientBackground(
            shapeReference,
            resolvedColorPack,
          ),
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {clampOpacity(surfaceOpacity) > 0 && (
        <Box
          aria-hidden="true"
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 0,
            pointerEvents: "none",
            backgroundColor: resolvedColorPack.surface ?? "#ffffff",
            opacity: clampOpacity(surfaceOpacity),
          }}
        />
      )}

      <Box
        sx={[
          { position: "relative", zIndex: 1 },
          ...(Array.isArray(contentSx) ? contentSx : [contentSx]),
        ]}
      >
        {children}
      </Box>
    </Box>
  );
}
