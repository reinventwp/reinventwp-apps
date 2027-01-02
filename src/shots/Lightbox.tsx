import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { Box, CircularProgress, IconButton, Modal } from "@mui/material";
import { useEffect, useState, type KeyboardEvent } from "react";
import strings from "../strings";
import type { Shot } from "./shots";

/** The cross and the arrows on the dark around the picture. wp-admin squares and recolours a focused button, so every state is named. */
const ON_DARK = {
  "&, &:hover, &:focus": { backgroundColor: "rgba(255, 255, 255, 0.14)", borderRadius: "50%", color: "#FFFFFF" },
  "&:hover": { backgroundColor: "rgba(255, 255, 255, 0.26)" },
} as const;
/** An arrow beside the picture. A phone has no room beside it: there the arrow lies on the picture's edge, on a dark disc. */
const BESIDE = {
  ...ON_DARK,
  flexShrink: 0,
  "@media (max-width: 599.95px)": {
    position: "absolute",
    top: "50%",
    transform: "translateY(-50%)",
    zIndex: 1,
    "&, &:hover, &:focus": { backgroundColor: "rgba(6, 12, 24, 0.6)", borderRadius: "50%", color: "#FFFFFF" },
  },
  // Beside the picture the edge offsets mean nothing.
  "@media (min-width: 600px)": { left: "auto", right: "auto" },
} as const;

/** Over everything in wp-admin, its bar (99999) included, like the entry film. */
const LAYER = 100001;

interface LightboxProps {
  name: string;
  shots: Shot[];
  at: number;
  onStep: (by: number) => void;
  onClose: () => void;
}

/**
 * One screenshot, as large as the window allows, with its caption. Back and Next beside it, the arrow keys too; Escape, the
 * cross or a press beside the picture closes it. The keyboard stays inside while it is open and goes back to the card
 * after.
 */
export default function Lightbox({ name, shots, at, onStep, onClose }: LightboxProps) {
  const shot = shots[at];
  const many = shots.length > 1;
  /** The picture that has arrived: a large screenshot takes a moment, and until then its place is held. */
  const [arrived, setArrived] = useState("");
  const waiting = arrived !== shot.src;

  // The floating assistant waits outside (bot.js reads this switch), as it does during the entry film: on a phone
  // its text field would lie on the picture.
  useEffect(() => {
    const { dataset } = document.body;
    const before = dataset.reinventwpBot;
    dataset.reinventwpBot = "off";
    return () => {
      if (before === undefined) delete dataset.reinventwpBot;
      else dataset.reinventwpBot = before;
    };
  }, []);

  const count = strings.shots_count.replace("%1$d", String(at + 1)).replace("%2$d", String(shots.length));
  const onKey = (event: KeyboardEvent) => {
    if (!many) return;
    if (event.key === "ArrowRight") onStep(1);
    if (event.key === "ArrowLeft") onStep(-1);
  };

  return (
    <Modal aria-label={strings.shots_large.replace("%s", name)} onClose={onClose} open slotProps={{ backdrop: { sx: { backdropFilter: "blur(6px)", backgroundColor: "rgba(6, 12, 24, 0.82)" } } }} sx={{ zIndex: LAYER }}>
      <Box onClick={onClose} onKeyDown={onKey} sx={{ alignItems: "center", display: "flex", flexDirection: "column", gap: 1.5, inset: 0, justifyContent: "center", outline: "none", p: { xs: 1.5, sm: 4 }, position: "absolute" }}>
        {/* Back, the picture, Next: the arrows stand beside the picture, not on it (operator, 2 Jan 2027). */}
        <Box onClick={(event) => event.stopPropagation()} sx={{ alignItems: "center", display: "flex", gap: 2, position: "relative" }}>
          {many && (
            <IconButton aria-label={strings.shots_previous} onClick={() => onStep(-1)} sx={{ ...BESIDE, left: 8 }}>
              <ChevronLeftRoundedIcon />
            </IconButton>
          )}
          <Box sx={{ display: "flex", position: "relative", ...(waiting && { minHeight: 240, minWidth: 360 }) }}>
            {waiting && <CircularProgress aria-label={strings.shots_loading} size={32} sx={{ color: "#FFFFFF", left: "50%", ml: "-16px", mt: "-16px", position: "absolute", top: "50%" }} />}
            <Box
              alt={shot.caption}
              component="img"
              key={shot.src}
              onError={() => setArrived(shot.src)}
              onLoad={() => setArrived(shot.src)}
              referrerPolicy="no-referrer"
              src={shot.src}
              sx={{
                animation: "rwphubShotLarge 220ms ease-out",
                backgroundColor: "#FFFFFF",
                borderRadius: 2,
                boxShadow: "0 24px 80px rgba(0, 0, 0, 0.5)",
                display: "block",
                // The window, less the caption's lines under the picture and the arrows beside it.
                maxHeight: "calc(100vh - 150px)",
                maxWidth: { xs: "calc(100vw - 24px)", sm: "calc(100vw - 200px)" },
                objectFit: "contain",
                visibility: waiting ? "hidden" : "visible",
                "@keyframes rwphubShotLarge": { from: { opacity: 0, transform: "scale(0.985)" } },
                "@media (prefers-reduced-motion: reduce)": { animation: "none" },
              }}
            />
          </Box>
          {many && (
            <IconButton aria-label={strings.shots_next} onClick={() => onStep(1)} sx={{ ...BESIDE, right: 8 }}>
              <ChevronRightRoundedIcon />
            </IconButton>
          )}
        </Box>
        <Box aria-live="polite" onClick={(event) => event.stopPropagation()} sx={{ color: "#FFFFFF", fontSize: 15, lineHeight: 1.4, maxWidth: 760, textAlign: "center" }}>
          {shot.caption}
          <Box component="span" sx={{ opacity: 0.7, pl: shot.caption ? 1.25 : 0 }}>
            {count}
          </Box>
        </Box>
        <IconButton aria-label={strings.shots_close} autoFocus onClick={onClose} sx={{ ...ON_DARK, position: "absolute", right: 16, top: 16 }}>
          <CloseRoundedIcon />
        </IconButton>
      </Box>
    </Modal>
  );
}
