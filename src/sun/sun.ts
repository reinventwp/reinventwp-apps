import { useSyncExternalStore } from "react";
import { DARK_AT, LIGHT_AT, PLAIN_DARK, sunlight, sunVars } from "./engine";
import { liquidGlassVars } from "./glass";
import { colorSets } from "./tokens";

export type SunMode = "auto" | "light" | "dark";

interface Sun {
    mode: SunMode;
    /** The dark set of colours is in use. */
    dark: boolean;
    /** There is a sky. Not by day on a device that is set to dark. */
    sky: boolean;
    /** Minutes after midnight of the light on the page. */
    minute: number;
}

declare global {
    interface Window {
        /** To look at another hour: rwphubHour(17.5). rwphubHour(null) goes back to the clock. */
        rwphubHour?: (hour: number | null) => void;
    }
}

const MODE_KEY = "reinventwp:hub:color-mode";
const HOUR_KEY = "reinventwp:hub:preview-hour";
const root = document.documentElement;
const system = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function readMode(): SunMode {
    const kept = localStorage.getItem(MODE_KEY);
    return kept === "light" || kept === "dark" ? kept : "auto";
}

/** "&rwp_hour=18" (or 17.5, 17:30, 24) shows that hour for the rest of the visit, "demo" a whole day in a minute, "now" the clock. */
function askedHour(): number | "demo" | null {
    const asked = new URLSearchParams(window.location.search).get("rwp_hour") ?? sessionStorage.getItem(HOUR_KEY);
    if (!asked) return null;
    sessionStorage.setItem(HOUR_KEY, asked);
    if (asked === "demo") return "demo";
    const time = /^(\d{1,2})(?::(\d\d)|(\.\d+))?$/.exec(asked);
    return time ? (Number(time[1]) % 24) * 60 + Number(time[2] ?? 0) + Number(time[3] ?? 0) * 60 : null;
}

const asked = askedHour();
let demo = asked === "demo";
let preview: number | null = demo ? 300 : (asked as number | null);
let sun: Sun = { mode: readMode(), dark: false, sky: true, minute: LIGHT_AT };

function clock() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const channels = (list: string) => list.split(",").map(Number) as [number, number, number];

/** Puts the light of this minute on the page. Only writes what changed: a change there restyles the whole page. */
function apply(mode = sun.mode) {
    const minute = mode === "light" ? LIGHT_AT : mode === "dark" ? DARK_AT : (preview ?? clock());
    const night = sunlight(minute).dark;
    const sky = mode !== "auto" || night || !system.matches || preview !== null;
    const dark = night || !sky;
    const { accent, onAccent, text } = colorSets[dark ? "dark" : "light"];
    const vars = sky ? sunVars(minute, { accent: rgb(accent), onAccent: rgb(onAccent) }) : PLAIN_DARK;
    const glass = liquidGlassVars({
        paper: channels(vars.paper),
        ink: rgb(text) as [number, number, number],
        light: channels(vars.light),
        strength: Number(vars["light-a"]),
        accent: [rgb(accent) as [number, number, number], channels(vars["accent-lit"])],
        dark,
    });
    const page = Object.entries(vars).map(([name, value]) => [`--rwphub-${name}`, value]);
    for (const [name, value] of [...page, ...Object.entries(glass)]) {
        if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    }
    const theme = dark ? "dark" : "light";
    if (root.dataset.rwphubTheme !== theme) root.dataset.rwphubTheme = theme;
    if (sun.mode !== mode || sun.dark !== dark || sun.sky !== sky || Math.floor(sun.minute) !== Math.floor(minute)) {
        sun = { mode, dark, sky, minute };
        listeners.forEach((listener) => listener());
    }
}

// Before the first paint, then once a minute.
apply();
system.addEventListener("change", () => apply());
window.setInterval(
    () => {
        if (demo && preview !== null) preview = (preview + 2) % 1440;
        if (sun.mode === "auto") apply();
    },
    demo ? 90 : 60000,
);
window.rwphubHour = (hour) => {
    demo = false;
    preview = hour === null ? null : (((hour % 24) + 24) % 24) * 60;
    apply();
};

/** Kept in this browser, for the hub only. */
export function setSunMode(mode: SunMode) {
    localStorage.setItem(MODE_KEY, mode);
    apply(mode);
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The light on the page: which set of colours is in use, and the person's choice. The values themselves are CSS variables. */
export function useSun() {
    return useSyncExternalStore(subscribe, () => sun);
}

/** The hour on the page: the person's own clock, or the hour they look at. */
export const hourNow = () => (preview ?? clock()) / 60;
