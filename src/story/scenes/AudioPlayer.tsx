import { motion, type Variants } from "framer-motion";
import { useId } from "react";
import { BLUE, DIVIDER, EASE, Lines, ON_COLOR, PAPER, Scene, Step, Wave, Window, showIn, useMode } from "../parts";
import StoryFrame from "../StoryFrame";

const captions = ["A plain audio block", "A real player: speed and skip", "It follows you as you scroll"] as const;

/** The article: it slides up in the last step, as if the visitor scrolls on. */
const article: Variants = {
  p0: { y: 0, transition: { duration: 0.4 } },
  p1: { y: 0, transition: { duration: 0.4 } },
  p2: { y: -34, transition: { delay: 0.2, duration: 1.2, ease: EASE } },
};

const plain: Variants = {
  p0: { opacity: 1, transition: { duration: 0.3 } },
  p1: { opacity: 0, transition: { duration: 0.25 } },
  p2: { opacity: 0, transition: { duration: 0.25 } },
};

/** The full player in the article (step 2), which becomes the mini player pinned at the bottom (step 3). */
const player: Variants = {
  p0: { opacity: 0, y: 0, scale: 0.94, transition: { duration: 0.25 } },
  p1: { opacity: 1, y: 0, scale: 1, transition: { delay: 0.2, duration: 0.45, ease: EASE } },
  p2: { opacity: 0, y: -34, transition: { delay: 0.2, duration: 0.6 } },
};

/** Audio Player: a bare audio block becomes a full player, then a mini player that stays on screen. */
function AudioPlayerScene() {
  const mode = useMode();
  const page = `rwp-audio-page-${useId().replace(/:/g, "")}`;
  return (
    <Scene>
      <Window x={30} y={8} w={140} h={112} />
      <defs>
        <clipPath id={page}>
          <rect height={99} width={140} x={30} y={20} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${page})`}>
        <motion.g animate={mode} initial={false} variants={article}>
          <rect fill="rgba(var(--rwphub-ink), 0.32)" height={5} rx={2} width={64} x={42} y={26} />
          {/* The bare browser player. */}
          <motion.g animate={mode} initial={false} variants={plain}>
            <rect fill="rgba(var(--rwphub-ink), 0.06)" height={14} rx={7} width={116} x={42} y={38} />
            <path d="M49 42 l5 3 -5 3 Z" fill="rgba(var(--rwphub-ink), 0.55)" />
            <rect fill="rgba(var(--rwphub-ink), 0.25)" height={1.6} rx={0.8} width={74} x={60} y={44.2} />
            <circle cx={64} cy={45} fill="rgba(var(--rwphub-ink), 0.5)" r={1.8} />
          </motion.g>
          {/* The full player. */}
          <motion.g animate={mode} initial={false} variants={player}>
            <rect fill={PAPER} height={20} rx={4} stroke={DIVIDER} width={116} x={42} y={35} />
            <circle cx={52} cy={45} fill={BLUE} r={6} />
            <path d="M50.4 42.2 l4.4 2.8 -4.4 2.8 Z" fill={ON_COLOR} />
            <Wave x={62} y={45} />
            <text fill={BLUE} fontFamily="inherit" fontSize={5.6} fontWeight={700} x={98} y={47}>
              -15
            </text>
            <text fill={BLUE} fontFamily="inherit" fontSize={5.6} fontWeight={700} x={110} y={47}>
              +30
            </text>
            <rect fill={PAPER} height={9} rx={4.5} stroke={BLUE} strokeWidth={0.8} width={17} x={136} y={40.5} />
            <text fill={BLUE} fontFamily="inherit" fontSize={5.4} fontWeight={700} textAnchor="middle" x={144.5} y={46.8}>
              1.5x
            </text>
          </motion.g>
          <Lines x={42} y={62} widths={[112, 100, 108, 84, 110, 96, 104, 70]} />
        </motion.g>
      </g>
      {/* The mini player, pinned to the bottom of the window. */}
      <Step variants={showIn(["p2"], 0.9)}>
        <rect fill={PAPER} height={16} rx={8} stroke={DIVIDER} width={88} x={56} y={98} />
        <circle cx={64} cy={106} fill={BLUE} r={5} />
        <path d="M62.6 103.6 l3.8 2.4 -3.8 2.4 Z" fill={ON_COLOR} />
        <Wave x={73} y={106} />
        <rect fill={BLUE} height={2} rx={1} width={22} x={108} y={105} />
        <rect fill="rgba(0, 73, 132, 0.2)" height={2} rx={1} width={10} x={130} y={105} />
      </Step>
    </Scene>
  );
}

export default function AudioPlayerStory() {
  return (
    <StoryFrame captions={captions}>
      <AudioPlayerScene />
    </StoryFrame>
  );
}
