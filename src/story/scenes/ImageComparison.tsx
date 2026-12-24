import { motion, type Variants } from "framer-motion";
import { useId } from "react";
import { EASE, Photo, Scene, Tag, useMode } from "../parts";
import StoryFrame from "../StoryFrame";

const captions = ["Before and after, side by side", "Drag the handle", "See exactly what changed"] as const;

/** The picture's box: the slider runs across it. */
const X = 30;
const Y = 14;
const W = 140;
const H = 96;

/** Where the divider stands in each step, from the picture's left edge. */
const AT = { p0: W / 2, p1: W * 0.22, p2: W * 0.8 } as const;

const divider: Variants = {
  p0: { x: AT.p0, transition: { duration: 0.6, ease: EASE } },
  p1: { x: AT.p1, transition: { delay: 0.3, duration: 1.1, ease: EASE } },
  p2: { x: AT.p2, transition: { delay: 0.2, duration: 1.4, ease: EASE } },
};

const reveal: Variants = {
  p0: { width: AT.p0, transition: { duration: 0.6, ease: EASE } },
  p1: { width: AT.p1, transition: { delay: 0.3, duration: 1.1, ease: EASE } },
  p2: { width: AT.p2, transition: { delay: 0.2, duration: 1.4, ease: EASE } },
};

/** Image Comparison: one photo, its before (grey, dull) on the left and after on the right, split by a handle. */
function ImageComparisonScene() {
  const mode = useMode();
  const id = useId().replace(/:/g, "");
  const clip = `rwp-cmp-clip-${id}`;
  const grey = `rwp-cmp-grey-${id}`;
  return (
    <Scene>
      <defs>
        <filter id={grey}>
          <feColorMatrix type="saturate" values="0.05" />
          <feComponentTransfer>
            <feFuncR slope={0.82} type="linear" />
            <feFuncG slope={0.82} type="linear" />
            <feFuncB slope={0.82} type="linear" />
          </feComponentTransfer>
        </filter>
        <clipPath id={clip}>
          <motion.rect animate={mode} height={H} initial={false} variants={reveal} x={X} y={Y} />
        </clipPath>
      </defs>
      {/* After: the whole picture. Before: the same picture, faded, shown left of the handle. */}
      <Photo x={X} y={Y} w={W} h={H} />
      <g clipPath={`url(#${clip})`}>
        <Photo filter={`url(#${grey})`} h={H} w={W} x={X} y={Y} />
      </g>
      <Tag x={X + 5} y={Y + 5} label="Before" color="rgba(var(--rwphub-ink), 0.75)" w={30} />
      <Tag x={X + W - 31} y={Y + 5} label="After" w={26} />
      <motion.g animate={mode} initial={false} variants={divider}>
        <rect fill="#FFFFFF" height={H} width={2} x={X - 1} y={Y} />
        <circle cx={X} cy={Y + H / 2} fill="#FFFFFF" r={7} stroke="rgba(var(--rwphub-ink), 0.2)" strokeWidth={0.8} />
        <path d={`M${X - 2.5} ${Y + H / 2 - 2.5} l-2.5 2.5 2.5 2.5 M${X + 2.5} ${Y + H / 2 - 2.5} l2.5 2.5 -2.5 2.5`} fill="none" stroke="#004984" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.1} />
      </motion.g>
    </Scene>
  );
}

export default function ImageComparisonStory() {
  return (
    <StoryFrame captions={captions}>
      <ImageComparisonScene />
    </StoryFrame>
  );
}
