import { motion, type Variants } from "framer-motion";
import { BLUE, Cursor, EASE, Lines, ON_COLOR, PAPER, Photo, Scene, Step, Window, showIn, useMode } from "../parts";
import StoryFrame from "../StoryFrame";

const captions = ["A plain photo", "Points are added", "Hover one: its tip opens"] as const;

/** Where the points sit on the photo. */
const SPOTS = [
  { x: 74, y: 52 },
  { x: 118, y: 44 },
  { x: 100, y: 84 },
] as const;

const spot: Variants = {
  p0: { opacity: 0, scale: 0, transition: { duration: 0.25 } },
  p1: (i: number) => ({ opacity: 1, scale: 1, transition: { delay: 0.25 + i * 0.35, duration: 0.4, ease: EASE } }),
  p2: { opacity: 1, scale: 1, transition: { duration: 0.2 } },
};

const pointer: Variants = {
  p0: { opacity: 0, x: 30, y: 26 },
  p1: { opacity: 0, x: 30, y: 26 },
  p2: { opacity: 1, x: 0, y: 0, transition: { duration: 0.9, ease: EASE } },
};

/** Image Hotspot: points appear on a photo, and hovering one opens its tooltip. */
function ImageHotspotScene() {
  const mode = useMode();
  return (
    <Scene>
      <Window x={30} y={8} w={140} h={112} />
      <Lines x={40} y={22} widths={[70]} />
      <Photo x={40} y={32} w={120} h={70} />
      <Lines x={40} y={108} widths={[90]} />
      {SPOTS.map(({ x, y }, i) => (
        <motion.g animate={mode} custom={i} initial={false} key={i} style={{ transformBox: "fill-box", transformOrigin: "center" }} variants={spot}>
          <circle cx={x} cy={y} fill="rgba(255, 255, 255, 0.55)" r={6} />
          <circle cx={x} cy={y} fill={BLUE} r={3.8} stroke="#FFFFFF" strokeWidth={1.2} />
          <path d={`M${x - 1.6} ${y} h3.2 M${x} ${y - 1.6} v3.2`} stroke={ON_COLOR} strokeLinecap="round" strokeWidth={0.9} />
        </motion.g>
      ))}
      {/* The tip of the second point. */}
      <Step variants={showIn(["p2"], 0.9)}>
        <g transform="translate(96 12)">
          <rect fill={PAPER} height={24} rx={3} stroke="rgba(var(--rwphub-ink), 0.18)" width={56} />
          <path d="M18 24 l4 5 l4 -5" fill={PAPER} stroke="rgba(var(--rwphub-ink), 0.18)" />
          <rect fill={PAPER} height={2} width={9} x={17.5} y={23} />
          <rect fill="rgba(var(--rwphub-ink), 0.55)" height={3.5} rx={1.75} width={30} x={6} y={6} />
          <rect fill="rgba(var(--rwphub-ink), 0.16)" height={3} rx={1.5} width={44} x={6} y={14} />
        </g>
      </Step>
      <motion.g animate={mode} initial={false} variants={pointer}>
        <Cursor x={119} y={45} />
      </motion.g>
    </Scene>
  );
}

export default function ImageHotspotStory() {
  return (
    <StoryFrame captions={captions}>
      <ImageHotspotScene />
    </StoryFrame>
  );
}
