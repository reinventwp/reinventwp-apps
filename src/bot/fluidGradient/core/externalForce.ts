import type { FluidGradientOrbForcePhysics } from "./forcePhysics";


export interface FluidGradientOrbForceShape {
  aspectX: number;
  aspectY: number;
  orientation: number;
  pinch: number;
  turbulence: number;
  harmonic3: number;
  harmonic4: number;
  harmonic5: number;
  phase3: number;
  phase4: number;
  phase5: number;
}

export interface FluidGradientOrbExternalForce {
  butterflyEffect: number;
  distance: number;
  energy: number;
  physics: FluidGradientOrbForcePhysics;
  sensitivity: number;
  shape: FluidGradientOrbForceShape;
}
