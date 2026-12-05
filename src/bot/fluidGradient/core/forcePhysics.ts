const modes = {
  magnet: {
    label: "Magnet",
    description: "Pulls and compresses nearby color clouds toward the force shape.",
  },
  blow: {
    label: "Blow",
    description: "Advects the color clouds as wind, stretching them into rotating swirls.",
  },
  solid: {
    label: "Solid",
    description: "Makes color clouds collide with the shape, split around it, and form a wake.",
  },
} as const;

/** Supported interaction model between the force shape and color clouds. */
export type FluidGradientOrbForcePhysics = keyof typeof modes;

const forcePhysics = {
  defaultMode: "blow" as FluidGradientOrbForcePhysics,
  modes,
  /** Returns whether a string is a supported force-physics mode. */
  isMode(value: string): value is FluidGradientOrbForcePhysics {
    return value in modes;
  },
  /** Converts a public force-physics mode into its numeric shader uniform. */
  toUniform(mode: FluidGradientOrbForcePhysics) {
    if (mode === "magnet") return 0;
    if (mode === "solid") return 2;
    return 1;
  },
};

export default forcePhysics;
