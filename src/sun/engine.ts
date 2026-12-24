/*
 * The light of the person's hour (plugin-design-system, override/immersive.md). `sunlight` is a copy of the frozen engine of
 * our blog theme (reinvent-blog/js/prefs.js, commit fc516dd): the same table, the same path, the same values.
 * Don't change its numbers. What the hub adds is under "On the hub", adapted from Media Cleanup.
 */

type Rgb = readonly number[];

/** Minutes after midnight. Sunrise and sunset are the same for everybody. */
const RISE = 360;
const SET = 1110;
/** Light and Dark are Auto, held at one hour. */
export const LIGHT_AT = 450;
export const DARK_AT = 1290;

/** [hour, sky far from the light, sky middle, sky near the light, light colour, strength, accent] */
const SKY: readonly (readonly [number, string, string, string, string, number, string])[] = [
    [0, "030305", "06080f", "0e1424", "b4c3ff", 0.3, "d5defa"],
    [3, "070b1a", "0c1328", "1a2748", "bfcfff", 0.45, "d9e3ff"],
    [5, "0b0f24", "1c1a3c", "3a2c52", "c8c8ff", 0.3, "e6d6f2"],
    [5.75, "141a3a", "4a3560", "c8643c", "c8c8ff", 0.15, "ffc9a8"],
    [6, "1b2344", "6a4a70", "ee8a48", "ff9a50", 0.75, "ffc9a0"],
    [6.39, "34446e", "8f6884", "ffa866", "ffa860", 0.8, "ffd2b0"],
    [6.4, "cfdcf5", "f6dfe0", "ffc9a0", "ff965a", 0.7, "a84a1c"],
    [7.5, "dbe9fb", "f4eef0", "ffe3c4", "ffbe82", 0.5, "8a4a1e"],
    [9, "f6f9ff", "ffffff", "fffaf0", "fff4dc", 0.3, "111111"],
    [15.5, "f6f9ff", "ffffff", "fffaf0", "fff4dc", 0.3, "111111"],
    [16.75, "fdf6e8", "fff1d6", "ffdc9c", "ffb84d", 0.6, "8a5200"],
    [17.59, "e4d6ec", "f8cdbc", "ffae70", "ff7a34", 0.75, "9c3a12"],
    [17.6, "2a3560", "80587e", "f58a48", "ff8a40", 0.85, "ffd0a8"],
    [18.2, "1a2148", "5a3f6e", "e06c38", "ff7a38", 0.8, "ffc8a0"],
    [18.49, "131a40", "443060", "b8503c", "ff6a34", 0.7, "ffc4a6"],
    [18.5, "11163a", "3a2a58", "a04a44", "c8c8f0", 0.15, "ffc4a6"],
    [19.5, "0a0e22", "141a36", "2a2748", "aab4f0", 0.25, "d6d9f7"],
    [21, "060a18", "0b1226", "152042", "aabeff", 0.32, "d5defa"],
    [24, "030305", "06080f", "0e1424", "b4c3ff", 0.3, "d5defa"],
];

const AFTERGLOW: Rgb = [255, 122, 80];
const WARM_WHITE: Rgb = [255, 240, 204];

const hex = (h: string): Rgb => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i] - v) * t);
const round = (c: Rgb): Rgb => c.map(Math.round);

/** The light at a minute of the day. `vars` are written as --rwphub-<name>. */
export function sunlight(min: number) {
    const hour = min / 60;
    let a = SKY[0];
    let b = SKY[1];
    for (let i = 0; i < SKY.length - 1; i++) {
        if (hour >= SKY[i][0] && hour < SKY[i + 1][0]) {
            a = SKY[i];
            b = SKY[i + 1];
        }
    }
    const t = (hour - a[0]) / (b[0] - a[0]);
    const mix = (k: 1 | 2 | 3 | 4 | 6) => round(blend(hex(a[k]), hex(b[k]), t));

    const day = min >= RISE && min < SET;
    // How far the light is along its path: 0 where it rises (left), 1 where it sets (right).
    const p = day ? (min - RISE) / (SET - RISE) : ((min - SET + 1440) % 1440) / (1440 - SET + RISE);
    const up = Math.sin(Math.PI * p);
    const side = Math.cos(Math.PI * p);
    const strength = a[5] + (b[5] - a[5]) * t;
    const far = mix(1);
    const mid = mix(2);
    const near = mix(3);
    const dark = 0.2126 * mid[0] + 0.7152 * mid[1] + 0.0722 * mid[2] < 150;
    const light = mix(4);
    // For an hour after sunset and before sunrise the sun still glows from below the horizon.
    const sinceSet = (min - SET + 1440) % 1440;
    const toRise = (RISE - min + 1440) % 1440;
    const glow = day ? strength : Math.max(0, 1 - Math.min(sinceSet, toRise) / 60) * 0.6;
    const sunX = day ? 4 + 92 * p : sinceSet < toRise ? 96 : 4;
    const sunY = day ? 10 - 18 * up : 10 + (1 - glow / 0.6) * 4;
    const moon = day ? 0 : strength * Math.min(1, sinceSet / 90, toRise / 60);
    const moonX = 14 + 72 * p;
    const moonY = 20 - 6 * up;
    const bySun = day || glow > moon;
    const angle = day ? (Math.atan2(sunX - 50, 50 - sunY) * 180) / Math.PI : 44 - 88 * p;
    const most = Math.max(mid[0], mid[1], mid[2], 1);
    const sun = day ? light : AFTERGLOW;
    const falling = bySun ? sun : light;
    const lightA = bySun ? glow : moon;
    const paper = dark ? far.map((v) => Math.round(v * 0.6) + 10) : light.map((v) => Math.round(255 - (255 - v) * 0.085 * strength));
    const low = 1 - up;

    return {
        dark,
        day,
        far,
        mid,
        near,
        sun,
        sunHot: round(blend(sun, WARM_WHITE, 0.62)),
        sunX,
        sunY,
        glow,
        light: falling,
        lightA,
        moonLight: light,
        moonX,
        moonY,
        moon,
        paper,
        accent: mix(6),
        angle: `${angle.toFixed(1)}deg`,
        lightX: bySun ? sunX : moonX,
        lightY: bySun ? sunY : moonY,
        shadowX: side * (day ? 18 : 8),
        shadowY: day ? 16 - 4 * up : 12,
        shadowBlur: day ? 46 - 16 * up : 40,
        shadow: dark ? "rgba(0,0,12,0.55)" : `rgba(${Math.round(48 * low)},${Math.round(34 * low)},${Math.round(84 * low)},${(0.14 + 0.12 * low).toFixed(2)})`,
        rimX: side * 1.5,
        rimY: day ? 1 + 0.5 * up : 1,
        shade: dark ? mid.map((v) => Math.round(140 + ((v / most) * 190 - 140) * 0.45)) : [255, 255, 255],
        stars: day ? (dark ? 0.15 : 0) : Math.min(1, 0.15 + sinceSet / 70, 0.15 + toRise / 70),
        clouds: dark ? (day ? 0.9 : 0.35 + 0.55 * Math.max(0, 1 - Math.min(sinceSet, toRise) / 60)) : 0,
        cloud: far.map((v) => Math.round(v * 0.5)),
    };
}

export type Sunlight = ReturnType<typeof sunlight>;

/* ---------- On the hub (immersive.md, Part 1) ---------- */

const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export function contrast(a: Rgb, b: Rgb) {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}

/** A little more than the 4.5 every text needs. By day more again, because a group's shadow falls on the note below it. */
const READABLE = { light: 5.1, dark: 4.7 };

/** The quiet text of both sets: its colour and strength. The hardest one to read. */
const QUIET = { light: { ink: [15, 34, 51], strength: 0.72 }, dark: { ink: [227, 237, 247], strength: 0.76 } } as const;

/** How much of the landing page's own background shows instead of the sky: all of it from 09:00 to 15:30. */
export function wash(min: number) {
    const hour = min / 60;
    if (hour <= 7.5 || hour >= 16.75) return 0;
    if (hour < 9) return (hour - 7.5) / 1.5;
    if (hour > 15.5) return (16.75 - hour) / 1.25;
    return 1;
}

/** The hub's own background, about its middle. */
const LANDING: Rgb = [230, 241, 251];

/** Pairs of [distance from 0 to 1, strength], mixed in a straight line. */
function fall(stops: readonly (readonly [number, number])[], at: number) {
    for (let i = 1; i < stops.length; i++) {
        const [from, a] = stops[i - 1];
        const [to, b] = stops[i];
        if (at <= to) return a + ((b - a) * Math.max(0, at - from)) / (to - from);
    }
    return stops[stops.length - 1][1];
}

/**
 * In the plugin the sun and the moon stand in the strip of sky above the window, half behind it: lower down there is always
 * something in front of them. In % of the page's height.
 */
const TOP = 1.6;

/** A browser window in px: its size, how much the WordPress menu and the admin bar take. */
interface Page {
    w: number;
    h: number;
    left: number;
    top: number;
}
/** Where text lies on the sky, in % of the page beside the menu: from x, to x, from y, to y. */
type Region = readonly [number, number, number, number];

const DESK: Page = { w: 1440, h: 900, left: 160, top: 32 };
const PHONE: Page = { w: 390, h: 844, left: 0, top: 46 };

/** From a place on the page to the light, in px. */
const away = (page: Page, x: number, y: number, bodyX: number, bodyY: number) =>
    Math.hypot(((x - bodyX) / 100) * (page.w - page.left), ((y - Math.min(TOP, bodyY)) / 100) * (page.h - page.top));

/** The colour of the sky at a place on the page, as components/Sky.tsx paints it, without the sun's white-hot middle. */
function skyAt(s: Sunlight, landing: number, x: number, y: number, page: Page): Rgb {
    const unit = Math.max(page.w, page.h) / 100;
    const toSun = away(page, x, y, s.sunX, s.sunY);
    const toMoon = away(page, x, y, s.moonX, s.moonY);
    const sunX = page.left + (s.sunX / 100) * (page.w - page.left);
    const reach = Math.hypot(Math.max(sunX, page.w - sunX), page.h);
    const at = toSun / reach;
    let color = at < 0.3 ? blend(s.near, s.mid, at / 0.3) : blend(s.mid, s.far, Math.min(1, (at - 0.3) / 0.42));
    color = blend(color, LANDING, landing);
    color = blend(color, s.moonLight, fall([[0, s.moon * 0.8], [0.7, 0], [1, 0]], toMoon / (42 * unit)));
    return blend(color, s.sunHot, fall([[0, s.glow * 0.6], [0.36, s.glow * 0.26], [1, 0]], toSun / (22 * unit)));
}

const setOf = (s: Sunlight) => (s.dark ? "dark" : "light");

/** Places all over a part of the page. */
const spread = ([x0, x1, y0, y1]: Region) =>
    Array.from({ length: 81 }, (_, i) => [x0 + ((x1 - x0) * (i % 9)) / 8, y0 + ((y1 - y0) * Math.floor(i / 9)) / 8] as const);

/** How much paper lies over the sky in a part of the page, so its text stays easy to read. At least `least`. */
function veil(s: Sunlight, landing: number, region: Region, page: Page, least: number, strength: number = QUIET[setOf(s)].strength) {
    const { ink } = QUIET[setOf(s)];
    const places = spread(region).map(([x, y]) => skyAt(s, landing, x, y, page));
    const readable = (part: number) =>
        places.every((place) => {
            const behind = blend(place, s.paper, part);
            return contrast(blend(behind, ink, strength), behind) >= READABLE[setOf(s)];
        });
    let part = least;
    while (part < 1 && !readable(part)) part += 0.02;
    return Math.min(1, part);
}

/** The coloured texts of both sets, and the quiet one: what must stay readable on a group in the light. */
const INKS = {
    light: [[26, 117, 54, 1], [0, 73, 132, 1], [15, 34, 51, 0.72]],
    dark: [[111, 207, 122, 1], [125, 189, 245, 1], [227, 237, 247, 0.76]],
} as const;

/** The strongest light on a surface, up to `most`, that keeps every one of these texts readable. */
function lightOn(base: Rgb, light: Rgb, inks: readonly (readonly [number, number, number, number])[], most: number) {
    const readable = (part: number) => {
        const behind = blend(base, light, part);
        return inks.every(([r, g, b, strength]) => contrast(blend(behind, [r, g, b], strength), behind) >= 4.6);
    };
    let part = most;
    while (part > 0 && !readable(part)) part -= 0.01;
    return Math.max(0, part);
}

/**
 * The accent in the light: its colour moves towards the light, and gets as dark or as bright as the text on it needs.
 * Less by day, where white text needs a deep colour, so it stays our blue.
 */
function litAccent(accent: Rgb, onAccent: Rgb, light: Rgb, dark: boolean, strength: number) {
    let color = blend(accent, light, Math.min(1, strength / 0.7) * (dark ? 0.5 : 0.3));
    for (let i = 0; i < 60 && contrast(color, onAccent) < 4.7; i++) color = blend(color, dark ? [255, 255, 255] : [0, 0, 0], 0.02);
    return round(color);
}

interface Accent {
    accent: Rgb;
    onAccent: Rgb;
}

const px = (v: number) => `${v.toFixed(1)}px`;
const list = (c: Rgb) => c.join(",");

/** Every value of the hour, for the page. Colours are "r,g,b", so CSS can give them any strength. */
export function sunVars(min: number, { accent, onAccent }: Accent): Record<string, string> {
    const s = sunlight(min);
    const landing = wash(min);
    const share = (v: number) => (v / 100).toFixed(4);
    const high = (y: number) => share(Math.min(TOP, y));
    const cover = (region: Region, page: Page, least: number, strength?: number) => veil(s, landing, region, page, least, strength).toFixed(2);
    const pool = lightOn(s.paper, s.light, INKS[setOf(s)], 0.5 * s.lightA);
    // The cool side of a group still gets a part of the light.
    const cool = lightOn(blend(s.paper, s.light, pool * 0.42), s.far, INKS[setOf(s)], 0.5 * (1 - landing));
    return {
        far: list(s.far),
        mid: list(s.mid),
        near: list(s.near),
        angle: s.angle,
        sun: list(s.sun),
        "sun-hot": list(s.sunHot),
        // Shares of the page beside the menu and under the admin bar.
        "sun-x": share(s.sunX),
        "sun-y": high(s.sunY),
        "sun-a": s.glow.toFixed(3),
        moon: list(s.moonLight),
        "moon-x": share(s.moonX),
        "moon-y": high(s.moonY),
        "moon-a": s.moon.toFixed(3),
        light: list(s.light),
        "light-x": share(s.lightX),
        "light-y": high(s.lightY),
        "light-a": s.lightA.toFixed(3),
        "sh-x": px(s.shadowX),
        "sh-y": px(s.shadowY),
        "sh-blur": `${s.shadowBlur.toFixed(0)}px`,
        sh: s.shadow,
        "rim-x": `${s.rimX.toFixed(2)}px`,
        "rim-y": `${s.rimY.toFixed(2)}px`,
        paper: list(s.paper),
        shade: list(s.shade),
        stars: s.stars.toFixed(2),
        clouds: s.clouds.toFixed(2),
        cloud: list(s.cloud),
        "sky-a": (1 - landing).toFixed(3),
        // Behind the page while it scrolls past its end, and before the sky is there.
        edge: list(round(skyAt(s, landing, 50, 50, DESK))),
        "accent-lit": list(litAccent(accent, onAccent, s.light, s.dark, s.lightA)),
        // How strongly the light lies on a card.
        "pool-a": pool.toFixed(3),
        "cool-a": cool.toFixed(3),
        // Text on the sky: the page's title and headings, and WordPress' footer.
        "veil-top": cover([1, 99, 3, 24], DESK, 0.3),
        "veil-page": cover([1, 99, 24, 100], DESK, 0.3),
        "veil-foot": cover([1, 99, 95, 100], DESK, 0, 1),
        // More after dark: a star can stand right behind a word on a small screen.
        "veil-phone": cover([0, 100, 5, 100], PHONE, setOf(s) === "dark" ? 0.5 : 0.3),
    };
}

/** By day on a device that is set to dark: the plain dark set, without a sky. */
export const PLAIN_DARK: Record<string, string> = {
    ...sunVars(DARK_AT, { accent: [125, 189, 245], onAccent: [6, 33, 58] }),
    paper: "22,35,50",
    "light-a": "0",
    "sun-a": "0",
    "moon-a": "0",
    "sky-a": "0",
    stars: "0",
    clouds: "0",
    edge: "15,27,41",
    "pool-a": "0",
    "cool-a": "0",
    "accent-lit": "125,189,245",
};
