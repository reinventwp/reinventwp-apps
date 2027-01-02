import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import { Box, ButtonBase, CircularProgress } from "@mui/material";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { STORY_HEIGHT, StoryEnd, usePageVisible } from "../story/StoryFrame";
import strings from "../strings";
import { tokens } from "../sun/tokens";
import Lightbox from "./Lightbox";
import { AUTOMATIC, loadShots, type Shot } from "./shots";

/** The card's padding beside the story (AppCard.tsx: 24 px, less the story's 8 px): the room an arrow has without lying on the picture. */
const EDGE = 16;

/**
 * Back and Next: a white arrow on see-through black, as a tab on the card's own edge, beside the picture and not on
 * it (operator, 2 Jan 2027). A finger needs more than 16 px, so on a touch screen the tab is wider and lies a little
 * on the picture. wp-admin squares and recolours a focused button or link, so every state is named.
 */
const ARROW = {
  height: 56,
  minWidth: 0,
  p: 0,
  position: "absolute",
  // The middle of the scene: the caption's line under it (22 px) doesn't count.
  top: "calc((100% - 22px) / 2)",
  transform: "translateY(-50%)",
  transition: "opacity 160ms ease, background-color 160ms ease",
  width: EDGE,
  zIndex: 1,
  "&, &:hover, &:focus": { backgroundColor: "rgba(0, 0, 0, 0.45)", color: "#FFFFFF" },
  "&:hover": { backgroundColor: "rgba(0, 0, 0, 0.7)" },
  "@media (hover: none)": { width: 24 },
} as const;
const ARROW_LEFT = { left: -EDGE, "&, &:hover, &:focus": { ...ARROW["&, &:hover, &:focus"], borderRadius: "0 10px 10px 0" } } as const;
const ARROW_RIGHT = { right: -EDGE, "&, &:hover, &:focus": { ...ARROW["&, &:hover, &:focus"], borderRadius: "10px 0 0 10px" } } as const;

/** How long one screenshot stays before the carousel turns by itself. */
const STAY_MS = 2000;

/** How far a finger or the mouse must slide sideways to turn the carousel. */
const SLIDE_PX = 36;
/** The same for two fingers on a trackpad, and how long it must be still before the next slide counts. */
const ROLL_PX = 60;
const ROLL_STILL_MS = 140;

/** A screenshot comes in from the side the carousel turns to, and the old one leaves to the other. */
const SHOT = {
  enter: (way: number) => ({ opacity: 0, x: way * 28 }),
  here: { opacity: 1, x: 0 },
  leave: (way: number) => ({ opacity: 0, x: way * -28 }),
} as const;

const FADE_IN = {
  animation: "rwphubShotIn 320ms ease-out",
  "@keyframes rwphubShotIn": { from: { opacity: 0 } },
  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
} as const;

/** Asks the browser for a picture before it is shown, so the next one is there at once. */
const warm = (shot: Shot | undefined) => {
  if (!shot) return;
  const picture = new Image();
  // Like the picture itself: without saying which page asked.
  picture.referrerPolicy = "no-referrer";
  picture.src = shot.src;
};

interface CarouselProps {
  slug: string;
  name: string;
  /** The app's story: the carousel's first item. */
  children: ReactNode;
}

/**
 * The top of a card, as a carousel (operator, 2 Jan 2027): the app's story first, then its screenshots from
 * WordPress.org (shots.ts).
 *
 * It turns by itself only while the pointer is on the card (operator, 2 Jan 2027): when the story has played to its
 * end the first screenshot comes, each screenshot stays two seconds, and after the last one the story plays again.
 * With the pointer away it stays where it is. It also waits while the keyboard is on it, while a screenshot is open
 * large and while the tab is hidden, and for a person who asked for less motion it never turns by itself.
 * Back and Next show under the pointer or the keyboard (the card hides them
 * otherwise, AppCard.tsx); an app without screenshots has no arrows. A slide sideways turns it too: a finger, the
 * mouse held down, or two fingers on a trackpad. A press on a screenshot opens it large.
 * A screenshot has the story's own two parts (`data-story-scene`, `data-story-caption`), so it grows with the card
 * like the story.
 */
export default function Carousel({ slug, name, children }: CarouselProps) {
  const root = useRef<HTMLDivElement>(null);
  /** Null until WordPress.org answered. */
  const [shots, setShots] = useState<Shot[] | null>(null);
  /** The arrow that waits for WordPress.org's answer. */
  const [asking, setAsking] = useState(0);
  /** 0 is the story, 1 the first screenshot. */
  const [at, setAt] = useState(0);
  const [large, setLarge] = useState(false);
  /** The pointer is on the card: only then the carousel turns by itself. */
  const [over, setOver] = useState(false);
  /** The keyboard is on the carousel: then the person turns it, with Back and Next. */
  const [keyed, setKeyed] = useState(false);
  /** The screenshot that has arrived: its two seconds start then. */
  const [arrived, setArrived] = useState("");
  /** 1 while it turns forward, -1 back: the side a screenshot comes in from. */
  const [way, setWay] = useState(1);

  const inView = useInView(root, { amount: 0.3 });
  const visible = usePageVisible();
  const reduced = useReducedMotion() ?? false;
  const turning = over && inView && visible && !reduced && !keyed && !large;

  // The card is the carousel's own <article> (AppCard.tsx).
  useEffect(() => {
    const card = root.current?.closest("article");
    if (!card) return undefined;
    const enter = () => setOver(true);
    const leave = () => setOver(false);
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    return () => {
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
    };
  }, []);

  const none = shots !== null && shots.length === 0;
  const shot = shots && at > 0 ? shots[at - 1] : undefined;
  const count = shots ? strings.shots_count.replace("%1$d", String(at)).replace("%2$d", String(shots.length)) : "";

  // A card under the pointer asks for its screenshots by itself, and has the first one ready before the story ends.
  useEffect(() => {
    if (!AUTOMATIC || !over || shots) return undefined;
    let here = true;
    void loadShots(slug).then((list) => {
      if (!here) return;
      setShots(list);
      warm(list[0]);
    });
    return () => {
      here = false;
    };
  }, [over, shots, slug]);

  // The story tells when it has played to its end: then the first screenshot comes, unless the carousel waits.
  const canTurn = useRef(false);
  canTurn.current = turning && !!shots?.length;
  const storyEnded = useCallback(() => {
    if (canTurn.current) setAt(1);
  }, []);

  // A screenshot stays two seconds, then the next one comes; after the last one, the story.
  useEffect(() => {
    if (!turning || !shots || !shot || arrived !== shot.src) return undefined;
    warm(shots[at]);
    const timer = setTimeout(() => {
      setWay(1);
      setAt((now) => (now + 1) % (shots.length + 1));
    }, STAY_MS);
    return () => clearTimeout(timer);
  }, [arrived, at, shot, shots, turning]);

  const step = async (by: number) => {
    if (asking) return;
    let list = shots;
    if (!list) {
      setAsking(by);
      list = await loadShots(slug);
      setShots(list);
      setAsking(0);
      if (!list.length) return;
    }
    const items = list.length + 1;
    setWay(by);
    setAt((now) => (now + by + items) % items);
  };

  // A slide with a finger or the held mouse. The press that ends a slide must not open the picture.
  const slide = useRef<{ x: number; y: number } | null>(null);
  const slid = useRef(false);
  const endSlide = (x: number, y: number) => {
    const from = slide.current;
    slide.current = null;
    if (!from) return;
    const across = x - from.x;
    if (Math.abs(across) < SLIDE_PX || Math.abs(across) < Math.abs(y - from.y)) return;
    slid.current = true;
    void step(across < 0 ? 1 : -1);
  };

  // Two fingers sideways on a trackpad. The browser would take that as "one page back": it is told not to, which
  // React's own wheel listener cannot do.
  const roll = useRef(step);
  roll.current = step;
  useEffect(() => {
    const box = root.current;
    if (!box) return undefined;
    let sum = 0;
    // One slide is one turn: after a turn nothing counts until the trackpad has been still for a moment, so its
    // after-roll never turns a second time.
    let turned = false;
    let still: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      clearTimeout(still);
      still = setTimeout(() => {
        sum = 0;
        turned = false;
      }, ROLL_STILL_MS);
      if (turned) return;
      sum += event.deltaX;
      if (Math.abs(sum) < ROLL_PX) return;
      turned = true;
      void roll.current(sum > 0 ? 1 : -1);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      box.removeEventListener("wheel", onWheel);
      clearTimeout(still);
    };
  }, []);
  /** In the large view only the screenshots turn: the story stays on the card. */
  const stepLarge = (by: number) => shots && setAt((now) => ((now - 1 + by + shots.length) % shots.length) + 1);
  const next = shots && shots[at % (shots.length + 1)];
  const before = shots && shots[(at - 2 + shots.length + 1) % (shots.length + 1)];

  const arrow = (by: number) => (
    <ButtonBase
      aria-label={shots ? (by > 0 ? strings.shots_next : strings.shots_previous) : strings.shots_from}
      data-card-shots-arrow
      onClick={() => void step(by)}
      onFocus={() => warm((by > 0 ? next : before) ?? undefined)}
      onPointerEnter={() => warm((by > 0 ? next : before) ?? undefined)}
      sx={{ ...ARROW, ...(by > 0 ? ARROW_RIGHT : ARROW_LEFT) }}
      // Says where the pictures come from before the first press.
      title={shots ? undefined : strings.shots_from}
    >
      {asking === by ? <CircularProgress color="inherit" size={12} /> : by > 0 ? <ChevronRightRoundedIcon sx={{ fontSize: 20 }} /> : <ChevronLeftRoundedIcon sx={{ fontSize: 20 }} />}
    </ButtonBase>
  );

  return (
    <Box
      data-card-shots={shot ? at : "story"}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setKeyed(false)}
      onClickCapture={(event) => {
        if (!slid.current) return;
        slid.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onFocus={(event) => setKeyed(event.target.matches(":focus-visible"))}
      onPointerCancel={() => {
        slide.current = null;
      }}
      onPointerDown={(event) => {
        slid.current = false;
        // Not from an arrow: that press is its own turn.
        slide.current = (event.target as Element).closest("[data-card-shots-arrow]") ? null : { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => endSlide(event.clientX, event.clientY)}
      ref={root}
      sx={{ position: "relative", touchAction: "pan-y", userSelect: "none", width: "100%" }}
    >
      {shot ? (
        <Box sx={{ width: "100%", ...FADE_IN }}>
          <Box data-story-scene sx={{ backgroundColor: tokens.color.track, borderRadius: 1.5, height: STORY_HEIGHT, overflow: "hidden", position: "relative", width: "100%" }}>
            <ButtonBase
              aria-label={`${strings.shots_open.replace("%s", name)} ${count}`}
              onClick={() => setLarge(true)}
              sx={{ cursor: "zoom-in", display: "block", height: "100%", width: "100%", "&.Mui-focusVisible": { outline: "2px solid currentColor", outlineOffset: -2 } }}
            >
              {/* One screenshot fades into the next: the old one stays under the new one until it is there. */}
              <AnimatePresence custom={way} initial={false}>
                <Box
                  alt={shot.caption}
                  animate="here"
                  component={motion.img}
                  custom={way}
                  decoding="async"
                  draggable={false}
                  exit="leave"
                  initial="enter"
                  key={shot.src}
                  onError={() => setArrived(shot.src)}
                  onLoad={() => setArrived(shot.src)}
                  referrerPolicy="no-referrer"
                  src={shot.src}
                  sx={{ display: "block", height: "100%", inset: 0, objectFit: "cover", objectPosition: "top center", position: "absolute", width: "100%" }}
                  transition={{ duration: reduced ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}
                  variants={SHOT}
                />
              </AnimatePresence>
            </ButtonBase>
          </Box>
          {/* Out of the flow, like a story's caption: a long caption never makes the card wider. */}
          <Box data-story-caption sx={{ fontSize: 12.5, height: 22, position: "relative" }}>
            {/* Read out only while the person turns it from the keyboard: a carousel that turns by itself would talk without end. */}
            <Box aria-live={keyed ? "polite" : "off"} sx={{ color: "text.secondary", fontWeight: 650, left: 0, lineHeight: "22px", overflow: "hidden", position: "absolute", right: 0, textAlign: "center", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {shot.caption || count}
            </Box>
          </Box>
        </Box>
      ) : (
        <StoryEnd.Provider value={storyEnded}>{children}</StoryEnd.Provider>
      )}
      {!none && (
        <>
          {arrow(-1)}
          {arrow(1)}
        </>
      )}
      {large && shots && shot && <Lightbox at={at - 1} name={name} onClose={() => setLarge(false)} onStep={stepLarge} shots={shots} />}
    </Box>
  );
}
