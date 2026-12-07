/**
 * Stand-in for drei's useEnvironment and its preset list (webpack.config.js swaps them in).
 *
 * drei's versions load HDR presets from raw.githack.com. The 3D hero lights its scene with
 * Lightformers only and never asks for a preset or file, so nothing here runs. Swapping the
 * modules keeps that third-party address out of hub-3d.js (WordPress.org review, task #1248).
 */
export function useEnvironment() {
  throw new Error("useEnvironment is not bundled in the Reinvent WP hub: light the scene with Lightformers.");
}
useEnvironment.preload = () => {};
useEnvironment.clear = () => {};

export const presetsObj = {};
