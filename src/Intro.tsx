import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import { Box, ButtonBase } from "@mui/material";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HeroWords } from "./hero/HeroCopy";
import HubHero from "./hero/HubHero";
import story from "./hero/story";
import strings from "./strings";

/**
 * When the intro goes on to the dashboard by itself: all three scenes have been on screen, a little before the
 * story would start over with the old house.
 */
const AUTO_ENTER_MS = story.timing.firstHoldMs + 2 * (story.timing.holdMs + story.timing.changeS * 1000) - 800;
/** The push-in that ends the intro. */
const LEAVE_S = 0.7;
/** A swipe up at least this long means "go on". */
const SWIPE_PX = 40;

const DARK = "#080C2A";
const GLASS = "rgba(8, 12, 42, 0.72)";

const chip = {
  backdropFilter: "blur(8px)",
  bgcolor: "rgba(8, 12, 42, 0.5)",
  color: "#FFFFFF",
  fontSize: 13,
  fontWeight: 600,
  px: 1.5,
  py: 0.75,
} as const;

/** "Enter dashboard": the one thing to press, with a line that fills until the intro goes on by itself. */
function EnterButton({ onEnter, autoMs }: { onEnter: () => void; autoMs: number | null }) {
  return (
    <>
      <Box
        animate={{ opacity: 1, y: 0 }}
        component={motion.div}
        initial={{ opacity: 0, y: 14 }}
        transition={{ delay: 1.1, duration: 0.6, ease: "easeOut" }}
        sx={{ bottom: 20, display: "flex", justifyContent: "center", left: 0, pointerEvents: "none", position: "absolute", right: 0 }}
      >
        <ButtonBase
          autoFocus
          onClick={onEnter}
          sx={{
            backdropFilter: "blur(10px)",
            bgcolor: GLASS,
            border: "1px solid rgba(255, 255, 255, 0.3)",
            borderRadius: 999,
            color: "#FFFFFF",
            fontSize: "1.08rem",
            fontWeight: 700,
            gap: 1,
            letterSpacing: "0.01em",
            overflow: "hidden",
            pointerEvents: "auto",
            position: "relative",
            px: 4,
            py: 1.6,
            transition: "transform 200ms ease, background-color 200ms ease",
            // A slow breathing glow, like a game's "press start".
            "@keyframes rwpIntroGlow": {
              "0%, 100%": { boxShadow: "0 10px 36px rgba(8, 12, 42, 0.35), 0 0 0 0 rgba(95, 240, 255, 0.0)" },
              "50%": { boxShadow: "0 10px 36px rgba(8, 12, 42, 0.35), 0 0 0 8px rgba(95, 240, 255, 0.22)" },
            },
            animation: "rwpIntroGlow 2.6s ease-in-out infinite",
            "&:hover, &:focus-visible": { bgcolor: "rgba(8, 12, 42, 0.92)", transform: "translateY(-2px) scale(1.03)" },
            "& svg": { fontSize: 20, transition: "transform 200ms ease" },
            "&:hover svg, &:focus-visible svg": { transform: "translateX(3px)" },
            "@media (prefers-reduced-motion: reduce)": { animation: "none", transition: "none" },
          }}
        >
          {strings.intro_enter}
          <ArrowForwardRoundedIcon />
          {autoMs !== null && (
            <Box
              aria-hidden
              sx={{
                animation: `rwpIntroFill ${autoMs}ms linear forwards`,
                bgcolor: "#5FF0FF",
                bottom: 0,
                height: 3,
                left: 0,
                position: "absolute",
                transformOrigin: "left",
                width: "100%",
                "@keyframes rwpIntroFill": { from: { transform: "scaleX(0)" }, to: { transform: "scaleX(1)" } },
              }}
            />
          )}
        </ButtonBase>
      </Box>
      <Box aria-hidden sx={{ ...chip, bottom: 16, display: { xs: "none", md: "block" }, pointerEvents: "none", position: "absolute", right: 16 }}>
        {strings.intro_key} ↵
      </Box>
    </>
  );
}

/** The opening: the picture comes up from dark while two cinema bars pull away. Not drawn for reduced motion. */
function Opening() {
  const bar = { bgcolor: DARK, height: "11%", left: 0, pointerEvents: "none", position: "absolute", right: 0, zIndex: 2 } as const;
  const away = { duration: 1.3, delay: 0.25, ease: [0.65, 0, 0.35, 1] } as const;
  return (
    <>
      <Box animate={{ opacity: 0 }} aria-hidden component={motion.div} initial={{ opacity: 1 }} sx={{ bgcolor: DARK, inset: 0, pointerEvents: "none", position: "absolute", zIndex: 1 }} transition={{ duration: 1.1, ease: "easeOut" }} />
      <Box animate={{ y: "-101%" }} aria-hidden component={motion.div} initial={{ y: 0 }} sx={{ ...bar, top: 0 }} transition={away} />
      <Box animate={{ y: "101%" }} aria-hidden component={motion.div} initial={{ y: 0 }} sx={{ ...bar, bottom: 0 }} transition={away} />
    </>
  );
}

interface IntroProps {
  /** The welcome over the scene. */
  words: HeroWords;
  /** False when notices sit above the page: the scene then starts under them. */
  flush: boolean;
  /** Called once the intro has left the screen. */
  onDone: () => void;
}

/**
 * The page's intro, like a game's before its menu: the 3D story of the house with a welcome over it, filling the
 * screen. It goes on to the dashboard when the story has played, or at once on the button, Enter, Space, Esc, a
 * scroll down or a swipe up. While it plays, the floating assistant stays out of the picture.
 */
export default function Intro({ words, flush, onDone }: IntroProps) {
  const reduce = useReducedMotion();
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const enter = useCallback(() => setLeaving(true), []);

  // Goes on by itself once the story has played. With reduced motion nothing moves, so it waits for the admin.
  useEffect(() => {
    if (reduce) return undefined;
    const timer = window.setTimeout(enter, AUTO_ENTER_MS);
    return () => window.clearTimeout(timer);
  }, [reduce, enter]);

  // Reduced motion: no push-in to wait for.
  useEffect(() => {
    if (leaving && reduce) onDone();
  }, [leaving, reduce, onDone]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (!["Enter", " ", "Escape"].includes(event.key)) return;
      // Keys typed into something else on the page (wp-admin's own fields) stay theirs.
      const target = event.target as HTMLElement | null;
      if (target && target !== document.body && !root.current?.contains(target)) return;
      event.preventDefault();
      enter();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enter]);

  // The floating assistant waits outside (bot.js reads this switch); it comes back with the dashboard.
  useEffect(() => {
    const before = document.body.dataset.reinventwpBot;
    document.body.dataset.reinventwpBot = "off";
    return () => {
      if (before === undefined) delete document.body.dataset.reinventwpBot;
      else document.body.dataset.reinventwpBot = before;
    };
  }, []);

  const touchY = useRef<number | null>(null);

  return (
    <Box
      ref={root}
      onTouchEnd={(event) => {
        const start = touchY.current;
        touchY.current = null;
        if (start !== null && start - (event.changedTouches[0]?.clientY ?? start) > SWIPE_PX) enter();
      }}
      onTouchStart={(event) => {
        touchY.current = event.touches[0]?.clientY ?? null;
      }}
      onWheel={(event) => {
        if (event.deltaY > 8) enter();
      }}
      sx={{
        // Out to wp-admin's bar, its menu and the window's right edge, like the hero it replaces.
        "--rwp-gap-left": "20px",
        "@media (max-width: 782px)": { "--rwp-gap-left": "10px" },
        // Dark behind the opening; while leaving it turns into wp-admin's page grey, so the scene dissolves into the
        // page the dashboard rises on instead of flashing dark.
        bgcolor: leaving ? "#f0f0f1" : DARK,
        transition: `background-color ${LEAVE_S}s ease`,
        mb: "-20px",
        ml: "calc(-1 * var(--rwp-gap-left))",
        mr: { xs: "-10px", sm: "-20px" },
        mt: flush ? "-20px" : 0,
        overflow: "hidden",
      }}
    >
      <Box
        animate={leaving ? { filter: "blur(10px)", opacity: 0, scale: 1.08 } : { filter: "blur(0px)", opacity: 1, scale: 1 }}
        component={motion.div}
        initial={false}
        onAnimationComplete={() => {
          if (leaving) onDone();
        }}
        sx={{ position: "relative", transformOrigin: "50% 62%" }}
        transition={{ duration: reduce ? 0 : LEAVE_S, ease: [0.4, 0, 0.2, 1] }}
      >
        <HubHero action={<EnterButton autoMs={reduce ? null : AUTO_ENTER_MS} onEnter={enter} />} flush={flush} words={words} />
        {!reduce && <Opening />}
      </Box>
    </Box>
  );
}
