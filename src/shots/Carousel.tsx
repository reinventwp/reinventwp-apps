import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import { Box, ButtonBase, CircularProgress, IconButton } from "@mui/material";
import { useState, type ReactNode } from "react";
import { STORY_HEIGHT } from "../story/StoryFrame";
import strings from "../strings";
import { tokens } from "../sun/tokens";
import Lightbox from "./Lightbox";
import { loadShots, type Shot } from "./shots";

/** A round arrow on the picture. wp-admin squares and recolours a focused button or link, so every state is named. */
export const ARROW = {
  backdropFilter: "blur(6px)",
  boxShadow: "0 1px 4px rgba(15, 34, 51, 0.28)",
  position: "absolute",
  transform: "translateY(-50%)",
  zIndex: 1,
  "&, &:hover, &:focus": { backgroundColor: "rgba(255, 255, 255, 0.88)", borderRadius: "50%", color: "#0F2233" },
  "&:hover": { backgroundColor: "#FFFFFF" },
} as const;

/** The middle of the scene: the caption's line under it (22 px) doesn't count. */
const MIDDLE = "calc((100% - 22px) / 2)";

/** Asks the browser for a picture before it is shown, so the next one is there at once. */
const warm = (shot: Shot | undefined) => {
  if (shot) new Image().src = shot.src;
};

interface CarouselProps {
  slug: string;
  name: string;
  /** The app's story: the carousel's first item. */
  children: ReactNode;
}

/**
 * The top of a card, as a carousel (operator, 2 Jan 2027): the app's story first, then its screenshots from
 * WordPress.org. Back and Next show under the pointer or the keyboard (the card hides them otherwise, AppCard.tsx).
 * Nothing is asked of WordPress.org until the person presses one of them (shots.ts); an app without screenshots then
 * loses its arrows. A press on a screenshot opens it large. A screenshot has the story's own two parts
 * (`data-story-scene`, `data-story-caption`), so it grows with the card like the story.
 */
export default function Carousel({ slug, name, children }: CarouselProps) {
  /** Null until the person asked for them. */
  const [shots, setShots] = useState<Shot[] | null>(null);
  /** The arrow that waits for WordPress.org's answer. */
  const [asking, setAsking] = useState(0);
  /** 0 is the story, 1 the first screenshot. */
  const [at, setAt] = useState(0);
  const [large, setLarge] = useState(false);
  const none = shots !== null && shots.length === 0;
  const shot = shots && at > 0 ? shots[at - 1] : undefined;
  const count = shots ? strings.shots_count.replace("%1$d", String(at)).replace("%2$d", String(shots.length)) : "";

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
    setAt((now) => (now + by + items) % items);
  };
  /** In the large view only the screenshots turn: the story stays on the card. */
  const stepLarge = (by: number) => shots && setAt((now) => ((now - 1 + by + shots.length) % shots.length) + 1);
  const next = shots && shots[at % (shots.length + 1)];
  const before = shots && shots[(at - 2 + shots.length + 1) % (shots.length + 1)];

  const arrow = (by: number) => (
    <IconButton
      aria-label={shots ? (by > 0 ? strings.shots_next : strings.shots_previous) : strings.shots_from}
      data-card-shots-arrow
      onClick={() => void step(by)}
      onFocus={() => warm((by > 0 ? next : before) ?? undefined)}
      onPointerEnter={() => warm((by > 0 ? next : before) ?? undefined)}
      size="small"
      sx={{ ...ARROW, top: MIDDLE, transition: "opacity 160ms ease", ...(by > 0 ? { right: 6 } : { left: 6 }) }}
      // Says where the pictures come from before the first press.
      title={shots ? undefined : strings.shots_from}
    >
      {asking === by ? <CircularProgress color="inherit" size={18} /> : by > 0 ? <ChevronRightRoundedIcon fontSize="small" /> : <ChevronLeftRoundedIcon fontSize="small" />}
    </IconButton>
  );

  return (
    <Box sx={{ position: "relative", width: "100%" }}>
      {shot ? (
        <Box sx={{ width: "100%" }}>
          <Box data-story-scene sx={{ backgroundColor: tokens.color.track, borderRadius: 1.5, height: STORY_HEIGHT, overflow: "hidden", position: "relative", width: "100%" }}>
            <ButtonBase
              aria-label={`${strings.shots_open.replace("%s", name)} ${count}`}
              onClick={() => setLarge(true)}
              sx={{ cursor: "zoom-in", display: "block", height: "100%", width: "100%", "&.Mui-focusVisible": { outline: "2px solid currentColor", outlineOffset: -2 } }}
            >
              <Box
                alt={shot.caption}
                component="img"
                decoding="async"
                key={shot.src}
                referrerPolicy="no-referrer"
                src={shot.src}
                sx={{
                  animation: "rwphubShotIn 260ms ease-out",
                  display: "block",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "top center",
                  width: "100%",
                  "@keyframes rwphubShotIn": { from: { opacity: 0 } },
                  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
                }}
              />
            </ButtonBase>
          </Box>
          {/* Out of the flow, like a story's caption: a long caption never makes the card wider. */}
          <Box data-story-caption sx={{ fontSize: 12.5, height: 22, position: "relative" }}>
            <Box aria-live="polite" sx={{ color: "text.secondary", fontWeight: 650, left: 0, lineHeight: "22px", overflow: "hidden", position: "absolute", right: 0, textAlign: "center", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {shot.caption || count}
            </Box>
          </Box>
        </Box>
      ) : (
        children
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
