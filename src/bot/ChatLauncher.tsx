import ChatRoundedIcon from "@mui/icons-material/ChatRounded";
import OpenInFullRoundedIcon from "@mui/icons-material/OpenInFullRounded";
import { Box, ButtonBase, IconButton, Tooltip } from "@mui/material";
import type { ReactNode } from "react";
import { NEUTRAL_BORDER } from "../theme";
import { useDragOffset } from "./dragOffset";
import FluidGradientOrb from "./fluidGradient/orb/FluidGradientOrb";
import { createStaticGradientBackground } from "./fluidGradient/core/staticVisual";
import { FLUID as ORB, useStillFluid } from "./FluidFill";

const STILL_BACKGROUND = createStaticGradientBackground("chat", ORB.colorPack);

interface ChatLauncherProps {
  /** Bottom corner the button sits in. */
  side: "left" | "right";
  label: string;
  restoreLabel: string;
  onOpen: () => void;
  /** Brings the bar back; left out while the bar only stepped aside from a page control (no button then). */
  onRestore?: () => void;
  /** Watches the button's spot, so it hides while it would cover a page control (covers.ts). */
  launcherRef?: (element: HTMLElement | null) => void;
  /** Shown over the button and dragged with it (QuestionBalloon). */
  balloon?: ReactNode;
}

/**
 * The minimized assistant: a chat icon in a bottom corner that opens the panel. It can be dragged elsewhere (the spot
 * is remembered per corner); a click without moving still opens the panel.
 */
export default function ChatLauncher({ side, label, restoreLabel, onOpen, onRestore, launcherRef, balloon }: ChatLauncherProps) {
  const tooltip = side === "left" ? "right" : "left";
  const { dragging, transform, handlers } = useDragOffset(`reinventwp-assistant-${side}-offset`, launcherRef);
  const still = useStillFluid();
  return (
    <Box
      {...handlers}
      data-dragging={dragging ? "true" : undefined}
      sx={{
        position: "fixed",
        [side]: 20,
        bottom: 20,
        zIndex: 2147483000,
        transform,
        touchAction: "none",
        ...(dragging && { cursor: "grabbing", "& *": { cursor: "grabbing !important" } }),
        "& .rwp-restore": { opacity: 0, transition: "opacity 0.15s ease" },
        "&:hover .rwp-restore, &:focus-within .rwp-restore": { opacity: 1 },
        "@media (hover: none)": { "& .rwp-restore": { opacity: 1 } },
      }}
    >
      {balloon}
      <Tooltip title={label} placement={tooltip}>
        <ButtonBase
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={label}
          sx={{
            width: 52,
            height: 52,
            position: "relative",
            overflow: "hidden",
            borderRadius: "50%",
            color: "#FFFFFF",
            boxShadow: "0 8px 24px rgba(7, 21, 34, 0.18)",
            transition: "transform 0.15s ease, box-shadow 0.15s ease",
            "&:hover, &:focus-visible": { transform: "scale(1.06)", boxShadow: "0 10px 28px rgba(128, 69, 236, 0.32)" },
          }}
        >
          {still ? (
            <Box aria-hidden sx={{ position: "absolute", inset: 0, bgcolor: ORB.colorPack.background, backgroundImage: STILL_BACKGROUND, pointerEvents: "none" }} />
          ) : (
            <FluidGradientOrb {...ORB} size={52} aria-hidden sx={{ position: "absolute", inset: 0, width: 52, height: 52, pointerEvents: "none" }} />
          )}
          <ChatRoundedIcon sx={{ position: "relative", filter: "drop-shadow(0 1px 2px rgba(7, 21, 34, 0.35))" }} />
        </ButtonBase>
      </Tooltip>
      {onRestore && (
        <Tooltip title={restoreLabel} placement={tooltip}>
          <IconButton
            className="rwp-restore"
            size="small"
            aria-label={restoreLabel}
            onClick={onRestore}
            sx={{
              position: "absolute",
              top: -10,
              [side === "left" ? "right" : "left"]: -10,
              width: 24,
              height: 24,
              bgcolor: "#FFFFFF",
              border: NEUTRAL_BORDER,
              color: "text.secondary",
              "&:hover": { bgcolor: "#FFFFFF", color: "primary.main" },
            }}
          >
            <OpenInFullRoundedIcon sx={{ fontSize: 14 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
}
