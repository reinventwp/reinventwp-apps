import { createContext, useContext, useEffect, useId, useRef, useState, type HTMLAttributes, type PointerEvent } from "react";

/**
 * Liquid Glass for a web page, after Apple's Materials guide: the one layer of controls and navigation that floats above
 * the content. For a top bar that content scrolls under, and for single controls such as a search button.
 * Never for content itself (groups, fields, lists), and never glass on glass.
 *
 * FROZEN: this file is the same in every plugin. Copy it unchanged; nothing in it belongs to one plugin. Needs React 19.
 *
 * A plugin makes its own glass once, in a small file of its own:
 *
 *   export const { LiquidGlass, liquidGlassVars } = createLiquidGlass({ prefix: "rwpmc" });
 *
 * writes the colours to :root, once or every time its light changes:
 *
 *   for (const [name, value] of Object.entries(liquidGlassVars({ … }))) document.documentElement.style.setProperty(name, value);
 *
 * and says in its CSS, on body, where the light is on the screen: "--rwpmc-glass-light-left" and "--rwpmc-glass-light-top",
 * as lengths from the left and the top of the browser window. Without them the light stands in the middle of the top.
 *
 * Then:
 *
 *   <LiquidGlass shape="bar">…the toolbar…</LiquidGlass>
 *   <LiquidGlass>…a button…</LiquidGlass>
 *   <LiquidGlass tint>…the one most important action…</LiquidGlass>
 *   <LiquidGlass variant="clear" dim>…a control above a bright photo…</LiquidGlass>
 *
 * Its settings are Apple's: the kind of glass ("regular" or "clear"), the dark layer behind clear glass, the tint, whether
 * it reacts to the pointer, and its shape. A control takes its corners from CSS: "border-radius: 50%" makes a circle,
 * "999px" a capsule.
 *
 * What Apple says the glass does, and how this file does it:
 * - It blurs what is behind it and adjusts its brightness, so text stays readable (the "regular" kind): a blur, then every
 *   colour is pulled into a range on which the text has 4.5:1. Worked out in mix(), for any picture behind it. Every browser.
 * - It reflects the colour and the light around it: the plugin's light lies on the glass, strongest on the side it comes
 *   from, and the edge of the glass catches it. Every browser.
 * - It bends what is behind it at its edge, like a lens: Chrome, Edge and other Chromium browsers on a computer. Safari and
 *   Firefox can't do this; they get everything else.
 * - Content fades out under the edge of a bar (Apple's scroll edge effect): every browser, not on a phone.
 * - It reacts to the pointer and to touch right away: a soft light follows the pointer and gets brighter while pressed.
 * - A tint marks the one most important action. Text on it turns white or near-black, whichever reads better.
 * - The "clear" kind hardly blurs and adds nothing, so a photo or film stays visible. Text on it is NOT kept readable:
 *   only for a few symbols above photos and films, with "dim" (Apple's dark layer of 35%) when they are bright.
 * - Less transparency or more contrast asked for: solid, with a clear edge. Less motion: nothing moves. A phone: less blur,
 *   no bending.
 *
 * To look at it: "&rwp_glass=on" shows the glass although the system asks for less transparency, "solid" shows the solid
 * version, "auto" follows the system again. Kept for the visit.
 */

type Rgb = readonly [number, number, number];

export interface LiquidGlassColors {
    /** The surface the glass is made of, and what is left of it when it's solid. */
    paper: Rgb;
    /** The text on the glass. Use this colour for all of it: a paler one isn't readable on everything. */
    ink: Rgb;
    /** The colour of the light around it, and how strong it is, from 0 to 1. */
    light: Rgb;
    strength: number;
    /** The one most important action on the glass, from the dark to the light side. */
    accent: readonly [Rgb, Rgb];
    /** Light text on dark glass. */
    dark: boolean;
}

export interface LiquidGlassProps extends HTMLAttributes<HTMLDivElement> {
    /** "bar": as wide as its place, content scrolls out under its lower edge. "control": a button or switch with its own edge. */
    shape?: "bar" | "control";
    /**
     * Apple's two kinds. "regular" blurs and keeps text readable: for everything with text, and the normal one.
     * "clear" lets the picture through: only above photos and films.
     */
    variant?: "regular" | "clear";
    /** With "clear", above a bright picture: Apple's dark layer of 35% behind the glass. */
    dim?: boolean;
    /** The one most important action. */
    tint?: boolean;
    /** A light follows the pointer. Normally only on a control: a whole bar that lights up is restless. */
    interactive?: boolean;
}

/** Readable text and visible edges (WCAG AA), with a little to spare for rounding. */
const TEXT = 4.6;
const EDGE = 3.1;

/** Behind the glass every colour channel is pulled together (contrast) and then moved up or down (brightness). */
const SQUEEZE = { light: 0.5, dark: 0.74 };
const BRIGHTNESS = { light: 1.3, dark: 0.54 };
/** The least paper in the glass, and the light that follows the pointer. */
const LEAST_PAPER = { light: 0.3, dark: 0.3 };
/** A control on a bar is a piece of the bar with this much more paper, so it stands out from it. */
const CONTROL_PAPER = 0.45;
const POINTER_LIGHT = { light: 0.55, dark: 0.2 };

/** How much the glass blurs, in px. As frosted as Apple's regular kind: shapes behind it stay, details go. */
const BLUR = { bar: 14, control: 10, phone: 8, clear: 3 };
/** Apple's dark layer behind clear glass. */
const DIM = 0.35;
/** How far under a bar content fades out, in px. */
const FADE = 16;
/** How far from its edge the glass is bent, and how far it moves the picture there, in px. */
const BEZEL = { bar: 22, control: 10 };
const BEND = { bar: 44, control: 16 };

const linear = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const blend = (a: Rgb, b: Rgb, part: number): Rgb => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part];

function contrast(a: Rgb, b: Rgb) {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The strongest colours that can lie behind the glass, as they look through it. Everything else lies in between. */
function behind(dark: boolean): Rgb[] {
    const set = dark ? "dark" : "light";
    const seen = (on: number) => Math.min(255, ((on - 0.5) * SQUEEZE[set] + 0.5) * BRIGHTNESS[set] * 255);
    return [0, 1].flatMap((r) => [0, 1].flatMap((g) => [0, 1].map((b): Rgb => [seen(r), seen(g), seen(b)])));
}

/** The glass over the strongest colours: plain, in the full light, and with the pointer on it. Text and edges have to work on all. */
function groundsOf({ paper, light, dark }: LiquidGlassColors, part: number, shine: Rgb, strength: number): Rgb[] {
    return behind(dark).flatMap((color) => {
        const plain = blend(color, paper, part);
        const lit = blend(plain, shine, strength);
        return [plain, lit, blend(lit, light, POINTER_LIGHT[dark ? "dark" : "light"])];
    });
}

/** Text on a tint: white or near-black, whichever is easier to read on both ends of the tint. */
function onTint(accent: readonly [Rgb, Rgb]): Rgb {
    const worst = (ink: Rgb) => Math.min(contrast(ink, accent[0]), contrast(ink, accent[1]));
    const white: Rgb = [255, 255, 255];
    const black: Rgb = [20, 20, 22];
    return worst(white) >= worst(black) ? white : black;
}

/** Works out how much paper, light and edge the glass needs, so that text and edges are visible on whatever scrolls under it. */
function mix(colors: LiquidGlassColors) {
    const { ink, light, dark, paper } = colors;
    const strength = Math.min(1, colors.strength) * (dark ? 0.9 : 0.7);
    const readable = (part: number, shine: Rgb) => groundsOf(colors, part, shine, strength).every((ground) => contrast(ink, ground) >= TEXT);
    // The light keeps its strength and gets deeper until the text on it is readable. Then more paper, if that isn't enough.
    let shine = light;
    let part = LEAST_PAPER[dark ? "dark" : "light"];
    for (let i = 0; i < 24 && !readable(part, shine); i++) shine = blend(shine, dark ? [0, 0, 0] : paper, 0.04);
    while (part < 1 && !readable(part, shine)) part += 0.02;
    part = Math.min(1, part);
    const grounds = groundsOf(colors, part, shine, strength);
    // The edge of a control is a line on its own inside. It has to stand out from that inside and, on a bar, from the bar around it.
    const edgeOn = (inside: (ground: Rgb) => Rgb, around: boolean) => {
        const seen = (edge: number) =>
            grounds.every((ground) => {
                const line = blend(inside(ground), ink, edge);
                return contrast(line, inside(ground)) >= EDGE && (!around || contrast(line, ground) >= EDGE);
            });
        let edge = 0.3;
        while (edge < 1 && !seen(edge)) edge += 0.02;
        return Math.min(1, edge);
    };
    return { shine, strength, part, edge: edgeOn((ground) => ground, false), edgeOnBar: edgeOn((ground) => blend(ground, paper, CONTROL_PAPER), true) };
}

const list = (color: Rgb) => color.map(Math.round).join(",");

/** The picture that tells the browser how far to move each point: red is left and right, green is up and down, 128 is not at all. */
function lensMap(width: number, height: number, radius: number, shape: "bar" | "control") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return "";
    const image = context.createImageData(width, height);
    const bezel = Math.min(BEZEL[shape], height / 2);
    const r = Math.min(radius, height / 2, width / 2);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            // Distance to the nearest edge, and the direction to it. A bar has one edge: its lower one.
            let [nx, ny, distance] = [0, 1, height - y - 0.5];
            if (shape === "control") {
                const dx = x + 0.5 - width / 2;
                const dy = y + 0.5 - height / 2;
                const qx = Math.abs(dx) - (width / 2 - r);
                const qy = Math.abs(dy) - (height / 2 - r);
                const corner = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
                distance = r - corner - Math.min(Math.max(qx, qy), 0);
                [nx, ny] = corner > 0 ? [Math.max(qx, 0) / corner, Math.max(qy, 0) / corner] : qx > qy ? [1, 0] : [0, 1];
                nx *= Math.sign(dx);
                ny *= Math.sign(dy);
            }
            // Flat in the middle, steep at the edge, as the rounded edge of a thick pane.
            const depth = Math.min(1, Math.max(0, distance / bezel));
            const bend = 1 - (1 - (1 - depth) ** 4) ** 0.25;
            const i = (y * width + x) * 4;
            image.data[i] = 128 - nx * bend * 127;
            image.data[i + 1] = 128 - ny * bend * 127;
            image.data[i + 2] = 128;
            image.data[i + 3] = 255;
        }
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL();
}

/** Only Chromium can use an SVG filter on what is behind an element. Chrome on an iPhone is Safari inside ("CriOS"). */
const CAN_BEND = typeof navigator !== "undefined" && /Chrome\/\d/.test(navigator.userAgent);
/** The small, simple version. */
const PHONE = "(max-width: 767px), (hover: none)";

function styles(g: string) {
    const v = (name: string) => `var(--${g}-${name})`;
    const at = `calc(var(--${g}-light-left, 50vw) - var(--${g}-left, 0px)) calc(var(--${g}-light-top, 0px) - var(--${g}-top, 0px))`;
    const shine = (part: number) => `rgba(${v("shine")}, calc(${v("strength")} * ${part}))`;
    const rim = (part: number) => `rgba(${v("rim")}, calc(${v("rim-strength")} * ${part}))`;
    const light = `radial-gradient(circle 62vmax at ${at}, ${shine(1)}, ${shine(0.62)} 24%, ${shine(0.2)} 58%, transparent)`;
    const ownPaper = `linear-gradient(rgba(${v("paper")}, ${CONTROL_PAPER}) 0 0)`;
    const through = `blur(${v("blur")}) var(--${g}-lens,) saturate(${v("vivid")}) contrast(${v("squeeze")}) brightness(${v("brightness")})`;
    const solid = `backdrop-filter: none; -webkit-backdrop-filter: none; background: ${light}, rgb(${v("paper")});`;
    /** The solid version, under a condition on the page. */
    const solidIn = (page: string) => `
      ${page} .${g}:not(.${g}--tint) > .${g}__pane { ${solid} }
      ${page} .${g}--control > .${g}__pane { border-color: rgba(${v("ink")}, ${v("edge")}); }
      ${page} .${g}--on > .${g}__pane { border-color: rgba(${v("ink")}, ${v("edge-on-bar")}); }
      ${page} .${g}__fade { display: none; }`;
    const asked = `:root:not([data-${g}="on"])`;
    return `
/* Its place in the page. Zero specificity, so a plugin's own styles always win. */
:where(.${g}) { position: relative; isolation: isolate; color: rgb(${v("ink")}); }
:where(.${g}--control) { display: inline-flex; border-radius: 6px; }
.${g} { --${g}-vivid: 2; }
.${g}--bar { --${g}-blur: ${BLUR.bar}px; }
.${g}--control { --${g}-blur: ${BLUR.control}px; }

/* The pane: what is behind it, blurred, bent at the edge and pulled into a readable range. Then paper, then the light. */
.${g}__pane {
  position: absolute; inset: 0; z-index: -1; box-sizing: border-box; border-radius: inherit; pointer-events: none;
  background: ${light}, rgba(${v("paper")}, ${v("part")});
  -webkit-backdrop-filter: ${through};
  backdrop-filter: ${through};
}
.${g}--control > .${g}__pane { border: 1px solid rgba(${v("ink")}, ${v("edge")}); }
/* It floats: a soft shadow on what scrolls under it. */
.${g}--bar > .${g}__pane { box-shadow: 0 10px 18px -14px rgba(0, 0, 0, ${v("shadow")}), 0 1px 0 rgba(${v("ink")}, 0.1); }

/* The edge that catches the light: bright on the side of the light, with a weaker glint on the far side. On a control it
   lies inside the border, never on it: the border is the line that has to stay visible. */
.${g}__pane::after {
  content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px;
  background: radial-gradient(circle 70vmax at ${at}, ${rim(1)}, ${rim(0.5)} 40%, ${rim(0.22)} 100%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
}
.${g}--bar > .${g}__pane::after { padding: 0 0 1.5px; }

/* The clear kind: the picture behind it stays, a little softer. Nothing is added but the edge and, when asked, the dark layer. */
.${g}--clear { --${g}-blur: ${BLUR.clear}px; --${g}-vivid: 1.15; }
.${g}--clear > .${g}__pane {
  border-color: transparent; background: none;
  -webkit-backdrop-filter: blur(${v("blur")}) var(--${g}-lens,) saturate(${v("vivid")});
  backdrop-filter: blur(${v("blur")}) var(--${g}-lens,) saturate(${v("vivid")});
}
.${g}--clear.${g}--dim > .${g}__pane { background: rgba(0, 0, 0, ${DIM}); }

/* Under a bar, content fades out instead of being cut off. */
.${g}__fade {
  position: absolute; left: 0; right: 0; top: 100%; height: ${FADE}px; z-index: -1; pointer-events: none;
  background: linear-gradient(rgba(${v("paper")}, 0.34), rgba(${v("paper")}, 0));
  -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px);
  -webkit-mask-image: linear-gradient(#000, transparent); mask-image: linear-gradient(#000, transparent);
}

/* The light under the pointer. */
.${g}__pane::before {
  content: ""; position: absolute; inset: 0; border-radius: inherit; opacity: 0; transition: opacity 260ms ease-out;
  background: radial-gradient(circle var(--${g}-spot, 150px) at var(--${g}-x, 50%) var(--${g}-y, 50%), rgba(${v("pointer")}), transparent);
}
.${g}--control > .${g}__pane::before { --${g}-spot: 56px; }
@media (hover: hover) { .${g}--live:hover > .${g}__pane::before { opacity: 0.75; } }
.${g}--live:active > .${g}__pane::before { opacity: 1; transition-duration: 60ms; }

/* On other glass: no second blur, only a clearer piece of the same pane. */
.${g}--on > .${g}__pane { -webkit-backdrop-filter: none; backdrop-filter: none; background: ${ownPaper}; border-color: rgba(${v("ink")}, ${v("edge-on-bar")}); }
/* The most important action. */
.${g}--tint { color: rgb(${v("on-tint")}); }
.${g}--tint > .${g}__pane { border-color: transparent; background: linear-gradient(${v("accent-angle")}, rgb(${v("accent")}) 5%, rgb(${v("accent-lit")}) 95%); }

@media ${PHONE} {
  .${g} { --${g}-blur: ${BLUR.phone}px; --${g}-vivid: 1.6; }
  .${g}--clear { --${g}-blur: ${BLUR.clear}px; --${g}-vivid: 1.15; }
  .${g}__fade { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .${g}__pane::before { transition: none; background: rgba(${v("pointer")}); }
}
@media (prefers-reduced-transparency: reduce) { ${solidIn(asked)} }
@media (prefers-contrast: more) { ${solidIn(asked)} .${g} { --${g}-edge: 0.9; --${g}-edge-on-bar: 0.9; } }
@media (forced-colors: active) { .${g} > .${g}__pane { background: Canvas; border-color: ButtonText; } .${g}__fade { display: none; } }
${solidIn(`:root[data-${g}="solid"]`)}
`;
}

/** Makes the glass of one plugin. The prefix keeps its names apart from every other plugin's. */
export function createLiquidGlass({ prefix }: { prefix: string }) {
    const g = `${prefix}-glass`;
    const css = styles(g);
    const OnGlass = createContext(false);

    if (typeof document !== "undefined") {
        const key = `${prefix}:preview-glass`;
        const asked = new URLSearchParams(window.location.search).get("rwp_glass") ?? sessionStorage.getItem(key);
        if (asked) sessionStorage.setItem(key, asked);
        if (asked === "on" || asked === "solid") document.documentElement.setAttribute(`data-${g}`, asked);
    }

    /** The colours as CSS variables, with their full names. */
    function liquidGlassVars(colors: LiquidGlassColors): Record<string, string> {
        const { shine, strength, part, edge, edgeOnBar } = mix(colors);
        const set = colors.dark ? "dark" : "light";
        const values = {
            paper: list(colors.paper),
            ink: list(colors.ink),
            part: part.toFixed(2),
            edge: edge.toFixed(2),
            "edge-on-bar": edgeOnBar.toFixed(2),
            squeeze: SQUEEZE[set],
            brightness: BRIGHTNESS[set],
            shine: list(shine),
            strength: strength.toFixed(3),
            rim: list(colors.dark ? colors.light : blend(colors.light, [255, 255, 255], 0.6)),
            "rim-strength": (colors.dark ? 0.25 + 0.7 * Math.min(1, colors.strength) : 0.95).toFixed(3),
            pointer: `${list(colors.light)}, ${POINTER_LIGHT[set]}`,
            shadow: colors.dark ? "0.6" : "0.14",
            accent: list(colors.accent[0]),
            "accent-lit": list(colors.accent[1]),
            "accent-angle": "90deg",
            "on-tint": list(onTint(colors.accent)),
        };
        return Object.fromEntries(Object.entries(values).map(([name, value]) => [`--${g}-${name}`, String(value)]));
    }

    function LiquidGlass({
        shape = "control",
        variant = "regular",
        dim = false,
        tint = false,
        interactive = shape === "control",
        className = "",
        style,
        children,
        onPointerMove,
        onPointerDown,
        ...rest
    }: LiquidGlassProps) {
        const host = useRef<HTMLDivElement>(null);
        const on = useContext(OnGlass);
        const id = `${g}-${useId().replace(/\W/g, "")}`;
        const [lens, setLens] = useState({ map: "", width: 0, height: 0 });

        // Where it is on the screen, so the light comes from the right side, and the lens in its size.
        useEffect(() => {
            const element = host.current;
            if (!element) return undefined;
            const simple = window.matchMedia(PHONE);
            let [left, top, frame] = [NaN, NaN, 0];
            const place = () => {
                frame = 0;
                const box = element.getBoundingClientRect();
                const [x, y] = [Math.round(box.left), Math.round(box.top)];
                if (x !== left) element.style.setProperty(`--${g}-left`, `${x}px`);
                if (y !== top) element.style.setProperty(`--${g}-top`, `${y}px`);
                [left, top] = [x, y];
                return box;
            };
            const measure = () => {
                const box = place();
                const [width, height] = [Math.round(box.width), Math.round(box.height)];
                if (!CAN_BEND || on || simple.matches || !width || !height) return;
                const radius = parseFloat(getComputedStyle(element).borderBottomLeftRadius) || 0;
                setLens((was) => (was.width === width && was.height === height ? was : { map: lensMap(width, height, radius, shape), width, height }));
            };
            // Glass that scrolls with the page moves through the light. At most once a frame.
            const scrolled = () => {
                frame ||= requestAnimationFrame(place);
            };
            const observer = new ResizeObserver(measure);
            observer.observe(element);
            window.addEventListener("resize", measure);
            window.addEventListener("scroll", scrolled, { passive: true, capture: true });
            return () => {
                observer.disconnect();
                window.removeEventListener("resize", measure);
                window.removeEventListener("scroll", scrolled, { capture: true });
                cancelAnimationFrame(frame);
            };
        }, [on, shape]);

        const follow = (event: PointerEvent<HTMLDivElement>) => {
            if (!interactive) return;
            const box = event.currentTarget.getBoundingClientRect();
            event.currentTarget.style.setProperty(`--${g}-x`, `${event.clientX - box.left}px`);
            event.currentTarget.style.setProperty(`--${g}-y`, `${event.clientY - box.top}px`);
        };

        const kinds = [variant === "clear" && "clear", variant === "clear" && dim && "dim", on && "on", tint && "tint", interactive && "live"];
        const names = [g, `${g}--${shape}`, ...kinds.map((kind) => kind && `${g}--${kind}`), className].filter(Boolean).join(" ");
        const { map, width, height } = lens;
        return (
            <div
                ref={host}
                {...rest}
                className={names}
                style={map ? { ...style, [`--${g}-lens`]: `url(#${id})` } : style}
                onPointerMove={(event) => {
                    follow(event);
                    onPointerMove?.(event);
                }}
                onPointerDown={(event) => {
                    follow(event);
                    onPointerDown?.(event);
                }}
            >
                <style href={g} precedence="default">
                    {css}
                </style>
                {map && (
                    <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
                        <filter id={id} filterUnits="userSpaceOnUse" x="0" y="0" width={width} height={height} colorInterpolationFilters="sRGB">
                            <feImage href={map} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="map" />
                            <feDisplacementMap in="SourceGraphic" in2="map" scale={BEND[shape] * 2} xChannelSelector="R" yChannelSelector="G" />
                        </filter>
                    </svg>
                )}
                <span aria-hidden className={`${g}__pane`} />
                {shape === "bar" && !on && <span aria-hidden className={`${g}__fade`} />}
                <OnGlass.Provider value>{children}</OnGlass.Provider>
            </div>
        );
    }

    return { LiquidGlass, liquidGlassVars };
}
