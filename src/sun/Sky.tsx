import { Box, keyframes } from "@mui/material";
import { createPortal } from "react-dom";
import { useSun } from "./sun";
import { SIMPLE_LIGHT } from "./tokens";

const STILL = "@media (prefers-reduced-motion: reduce)";

const twinkle = keyframes`
  from { opacity: var(--rwphub-stars); }
  to { opacity: calc(var(--rwphub-stars) * 0.6); }
`;
const drift = keyframes`
  from { transform: translateX(-5%); }
  to { transform: translateX(5%); }
`;

/** Dot size in px, place in its tile, colour, tile size: six tiles, so the pattern doesn't visibly repeat. */
const STARS = [
    [1.3, "28px 44px", "#fff", 360],
    [1, "152px 96px", "rgba(255, 255, 255, 0.85)", 290],
    [1.6, "238px 190px", "rgba(214, 226, 255, 0.95)", 430],
    [1, "84px 250px", "rgba(255, 255, 255, 0.7)", 250],
    [1.2, "318px 34px", "rgba(255, 236, 214, 0.9)", 510],
    [1, "196px 318px", "rgba(255, 255, 255, 0.6)", 330],
] as const;

/** Long flat clouds, drawn by the browser from noise. No picture is loaded. */
const CLOUD_SHAPE = `url("data:image/svg+xml,${encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900' preserveAspectRatio='none'><defs><filter id='c' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.0052 0.0125' numOctaves='5' seed='4'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 4.2 0 0 0 -2.42'/><feGaussianBlur stdDeviation='2.2'/></filter><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#fff' stop-opacity='.6'/><stop offset='.3' stop-color='#fff'/><stop offset='.62' stop-color='#fff' stop-opacity='.5'/><stop offset='.88' stop-color='#fff' stop-opacity='0'/></linearGradient><mask id='m'><rect width='100%' height='100%' fill='url(#g)'/></mask></defs><g mask='url(#m)'><rect width='100%' height='100%' filter='url(#c)'/></g></svg>",
)}")`;

const fill = { position: "absolute", inset: 0 } as const;

/**
 * The sky of the person's hour behind the whole page, from the WordPress menu to the edges of the browser: the sun or the
 * moon, and stars and clouds after dark. The page scrolls in front of it. Decoration only. Its colours: pageStyles in
 * tokens.ts.
 */
export default function Sky() {
    const { sky, dark } = useSun();
    const night = sky && dark;
    return createPortal(
        <Box aria-hidden sx={{ position: "fixed", inset: 0, zIndex: -1, overflow: "clip", pointerEvents: "none", background: "var(--rwphub-sky)" }}>
            {night && (
                <Box
                    sx={{
                        ...fill,
                        backgroundImage: STARS.map(([size, place, color]) => `radial-gradient(circle ${size}px at ${place}, ${color} 60%, transparent 100%)`).join(", "),
                        backgroundSize: STARS.map(([, , , tile]) => `${tile}px ${tile}px`).join(", "),
                        maskImage: "linear-gradient(to bottom, #000 20%, rgba(0, 0, 0, 0.25))",
                        opacity: "var(--rwphub-stars)",
                        animation: `${twinkle} 7s ease-in-out infinite alternate`, [STILL]: { animation: "none" }, [SIMPLE_LIGHT]: { animation: "none" },
                    }}
                />
            )}
            {night && (
                <Box
                    sx={{
                        ...fill,
                        inset: "0 -10%",
                        background: "radial-gradient(circle 70vmax at var(--rwphub-sun-at), rgb(var(--rwphub-near)) 0%, rgb(var(--rwphub-mid)) 22%, rgb(var(--rwphub-cloud)) 52%)",
                        maskImage: CLOUD_SHAPE,
                        maskSize: "100% 100%",
                        opacity: "var(--rwphub-clouds)",
                        animation: `${drift} 180s linear infinite alternate`,
                        [STILL]: { animation: "none" },
                        [SIMPLE_LIGHT]: { display: "none" },
                    }}
                />
            )}
        </Box>,
        document.body,
    );
}
