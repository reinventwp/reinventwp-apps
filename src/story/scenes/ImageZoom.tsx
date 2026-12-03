import { motion, type Variants } from "framer-motion";
import { useId } from "react";
import { BLUE, Cursor, EASE, Lines, Scene, Window, useMode } from "../parts";
import StoryFrame from "../StoryFrame";

const captions = ["A product photo", "Hover it", "A round lens shows every detail"] as const;

/** A shoe on a soft background: small details (laces, stitches) the lens can show. */
function Product({ scale = 1 }: { scale?: number }) {
  return (
    <g transform={`scale(${scale})`}>
      <rect fill="#EEF4FB" height={70} rx={3} width={84} />
      <path d="M12 52 q4 -18 20 -20 l14 -10 q8 -4 12 4 l4 10 q14 2 12 14 q-1 6 -8 6 h-48 q-8 0 -6 -4 Z" fill="#D9653B" />
      <path d="M12 56 h56 q4 0 4 -2" fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeWidth={2.4} />
      <path d="M36 30 l6 6 M41 27 l6 6 M46 24 l6 6" stroke="#FFFFFF" strokeLinecap="round" strokeWidth={1.4} />
      <path d="M20 48 h4 M28 48 h4 M36 48 h4 M44 48 h4 M52 48 h4" stroke="#A9441F" strokeLinecap="round" strokeWidth={0.9} />
    </g>
  );
}

const pointer: Variants = {
  p0: { opacity: 0, x: 40, y: 34 },
  p1: { opacity: 1, x: 0, y: 0, transition: { delay: 0.2, duration: 0.9, ease: EASE } },
  p2: { opacity: 1, x: 0, y: 0, transition: { duration: 0.2 } },
};

const lens: Variants = {
  p0: { opacity: 0, scale: 0.4, transition: { duration: 0.25 } },
  p1: { opacity: 0, scale: 0.4, transition: { duration: 0.25 } },
  p2: { opacity: 1, scale: 1, transition: { delay: 0.15, duration: 0.5, ease: EASE } },
};

/** Image Zoom: hovering a product photo opens a round lens with the detail under the cursor, magnified. */
function ImageZoomScene() {
  const mode = useMode();
  const clip = `rwp-zoom-${useId().replace(/:/g, "")}`;
  // The lens is centred on (LX, LY) and shows the photo around it at ZOOM times.
  const LX = 104;
  const LY = 58;
  const ZOOM = 2.2;
  return (
    <Scene>
      <Window x={30} y={8} w={140} h={112} />
      <g transform="translate(58 22)">
        <Product />
      </g>
      <Lines x={40} y={100} widths={[64, 44]} />
      <defs>
        <clipPath id={clip}>
          <circle cx={LX} cy={LY} r={20} />
        </clipPath>
      </defs>
      <motion.g animate={mode} initial={false} style={{ transformBox: "fill-box", transformOrigin: "center" }} variants={lens}>
        <g clipPath={`url(#${clip})`}>
          <rect fill="#EEF4FB" height={40} width={40} x={LX - 20} y={LY - 20} />
          {/* The photo, scaled around the lens centre. */}
          <g transform={`translate(${LX - (LX - 58) * ZOOM} ${LY - (LY - 22) * ZOOM})`}>
            <Product scale={ZOOM} />
          </g>
        </g>
        <circle cx={LX} cy={LY} fill="none" r={20} stroke="#FFFFFF" strokeWidth={2.4} />
        <circle cx={LX} cy={LY} fill="none" r={21.4} stroke={BLUE} strokeWidth={0.8} />
      </motion.g>
      <motion.g animate={mode} initial={false} variants={pointer}>
        <Cursor x={LX + 2} y={LY + 2} />
      </motion.g>
    </Scene>
  );
}

export default function ImageZoomStory() {
  return (
    <StoryFrame captions={captions}>
      <ImageZoomScene />
    </StoryFrame>
  );
}
