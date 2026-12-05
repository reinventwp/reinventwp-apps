import { useMediaQuery, type SxProps, type Theme } from "@mui/material";
import type { ReactNode } from "react";
import FluidGradientBox from "./fluidGradient/box/FluidGradientBox";
import FluidGradientStaticBox from "./fluidGradient/box/StaticBox";
import fluidPalette from "./fluidGradient/palette";

/** The assistant's moving fluid gradient (copied from Natural TTS's FluidGradient, operator 12-05): TTS fallback colours. */
export const FLUID = {
  colorPack: fluidPalette.palette.fallback,
  colorIntensity: 1,
  movementSpeed: 1.2,
  noiseIntensity: 0,
  noiseSize: 24,
  surfaceOpacity: 0.02,
  butterflyEffect: 2,
  forceDistance: 30,
  forcePhysics: "blow" as const,
};

/** Phones, touch screens and reduced motion get the same colours still: no animation running there. */
export const STILL_FLUID = "(hover: none), (max-width: 782px), (prefers-reduced-motion: reduce)";

/** Whether the fluid gradient should stay still here (STILL_FLUID). */
export function useStillFluid(): boolean {
  return useMediaQuery(STILL_FLUID, { noSsr: true });
}

/** A box filled with the fluid gradient (moving, or still on phones), its content on top; `fluid` overrides FLUID. */
export default function FluidFill({ children, sx, contentSx, fluid }: { children: ReactNode; sx?: SxProps<Theme>; contentSx?: SxProps<Theme>; fluid?: Partial<typeof FLUID> }) {
  const still = useStillFluid();
  const look = { ...FLUID, ...fluid };
  return still ? (
    <FluidGradientStaticBox colorPack={look.colorPack} surfaceOpacity={look.surfaceOpacity} shapeReference="send" sx={sx} contentSx={contentSx}>
      {children}
    </FluidGradientStaticBox>
  ) : (
    <FluidGradientBox {...look} sx={sx} contentSx={contentSx}>
      {children}
    </FluidGradientBox>
  );
}
