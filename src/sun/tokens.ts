/*
 * The hub's colours in the light of the person's hour (procedure plugin-design-system, override/immersive.md), adapted from
 * Media Cleanup's template/theme/tokens.ts. Reinvent WP blue is the hub's own colour; the hour decides the light on it.
 * The assistant (bot.js) has its own look; only its chat in the hub's card takes the dark set (../bot/darkTheme.ts).
 */

/** The hour's own colours come from engine.ts as "r,g,b". Paper is white warmed by the sun, or the night sky a little lifted. */
const light = (part: string) => `rgba(var(--rwphub-light), calc(var(--rwphub-light-a) * ${part}))`;
const pool = (part = 1) => `rgba(var(--rwphub-light), calc(var(--rwphub-pool-a) * ${part}))`;
/** The far side of a surface has the colour of the sky opposite the light. */
const cool = `linear-gradient(calc(var(--rwphub-angle) + 180deg), rgba(var(--rwphub-far), var(--rwphub-cool-a)), transparent 60%)`;

/** By day the light set, from 17:36 to 06:24 the dark one. Written to the page as --rwphub-<name>. */
export const colorSets = {
  light: {
    accent: "#004984",
    /** The page's title, straight on the sky: a little lighter than the accent after dark, for the dawn clouds. */
    title: "#004984",
    /** Text on the accent colour. */
    onAccent: "#FFFFFF",
    accentHover: "#003A6B",
    /** Behind the whole page, when the sky is almost white. */
    window:
      "radial-gradient(circle at 12% 18%, rgba(255, 255, 255, 0.95), transparent 42%), radial-gradient(circle at 88% 82%, rgba(186, 220, 253, 0.6), transparent 46%), linear-gradient(155deg, #F4F9FE 0%, #E6F1FB 55%, #DCEAF9 100%)",
    text: "#0F2233",
    textSecondary: "rgba(15, 34, 51, 0.72)",
    separator: "rgba(0, 73, 132, 0.16)",
    controlBorder: "#808086",
    success: "#1A7536",
    warning: "#C77700",
    quiet: "#7E8894",
    amber: "#B26A00",
    /** The ink of the small stories on the cards, as "r, g, b". */
    ink: "7, 21, 34",
    /** The soft shadow around a card, as "r, g, b". */
    around: "7, 21, 34",
    /** Boxes in the stories: a window, a player, a label. */
    storyPaper: "#FFFFFF",
    scheme: "light",
  },
  dark: {
    accent: "#7DBDF5",
    title: "#A3D1F9",
    onAccent: "#06213A",
    accentHover: "#A3D1F9",
    window:
      "radial-gradient(circle at 12% 18%, rgba(147, 197, 253, 0.08), transparent 42%), radial-gradient(circle at 88% 82%, rgba(56, 130, 248, 0.12), transparent 46%), linear-gradient(155deg, #101D2C 0%, #0F1B29 55%, #101A2C 100%)",
    text: "#E3EDF7",
    textSecondary: "rgba(227, 237, 247, 0.76)",
    separator: "rgba(125, 189, 245, 0.2)",
    controlBorder: "#8E9BB3",
    success: "#6FCF7A",
    warning: "#F0B05A",
    quiet: "#8E9BB3",
    amber: "#F0B05A",
    ink: "227, 237, 247",
    around: "0, 0, 0",
    storyPaper: "color-mix(in srgb, rgb(var(--rwphub-paper)) 86%, #E3EDF7)",
    scheme: "dark",
  },
} as const;

type ColorName = keyof (typeof colorSets)["light"];

const kebab = (name: string) => name.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`);
const own = Object.fromEntries(Object.keys(colorSets.light).map((name) => [name, `var(--rwphub-${kebab(name)})`])) as Record<ColorName, string>;
const variables = (set: Record<string, string>) => Object.fromEntries(Object.entries(set).map(([name, value]) => [`--rwphub-${kebab(name)}`, value]));

/** Both sets as CSS variables, on the whole page: tooltips open outside the window. */
export const colorVariables = {
  ":root": variables(colorSets.light),
  ':root[data-rwphub-theme="dark"]': variables(colorSets.dark),
  "@media (prefers-contrast: more)": { ':root, :root[data-rwphub-theme="dark"]': { "--rwphub-separator": "#8E8E93" } },
};

/** For a card with a bright picture of its own behind it: the light set at every hour. */
export const alwaysLight = { ...variables(colorSets.light), "--rwphub-accent-lit": "0,73,132", color: colorSets.light.text, colorScheme: "light" } as const;

export const tokens = {
  color: {
    ...own,
    group: "rgb(var(--rwphub-paper))",
    track: `color-mix(in srgb, ${own.text} 8%, transparent)`,
    segment: `color-mix(in srgb, rgb(var(--rwphub-paper)) 80%, ${own.accent})`,
  },
  sun: {
    /** The accent, brighter on the side of the light. */
    accent: `linear-gradient(var(--rwphub-angle), ${own.accent} 5%, rgb(var(--rwphub-accent-lit)) 95%)`,
    /** One pool of light over the page: every card shows its own part of it. */
    pool: `radial-gradient(circle 82vmax at var(--rwphub-light-at), ${pool()}, ${pool(0.42)} 48%, transparent), ${cool}`,
    poolPhone: `linear-gradient(var(--rwphub-angle), transparent 25%, ${pool(0.6)})`,
    windowShadow: "var(--rwphub-sh-x) var(--rwphub-sh-y) var(--rwphub-sh-blur) var(--rwphub-sh)",
    windowRim: `inset calc(var(--rwphub-rim-x) * 1.3) calc(var(--rwphub-rim-y) * 1.3) 0 ${light("1")}`,
    /** Falls away from the light: long when it's low, short at noon. */
    shadow: "calc(var(--rwphub-sh-x) * 0.5) calc(var(--rwphub-sh-y) * 0.5) calc(var(--rwphub-sh-blur) * 0.6) color-mix(in srgb, var(--rwphub-sh) 75%, transparent)",
    /** The edge that faces the light. */
    rim: `inset var(--rwphub-rim-x) var(--rwphub-rim-y) 0 ${light("0.85")}`,
  },
  /** The window never gets wider: a bigger screen shows more sky. */
  windowWidth: 1440,
} as const;

/** Phones and touch screens: the simpler version of the light. */
export const SIMPLE_LIGHT = "@media (max-width: 767px), (hover: none)";

/**
 * A card has no outline: a soft shadow all around lifts it off the page, like the App Store's cards (operator, 2 Jan 2027).
 * The hour's own shadow lies over it. `RAISED` is the card under the pointer.
 */
const around = (near: number, wide: number, blur: number) =>
  `0 0 2px rgba(var(--rwphub-around), ${near}), 0 ${Math.round(blur / 4)}px ${blur}px rgba(var(--rwphub-around), ${wide})`;
export const cardShadow = `${around(0.1, 0.1, 16)}, ${tokens.sun.shadow}`;
export const RAISED = `${around(0.12, 0.2, 36)}, ${tokens.sun.shadow}`;
/** Who asks the system for more contrast gets the outline back. */
export const contrastEdge = { "@media (forced-colors: active), (prefers-contrast: more)": { border: `1px solid ${tokens.color.separator}` } } as const;

/** A card on the sky: solid paper with its part of the light and a soft shadow. */
export const surface = {
  backgroundColor: tokens.color.group,
  backgroundImage: tokens.sun.pool,
  backgroundAttachment: "fixed",
  border: 0,
  boxShadow: cardShadow,
  ...contrastEdge,
  [SIMPLE_LIGHT]: { backgroundImage: tokens.sun.poolPhone, backgroundAttachment: "scroll" },
} as const;

/** The window: paper over the sky, as much as its text needs. More at the top, where the sun and the moon stand. */
export const windowSurface = {
  background: "linear-gradient(180deg, rgba(var(--rwphub-paper), var(--rwphub-veil-top)) 24vh, rgba(var(--rwphub-paper), var(--rwphub-veil-page)) 44vh)",
  backgroundAttachment: "fixed",
  border: `1px solid ${tokens.color.separator}`,
  borderRadius: "12px",
  boxShadow: tokens.sun.windowShadow,
  color: tokens.color.text,
  colorScheme: tokens.color.scheme,
  position: "relative",
  [SIMPLE_LIGHT]: { background: "rgba(var(--rwphub-paper), var(--rwphub-veil-phone))", backgroundAttachment: "scroll" },
} as const;

type Light = "sun" | "moon" | "light";
const fromLeft = (name: Light) => `calc(var(--rwphub-page-left) + (100vw - var(--rwphub-page-left) - var(--rwphub-page-right)) * var(--rwphub-${name}-x))`;
const fromTop = (name: Light) => `calc(var(--rwphub-page-top) + (100vh - var(--rwphub-page-top)) * var(--rwphub-${name}-y))`;
const at = (name: Light) => `${fromLeft(name)} ${fromTop(name)}`;
const glow = (color: string, body: "sun" | "moon", part: number) => `rgba(${color}, calc(var(--rwphub-${body}-a) * ${part}))`;
const air = (name: string) => `rgba(var(--rwphub-${name}), var(--rwphub-sky-a))`;
const HOT = "var(--rwphub-sun-hot)";
const SUN = "var(--rwphub-sun)";
const MOON = "var(--rwphub-moon)";

/** From the front to the back: the sun without an edge, its glow, the small moon, its wide light, the air, the hub's own background. */
const SKY_LAYERS = [
  `radial-gradient(circle 4.6vmax at var(--rwphub-sun-at), ${glow("255, 254, 246", "sun", 1.4)} 0%, ${glow("255, 254, 246", "sun", 1.3)} 12%, ${glow("255, 246, 214", "sun", 0.95)} 24%, ${glow(HOT, "sun", 0.6)} 40%, ${glow(HOT, "sun", 0.25)} 64%, transparent 100%)`,
  `radial-gradient(circle 22vmax at var(--rwphub-sun-at), ${glow(HOT, "sun", 0.6)} 0%, ${glow(SUN, "sun", 0.26)} 36%, transparent 100%)`,
  `radial-gradient(circle 11px at var(--rwphub-moon-at), ${glow("246, 248, 255", "moon", 3)} 0%, ${glow("246, 248, 255", "moon", 3)} 82%, transparent 100%)`,
  `radial-gradient(circle 42vmax at var(--rwphub-moon-at), ${glow(MOON, "moon", 0.8)} 0%, transparent 70%)`,
  `radial-gradient(farthest-corner at var(--rwphub-sun-at), ${air("near")} 0%, ${air("mid")} 30%, ${air("far")} 72%)`,
  own.window,
];
/** On a phone words scroll past the sun and the moon: only their glow. */
const SKY_SIMPLE = [SKY_LAYERS[1], ...SKY_LAYERS.slice(3)].join(", ");

const pageEdge = (menu: string) => ({
  "--rwphub-page-left": menu,
  "&.rtl": { "--rwphub-page-left": "0px", "--rwphub-page-right": menu },
});

/**
 * The page around the window, on the hub's own admin page only. The sky takes the place of WordPress' grey, from the edge of
 * its menu and under its top bar. The menu and the bar keep their colours.
 */
export const pageStyles = {
  // wp-admin gives headings its own dark colour, also after dark. No stronger than that rule, so a colour set on a heading wins.
  ":where(#reinventwp-apps-root) :is(h1, h2, h3, h4)": { color: "inherit" },
  // wp-admin draws its blue focus ring around every clicked link. Here only the keyboard gets one.
  "#reinventwp-apps-root a:focus:not(:focus-visible)": { boxShadow: "none", outline: "none" },
  // The page takes the keyboard after the entry film; it is not a control, so it shows no ring.
  "#reinventwp-apps-root:focus": { outline: "none" },
  html: { backgroundColor: "rgb(var(--rwphub-edge))" },
  "body.wp-admin": {
    background: "transparent",
    "--rwphub-page-right": "0px",
    "--rwphub-page-top": "32px",
    ...pageEdge("160px"),
    // Places on the screen, so the sky and every surface in its light agree on where the sun is.
    "--rwphub-sun-at": at("sun"),
    "--rwphub-moon-at": at("moon"),
    "--rwphub-light-at": at("light"),
    "--rwphub-glass-light-left": fromLeft("light"),
    "--rwphub-glass-light-top": fromTop("light"),
    "--rwphub-sky": SKY_LAYERS.join(", "),
    [SIMPLE_LIGHT]: { "--rwphub-sky": SKY_SIMPLE },
  },
  "body.wp-admin.folded": pageEdge("36px"),
  "@media (max-width: 960px)": { "body.wp-admin.auto-fold": pageEdge("36px") },
  // The arrow of the current menu item is a piece of the same sky.
  "body.wp-admin ul#adminmenu a.wp-has-current-submenu:after, body.wp-admin ul#adminmenu > li.current > a.current:after": {
    boxSizing: "border-box",
    border: 0,
    width: "8px",
    height: "16px",
    marginTop: "-8px",
    background: "var(--rwphub-sky)",
    backgroundAttachment: "fixed",
    clipPath: "polygon(100% 0, 100% 100%, 0 50%)",
    "body.folded &": { width: "4px", height: "8px", marginTop: "-4px" },
    "body.rtl &": { clipPath: "polygon(0 0, 0 100%, 100% 50%)" },
  },
  "body.wp-admin #wpfooter": {
    color: own.text,
    backgroundImage: "linear-gradient(transparent, rgba(var(--rwphub-paper), var(--rwphub-veil-foot)) 40%)",
    "& a": { color: "inherit" },
  },
  "@media (max-width: 782px)": {
    "body.wp-admin, body.wp-admin.folded, body.wp-admin.auto-fold": { "--rwphub-page-left": "0px", "--rwphub-page-right": "0px", "--rwphub-page-top": "46px" },
  },
} as const;
