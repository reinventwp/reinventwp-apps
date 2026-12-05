import { lighten, type Palette } from "@mui/material/styles";

export interface FluidGradientColorPack {
  /** CSS color painted behind the moving fluid colors. */
  background: string;
  /** Four CSS colors mixed by the fluid shader. */
  colors: readonly [string, string, string, string];
  /** CSS color used by the translucent surface overlay. @defaultValue "#ffffff" */
  surface?: string;
}

export interface FluidGradientTheme {
  /** Default color pack used by fluid-gradient components. */
  default: FluidGradientColorPack;
}

declare module "@mui/material/styles" {
  interface Theme {
    fluidGradient: FluidGradientTheme;
  }

  interface ThemeOptions {
    fluidGradient?: FluidGradientTheme;
  }
}

const fallback: FluidGradientColorPack = {
  background: "#f8f4ff",
  colors: ["#ff76ac", "#8045ec", "#4370ff", "#ffb27c"],
  surface: "#ffffff",
};

/** Creates a light fluid palette from the active MUI/WordPress theme. */
const create = (palette: Palette): FluidGradientTheme => ({
  default: {
    background: lighten(palette.primary.main, 0.92),
    colors: [
      lighten(palette.primary.main, 0.3),
      lighten(palette.secondary.main, 0.32),
      lighten(palette.info.main, 0.3),
      "#ffb27c",
    ],
    surface: palette.background.paper,
  },
});

const fluidGradient = {
  palette: {
    create,
    fallback,
  },
};

export default fluidGradient;
