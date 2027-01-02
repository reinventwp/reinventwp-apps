import { Box } from "@mui/material";
import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import House, { LAST, LEAVE_TIME, NIGHT, PICTURES, SPREAD } from "./intro/House";
import { asset } from "./intro/asset";
import { screenTime } from "./intro/screenTime";
import useContentArea from "./intro/useContentArea";
import useMenuInUse from "./intro/useMenuInUse";
import strings from "./strings";

/** The picture comes softly, in ms. */
const FADE_IN = 700;
/** The welcome is gone before the promise comes, in ms: two lines are never over each other. */
const LINE_OUT = 400;
/** Pictures that take longer than this: people get the dashboard, not the film. */
const PICTURE_WAIT = 2000;
/** Above the assistant's panel (9989) and its pop-ups (up to 100000). */
const LAYER = 100001;
/** Just under WordPress' own menus (9990 and up), while people use those. */
const LAYER_UNDER_MENUS = 9988;
/** Under white text. On a phone the text is nearly as wide as the screen. */
const SHADE = "radial-gradient(66% 100% at 50% 100%, rgba(3, 8, 24, 0.92) 0%, rgba(3, 8, 24, 0.74) 52%, transparent 100%)";
const SHADE_NARROW = "linear-gradient(180deg, transparent 0%, rgba(3, 8, 24, 0.74) 30%, rgba(3, 8, 24, 0.88) 100%)";

function pictureLoaded(file: string) {
  const image = new Image();
  image.src = asset(file);
  return image.decode();
}

interface IntroProps {
  /** "Good evening, Ana": the greeting of the person's hour with their first name. */
  welcome: string;
  /** Called once the film has left the screen. */
  onDone: () => void;
}

/**
 * The way in, the same on every visit (procedure plugin-design-system, override/entry-screen.md). It tells what the 3D
 * intro before it told, in photographs: an old house at night (the boring website), where the person is welcomed by
 * name; the same plot rebuilt as a modern house; then as a home from the future, under reinventwp.com's headline. Then
 * the camera walks through the front door into the dashboard. A click anywhere, Enter, Space or Escape goes in at
 * once; there is no button. With less motion asked for it is one still picture of the last house with both lines.
 * It covers the page's own area only: the WordPress menu stays free. The assistant waits outside.
 */
export default function Intro({ welcome, onDone }: IntroProps) {
  const area = useContentArea();
  const menuInUse = useMenuInUse();
  const still = Boolean(useReducedMotion());
  /** Which house stands there: -1 while the pictures load. */
  const [step, setStep] = useState(-1);
  const [leaving, setLeaving] = useState(false);
  // How long each house stays: the old one for the welcome, each new one for its spreading and a look at it. The
  // headline stands over both new houses, so they last at least its reading time together.
  const newHouse = Math.max(screenTime({ fadeIn: SPREAD, lines: [] }), (LINE_OUT + screenTime({ lines: [strings.intro_promise] })) / LAST);
  const stays = still ? [screenTime({ fadeIn: FADE_IN, lines: [welcome, strings.intro_promise] })] : [screenTime({ fadeIn: FADE_IN, lines: [welcome] }), ...Array.from({ length: LAST }, () => newHouse)];
  const shown = step >= 0;
  const stay = shown ? stays[still ? 0 : step] : 0;

  const leave = useCallback(() => setLeaving(true), []);

  // Starts when its pictures are there and the tab is in view.
  useEffect(() => {
    let current = true;
    let started = false;
    const show = () => {
      if (document.hidden) return;
      started = true;
      setStep((now) => (now < 0 ? (still ? LAST : 0) : now));
    };
    const giveUp = window.setTimeout(() => {
      if (current && !started && !document.hidden) leave();
    }, PICTURE_WAIT);
    const pictures = Promise.all((still ? PICTURES.slice(LAST) : PICTURES).map(pictureLoaded));
    pictures.then(() => {
      if (!current) return;
      window.clearTimeout(giveUp);
      show();
      document.addEventListener("visibilitychange", show);
    }, leave);
    return () => {
      current = false;
      window.clearTimeout(giveUp);
      document.removeEventListener("visibilitychange", show);
    };
  }, [leave, still]);

  // One house after the other; after the last one, in.
  useEffect(() => {
    if (!shown || leaving) return undefined;
    const next = window.setTimeout(() => (step < LAST ? setStep(step + 1) : leave()), stay);
    return () => window.clearTimeout(next);
  }, [shown, leaving, step, stay, leave]);

  useEffect(() => {
    if (!leaving) return undefined;
    const gone = window.setTimeout(onDone, still ? 0 : LEAVE_TIME);
    return () => window.clearTimeout(gone);
  }, [leaving, still, onDone]);

  // The assistant waits outside (bot.js reads this switch); it comes back with the dashboard.
  useEffect(() => {
    const { dataset } = document.body;
    const before = dataset.reinventwpBot;
    dataset.reinventwpBot = "off";
    return () => {
      if (before === undefined) delete dataset.reinventwpBot;
      else dataset.reinventwpBot = before;
    };
  }, []);

  // Escape, from wherever the focus is. Enter and Space too, unless they are for something in WordPress' own menu.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const free = event.target === document.body && (event.key === "Enter" || event.key === " ");
      if (free) event.preventDefault();
      if (free || event.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave]);

  const line = (on: boolean, from: string, wait = 0) => ({
    opacity: on ? 1 : 0,
    transform: on || still ? "none" : `translateY(${from})`,
    transition: on ? `opacity 600ms ease-out ${wait}ms, transform 900ms ease-out ${wait}ms` : `opacity ${LINE_OUT}ms ease-in, transform ${LINE_OUT}ms ease-in`,
  });

  return (
    <Box
      aria-label={strings.intro_label}
      onClick={leave}
      role="region"
      style={{ ...area, zIndex: menuInUse ? LAYER_UNDER_MENUS : LAYER }}
      sx={{
        background: NIGHT,
        bottom: 0,
        color: "#FFFFFF",
        opacity: leaving ? 0 : 1,
        overflow: "hidden",
        pointerEvents: leaving ? "none" : "auto",
        position: "fixed",
        // The last step is through the door; only then the picture lets go, softly, into the dashboard.
        transition: "opacity 420ms ease-in 580ms",
        "&& p": { color: "inherit", m: 0 },
      }}
    >
      {/* For screen readers. Everyone else clicks the picture or presses a key. */}
      <button autoFocus className="screen-reader-text" onClick={leave} type="button">
        {strings.intro_skip}
      </button>
      <Box sx={{ inset: 0, opacity: shown ? 1 : 0, position: "absolute", transition: `opacity ${FADE_IN}ms ease-out` }}>
        <House leaving={leaving} stays={stays} step={step} still={still} />
      </Box>
      <Box sx={{ background: { xs: SHADE_NARROW, sm: SHADE }, height: { xs: "52%", sm: "46%" }, inset: "auto 0 0", minHeight: 320, opacity: leaving ? 0 : 1, position: "absolute", transition: "opacity 300ms ease-out" }} />
      <Box
        sx={{
          display: "grid",
          inset: "auto 0 0",
          justifyItems: "center",
          opacity: leaving ? 0 : 1,
          pb: { xs: 5, sm: 8 },
          position: "absolute",
          px: 2.5,
          textAlign: "center",
          transition: "opacity 250ms ease-out",
          "& > *": { gridArea: "1 / 1" },
        }}
      >
        <Box style={line(step === 0 || (still && shown), shown ? "-12px" : "12px")}>
          <Box component="p" sx={{ fontSize: { xs: "1.5rem", sm: "1.9rem" }, fontWeight: 400, letterSpacing: "-0.01em", lineHeight: 1.25, overflowWrap: "anywhere" }}>
            {welcome}
          </Box>
        </Box>
        {/* Without the film both lines are there together, one under the other. */}
        <Box style={{ ...line(still ? shown : step > 0, "12px", still ? 0 : LINE_OUT), ...(still && { gridArea: "2 / 1", marginTop: 10 }) }}>
          <Box component="p" sx={{ fontSize: { xs: "1.7rem", sm: "2.3rem" }, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2, maxWidth: 820, textWrap: "balance" }}>
            {strings.intro_promise}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
