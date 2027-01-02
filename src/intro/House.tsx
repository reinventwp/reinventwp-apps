import { Box, keyframes } from "@mui/material";
import { asset } from "./asset";

/** The same plot three times, from the same spot on the garden path: the old house, the modern one, the home of the future. */
export const PICTURES = ["images/intro/house-old.webp", "images/intro/house-modern.webp", "images/intro/house-future.webp"] as const;
/** The last picture: the one people see who asked for less motion. */
export const LAST = PICTURES.length - 1;

/** A new house spreads from the front door, in ms. */
export const SPREAD = 1800;
/** The last step, through the front door, in ms. */
export const LEAVE_TIME = 1000;

/** The front door in all three pictures: every new house starts there, and the camera walks to it. */
const DOOR = "50% 57%";
export const NIGHT = "#050A1C";
/** The light behind the door, in the colour of a lamp. */
const GLOW = "radial-gradient(circle, rgba(255, 236, 200, 0.96) 0%, rgba(255, 196, 120, 0.5) 30%, transparent 68%)";
/** A soft-edged circle around the door that grows until it covers everything. */
const FROM_DOOR = "radial-gradient(circle at 50% 57%, #000 0%, #000 28%, transparent 42%)";
const SPREAD_OUT = "520vmax 520vmax";
const NOT_YET = "0vmax 0vmax";
/** How near the camera is at each house: one slow walk up the path. */
const NEAR = [1.07, 1.15, 1.24];

const drift = keyframes`
  from { transform: translate3d(0, 0, 0); opacity: 0; }
  20%, 75% { opacity: 1; }
  to { transform: translate3d(var(--x), -90px, 0); opacity: 0; }
`;

/** Motes in the lamplight: left and top in %, size in px, seconds, delay. */
const MOTES = [
  [44, 62, 3, 7, 0],
  [55, 70, 2, 9, 1.2],
  [38, 74, 4, 8, 0.6],
  [62, 66, 3, 10, 2],
  [50, 80, 2, 7, 1.6],
  [33, 68, 3, 9, 2.4],
  [68, 76, 4, 8, 0.3],
  [47, 58, 2, 11, 1],
  [58, 84, 3, 8, 2.8],
  [41, 86, 3, 11, 2.2],
] as const;

const cover = { height: "100%", inset: 0, objectFit: "cover", objectPosition: DOOR, position: "absolute", width: "100%" } as const;

interface HouseProps {
  /** Which house stands there: -1 while the pictures load, then 0 (old), 1 (modern), 2 (future). */
  step: number;
  /** The camera goes through the front door. */
  leaving: boolean;
  /** One still picture: the last house. */
  still: boolean;
  /** How long each house stays, in ms: the camera's walk takes as long. */
  stays: readonly number[];
}

/**
 * The film's picture: three photographs of one plot, one over the other. Each new house spreads from the front door
 * over the one before it, while the camera slowly walks up the path. Decoration only.
 */
export default function House({ step, leaving, still, stays }: HouseProps) {
  const camera = leaving
    ? { transform: "scale(3.6)", transition: `transform ${LEAVE_TIME}ms cubic-bezier(0.6, 0, 0.8, 0.4)` }
    : step < 0
      ? { transform: "scale(1)" }
      : { transform: `scale(${NEAR[step]})`, transition: `transform ${stays[step] + 300}ms cubic-bezier(0.3, 0, 0.5, 1)` };
  return (
    <Box aria-hidden sx={{ background: NIGHT, inset: 0, overflow: "hidden", position: "absolute" }}>
      <Box style={still ? undefined : camera} sx={{ inset: 0, position: "absolute", transformOrigin: DOOR, willChange: "transform" }}>
        {PICTURES.map((picture, index) => {
          if (still) return index === LAST && <Box alt="" component="img" key={picture} src={asset(picture)} sx={cover} />;
          if (index === 0) return <Box alt="" component="img" key={picture} src={asset(picture)} sx={cover} />;
          const size = step >= index ? SPREAD_OUT : NOT_YET;
          return (
            <Box
              alt=""
              component="img"
              key={picture}
              src={asset(picture)}
              style={{ maskSize: size, WebkitMaskSize: size }}
              sx={{
                ...cover,
                maskImage: FROM_DOOR,
                maskPosition: DOOR,
                maskRepeat: "no-repeat",
                transition: `mask-size ${SPREAD}ms cubic-bezier(0.5, 0, 0.75, 0.6), -webkit-mask-size ${SPREAD}ms cubic-bezier(0.5, 0, 0.75, 0.6)`,
                WebkitMaskImage: FROM_DOOR,
                WebkitMaskPosition: DOOR,
                WebkitMaskRepeat: "no-repeat",
              }}
            />
          );
        })}
        {!still && (
          <Box
            style={{
              opacity: leaving ? 1 : step > 0 ? 0.42 : 0.1,
              transform: leaving ? "scale(1.7)" : step > 0 ? "scale(1)" : "scale(0.22)",
              transition: `opacity ${leaving ? 700 : 1800}ms ease-out, transform ${leaving ? LEAVE_TIME : 2400}ms ease-out`,
            }}
            sx={{ background: GLOW, height: "70vmax", left: "50%", m: "-35vmax 0 0 -35vmax", position: "absolute", top: "57%", width: "70vmax" }}
          />
        )}
      </Box>
      {!still &&
        MOTES.map(([left, top, size, seconds, delay], index) => (
          <Box
            key={index}
            style={{ "--x": `${(index % 2 ? 1 : -1) * (12 + index * 3)}px`, opacity: step > 0 && !leaving ? 1 : 0 } as React.CSSProperties}
            sx={{ height: size, left: `${left}%`, position: "absolute", top: `${top}%`, transition: "opacity 1200ms ease-out", width: size }}
          >
            <Box sx={{ animation: `${drift} ${seconds}s linear ${delay}s infinite backwards`, bgcolor: "rgba(255, 236, 200, 0.85)", borderRadius: "50%", filter: "blur(0.6px)", height: "100%", width: "100%" }} />
          </Box>
        ))}
    </Box>
  );
}
