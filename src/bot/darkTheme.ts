import { createTheme, dialogClasses, popoverClasses } from "@mui/material";
import { colorSets } from "../sun/tokens";
import base from "../theme";

/*
 * The chat after dark, in the Apps page's own card only: the hub's dark set (src/sun/tokens.ts). Everywhere else the
 * assistant keeps ../theme.ts and the fallbacks in colors.ts. Every text keeps at least 4.5:1 on the lightest paper of the
 * night, 41, 50, 75 at dawn.
 */

const set = colorSets.dark;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");

/** Errors on the dark paper; the hub's set has no red. */
const ERROR = "#FFA8A1";
/** Menus and dialogs lie over the page: a little lighter than the chat, so their edges show. */
const RAISED = "color-mix(in srgb, rgb(var(--rwpbot-paper)) 95%, rgb(var(--rwpbot-ink)))";
const HOVER = "&:hover, &:focus, &:active";

/** The palette holds plain colours, since MUI calculates with them. */
export const darkTheme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: set.accent, dark: set.accentHover, contrastText: set.onAccent },
    success: { main: set.success },
    error: { main: ERROR },
    warning: { main: set.warning, dark: set.warning },
    // Links; "dark" is their hover colour, so here the lighter one.
    info: { main: set.accent, dark: set.accentHover },
    background: { default: "#101D2C", paper: "#101D2C" },
    text: { primary: set.text, secondary: set.textSecondary },
    divider: set.separator,
    action: { active: set.textSecondary },
  },
  typography: {
    fontFamily: base.typography.fontFamily,
    body1: { fontSize: base.typography.body1.fontSize },
    body2: { fontSize: base.typography.body2.fontSize },
  },
  components: {
    ...base.components,
    // As in ../theme.ts: wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
    MuiButton: {
      styleOverrides: {
        root: { textTransform: "none" },
        containedPrimary: { [HOVER]: { color: set.onAccent } },
        outlinedPrimary: { [HOVER]: { color: set.accent } },
      },
    },
    MuiIconButton: { styleOverrides: { root: { [HOVER]: { color: set.accent } } } },
    MuiLink: { styleOverrides: { root: { [HOVER]: { color: set.accentHover } } } },
    MuiPaper: { styleOverrides: { root: { backgroundColor: RAISED, backgroundImage: "none" } } },
    // MUI's half-strength placeholder is too faint on the dark paper.
    MuiInputBase: { styleOverrides: { input: { "&::placeholder": { opacity: 0.72 } } } },
  },
});

/** The chat's spot, and what opens from it at the end of the page: dialogs, menus and popovers. */
const SPOTS = `[data-rwpbot-theme="dark"], .${dialogClasses.root}, .${popoverClasses.root}`;

/** Drawn only while the chat is dark. */
export const darkStyles = {
  [SPOTS]: {
    // The paper of the hub's cards, which changes with the hour.
    "--rwpbot-paper": "var(--rwphub-paper, 22, 35, 50)",
    "--rwpbot-ink": set.ink,
    "--rwpbot-brand": rgb(set.accent),
    "--rwpbot-border": set.separator,
    "--rwpbot-header": RAISED,
    "--rwpbot-glass": `color-mix(in srgb, ${RAISED} 97%, transparent)`,
    "--rwpbot-faint": "rgba(var(--rwpbot-ink), 0.72)",
    "--rwpbot-success": set.success,
    "--rwpbot-warning": set.warning,
    "--rwpbot-error": ERROR,
    "--rwpbot-tip": set.accent,
    "--rwpbot-tip-hover": set.accentHover,
    "--rwpbot-cloud": "rgba(var(--rwpbot-brand), 0.16)",
    // The title's moving gradient, its blue and violet light enough to read.
    "--rwpbot-soul-blue": "#7FB2F7",
    "--rwpbot-soul-violet": "#B8A2FB",
    // After GitHub's dark theme.
    "--rwpbot-code-comment": "#A9B2BC",
    "--rwpbot-code-red": "#FF9A93",
    "--rwpbot-code-green": "#7EE787",
    "--rwpbot-code-blue": "#79C0FF",
    "--rwpbot-code-violet": "#D2A8FF",
    colorScheme: "dark",
  },
  // wp-admin gives headings its own dark colour. No stronger than that rule, so a colour set on a heading wins.
  [`:where(${SPOTS}) :is(h1, h2, h3, h4, h5, h6)`]: { color: "inherit" },
  // It also paints fields white with dark text (input[type="email"]); here they stand in frames of their own.
  [`:is(${SPOTS}) :is(input, textarea)`]: { backgroundColor: "transparent", borderColor: "transparent", color: "inherit" },
} as const;
