import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { Box, CircularProgress, IconButton, Modal } from "@mui/material";
import { useState, type KeyboardEvent } from "react";
import strings from "../strings";
import { ARROW } from "./Carousel";
import type { Shot } from "./shots";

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
 * One screenshot, as large as the window allows, with its caption. Back and Next, the arrow keys too; Escape, the
 * cross or a press beside the picture closes it. The keyboard stays inside while it is open and goes back to the card
 * after.
 */
export default function Lightbox({ name, shots, at, onStep, onClose }: LightboxProps) {
  const shot = shots[at];
  const many = shots.length > 1;
  /** The picture that has arrived: a large screenshot takes a moment, and until then its place is held. */
  const [arrived, setArrived] = useState("");
  const waiting = arrived !== shot.src;
  const count = strings.shots_count.replace("%1$d", String(at + 1)).replace("%2$d", String(shots.length));
  const onKey = (event: KeyboardEvent) => {
    if (!many) return;
    if (event.key === "ArrowRight") onStep(1);
    if (event.key === "ArrowLeft") onStep(-1);
  };

  return (
    <Modal aria-label={strings.shots_large.replace("%s", name)} onClose={onClose} open slotProps={{ backdrop: { sx: { backdropFilter: "blur(6px)", backgroundColor: "rgba(6, 12, 24, 0.82)" } } }} sx={{ zIndex: LAYER }}>
      <Box onClick={onClose} onKeyDown={onKey} sx={{ alignItems: "center", display: "flex", flexDirection: "column", gap: 1.5, inset: 0, justifyContent: "center", outline: "none", p: { xs: 1.5, sm: 4 }, position: "absolute" }}>
        <Box onClick={(event) => event.stopPropagation()} sx={{ display: "flex", maxHeight: "calc(100% - 56px)", maxWidth: "100%", position: "relative", ...(waiting && { minHeight: 240, minWidth: 360 }) }}>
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
              visibility: waiting ? "hidden" : "visible",
              backgroundColor: "#FFFFFF",
              borderRadius: 2,
              boxShadow: "0 24px 80px rgba(0, 0, 0, 0.5)",
              display: "block",
              maxHeight: "100%",
              maxWidth: "100%",
              objectFit: "contain",
              "@keyframes rwphubShotLarge": { from: { opacity: 0, transform: "scale(0.985)" } },
              "@media (prefers-reduced-motion: reduce)": { animation: "none" },
            }}
          />
          {many && (
            <>
              <IconButton aria-label={strings.shots_previous} onClick={() => onStep(-1)} sx={{ ...ARROW, left: 12, top: "50%" }}>
                <ChevronLeftRoundedIcon />
              </IconButton>
              <IconButton aria-label={strings.shots_next} onClick={() => onStep(1)} sx={{ ...ARROW, right: 12, top: "50%" }}>
                <ChevronRightRoundedIcon />
              </IconButton>
            </>
          )}
        </Box>
        <Box aria-live="polite" onClick={(event) => event.stopPropagation()} sx={{ color: "#FFFFFF", fontSize: 15, lineHeight: 1.4, maxWidth: 760, textAlign: "center" }}>
          {shot.caption}
          <Box component="span" sx={{ opacity: 0.7, pl: shot.caption ? 1.25 : 0 }}>
            {count}
          </Box>
        </Box>
        <IconButton aria-label={strings.shots_close} autoFocus onClick={onClose} sx={{ position: "absolute", right: 16, top: 16, "&, &:hover, &:focus": { backgroundColor: "rgba(255, 255, 255, 0.14)", borderRadius: "50%", color: "#FFFFFF" }, "&:hover": { backgroundColor: "rgba(255, 255, 255, 0.26)" } }}>
          <CloseRoundedIcon />
        </IconButton>
      </Box>
    </Modal>
  );
}
