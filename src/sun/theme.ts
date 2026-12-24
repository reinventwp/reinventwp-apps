import { createTheme } from "@mui/material/styles";
import base from "../theme";
import { colorSets, tokens } from "./tokens";

/** The hub's MUI theme for one set of colours. The assistant keeps ../theme.ts. */
function hubTheme(mode: "light" | "dark") {
  const set = colorSets[mode];
  const { color, sun } = tokens;
  return createTheme({
    palette: {
      mode,
      primary: { main: set.accent, dark: set.accentHover, contrastText: set.onAccent },
      success: { main: set.success },
      text: { primary: set.text, secondary: set.textSecondary },
      divider: set.separator,
    },
    typography: { fontFamily: base.typography.fontFamily, body1: { fontSize: "1.05rem" }, body2: { fontSize: "1rem" } },
    components: {
      // Buttons with an href are <a> tags, and wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
      MuiButton: {
        styleOverrides: {
          root: { textTransform: "none" },
          containedPrimary: {
            background: sun.accent,
            color: color.onAccent,
            "&:hover, &:focus, &:active": { background: color.accentHover, color: color.onAccent },
          },
          outlinedPrimary: { borderColor: color.accent, color: color.accent, "&:hover, &:focus, &:active": { borderColor: color.accent, color: color.accent } },
        },
      },
      MuiIconButton: { styleOverrides: { root: { "&:hover, &:focus, &:active": { color: color.accent } } } },
      MuiChip: {
        styleOverrides: {
          outlined: { borderColor: color.controlBorder },
          filledPrimary: { background: sun.accent, color: color.onAccent, "&:hover, &:focus, &.Mui-focusVisible": { background: color.accentHover } },
        },
      },
      MuiTooltip: { styleOverrides: { tooltip: { fontSize: "0.85rem" }, popper: { zIndex: 10002 } } },
      MuiDialog: { styleOverrides: { root: { zIndex: 10001 } } },
    },
  });
}

export const hubThemes = { light: hubTheme("light"), dark: hubTheme("dark") };
