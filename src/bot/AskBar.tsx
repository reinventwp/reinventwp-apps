import ArrowUpwardRoundedIcon from "@mui/icons-material/ArrowUpwardRounded";
import CloseFullscreenRoundedIcon from "@mui/icons-material/CloseFullscreenRounded";
import { keyframes } from "@emotion/react";
import { Box, ButtonBase, IconButton, Tooltip, Typography } from "@mui/material";
import { NEUTRAL_BORDER } from "../theme";
import FluidFill from "./FluidFill";
import { useDragOffset } from "./dragOffset";
import useTypewriter from "./useTypewriter";

interface AskBarProps {
  /** The fixed label (screen readers, reduced motion). */
  placeholder: string;
  /** Phrases the field types in turn to catch the eye. */
  phrases: string[];
  /** How long each phrase stays fully typed, in ms (questions.ts); the usual hold when left out. */
  holds?: number[];
  /** The page area to centre over (the WordPress content area, or the viewport). */
  anchor: { left: number; width: number };
  /** Opens the panel; gets the whole line on screen, so a page question can go into the chat field. */
  onOpen: (phrase: string) => void;
  /** Shrinks the field to a chat icon (shown on hover). */
  onMinimize: () => void;
  minimizeLabel: string;
  /** Gets the visible bar, so Bot can tell when it would hide a page control (covers.ts). */
  barRef?: (element: HTMLElement | null) => void;
}

const blink = keyframes`50% { opacity: 0; }`;

/**
 * The "ask" field pinned to the bottom centre of the page; it types example problems and opens the assistant panel.
 * It can be dragged elsewhere (the spot is remembered); a click without moving still opens the panel.
 */
export default function AskBar({ placeholder, phrases, holds, anchor, onOpen, onMinimize, minimizeLabel, barRef }: AskBarProps) {
  const { text, phrase, animated } = useTypewriter(phrases, true, holds);
  const { dragging, transform, handlers } = useDragOffset("reinventwp-assistant-bar-offset", barRef);

  return (
    <Box
      sx={{ position: "fixed", bottom: 20, left: anchor.left, width: anchor.width, px: 2, boxSizing: "border-box", display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 2147483000 }}
    >
      <Box
        {...handlers}
        data-dragging={dragging ? "true" : undefined}
        sx={{
          position: "relative",
          pointerEvents: "auto",
          width: "100%",
          maxWidth: 480,
          transform,
          touchAction: "none",
          ...(dragging && { cursor: "grabbing", "& *": { cursor: "grabbing !important" } }),
          "& .rwp-minimize": { opacity: 0, transition: "opacity 0.15s ease" },
          "&:hover .rwp-minimize, &:focus-within .rwp-minimize": { opacity: 1 },
          // Touch screens have no hover: keep it visible.
          "@media (hover: none)": { "& .rwp-minimize": { opacity: 1 } },
        }}
      >
        <ButtonBase
          onClick={() => onOpen(phrase)}
          aria-haspopup="dialog"
          aria-label={placeholder}
          sx={{
            width: "100%",
            justifyContent: "space-between",
            gap: 2,
            pl: 2.5,
            pr: 1,
            py: 1,
            borderRadius: 3,
            border: NEUTRAL_BORDER,
            backgroundColor: "#FFFFFF",
            boxShadow: "0 8px 24px rgba(7, 21, 34, 0.08)",
            transition: "border-color 0.2s ease",
            "&:hover, &:focus-visible": { borderColor: "primary.main" },
          }}
        >
          <Typography variant="body1" color="text.secondary" noWrap aria-hidden="true" sx={{ minWidth: 0 }}>
            {text}
            {animated && (
              <Box
                component="span"
                sx={{ display: "inline-block", width: "1.5px", height: "1.1em", ml: "1px", verticalAlign: "text-bottom", bgcolor: "primary.main", animation: `${blink} 1s step-end infinite` }}
              />
            )}
          </Typography>
          <FluidFill
            sx={{ width: 34, height: 34, borderRadius: 2, color: "#FFFFFF", flexShrink: 0, boxShadow: "0 4px 12px rgba(128, 69, 236, 0.28)" }}
            contentSx={{ display: "grid", placeItems: "center", width: "100%", height: "100%" }}
          >
            <ArrowUpwardRoundedIcon fontSize="small" sx={{ filter: "drop-shadow(0 1px 2px rgba(7, 21, 34, 0.35))" }} />
          </FluidFill>
        </ButtonBase>
        <Tooltip title={minimizeLabel} placement="top">
          <IconButton
            className="rwp-minimize"
            size="small"
            aria-label={minimizeLabel}
            onClick={onMinimize}
            sx={{
              position: "absolute",
              top: -10,
              right: -10,
              width: 24,
              height: 24,
              bgcolor: "#FFFFFF",
              border: NEUTRAL_BORDER,
              color: "text.secondary",
              "&:hover": { bgcolor: "#FFFFFF", color: "primary.main" },
            }}
          >
            <CloseFullscreenRoundedIcon sx={{ fontSize: 14 }} />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  );
}
