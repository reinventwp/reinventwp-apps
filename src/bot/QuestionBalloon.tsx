import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { keyframes } from "@emotion/react";
import { Box, ButtonBase, IconButton, Tooltip, Typography } from "@mui/material";
import { NEUTRAL_BORDER } from "../theme";
import useTypewriter from "./useTypewriter";

interface QuestionBalloonProps {
  /** Bottom corner the round button sits in; the balloon's tail points at it. */
  side: "left" | "right";
  /** The page's questions, typed in turn (questions.ts pageBarOf). */
  phrases: string[];
  holds: number[];
  /** The fixed label (screen readers, reduced motion). */
  label: string;
  /** Opens the chat with the question on screen (whole, however much is typed). */
  onOpen: (question: string) => void;
  onHide: () => void;
  hideLabel: string;
}

const blink = keyframes`50% { opacity: 0; }`;
const rise = keyframes`from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; }`;

/**
 * The speech balloon over the round button (operator, 12-06: "where is the chat balloon?"): with the assistant
 * minimized to an icon, it types the page's questions as the bar does; a click opens the chat with the question on
 * screen in the field, ready to send or change. It sits
 * inside the button's box (absolute, so the drag limits still measure the button alone) and moves with it.
 */
export default function QuestionBalloon({ side, phrases, holds, label, onOpen, onHide, hideLabel }: QuestionBalloonProps) {
  const { text, phrase, animated } = useTypewriter(phrases, true, holds);
  const longest = phrases.reduce((a, b) => (b.length > a.length ? b : a), "");
  const tooltip = side === "left" ? "right" : "left";
  return (
    <Box
      sx={{
        position: "absolute",
        bottom: 52 + 14,
        [side]: 0,
        width: "max-content",
        maxWidth: "min(260px, calc(100vw - 40px))",
        animation: `${rise} 0.25s ease-out`,
        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
        "& .rwp-balloon-hide": { opacity: 0, transition: "opacity 0.15s ease" },
        "&:hover .rwp-balloon-hide, &:focus-within .rwp-balloon-hide": { opacity: 1 },
        "@media (hover: none)": { "& .rwp-balloon-hide": { opacity: 1 } },
      }}
    >
      <ButtonBase
        onClick={() => onOpen(phrase)}
        aria-haspopup="dialog"
        aria-label={label}
        sx={{
          position: "relative",
          display: "block",
          textAlign: "left",
          px: 2,
          py: 1.25,
          borderRadius: 3,
          border: NEUTRAL_BORDER,
          bgcolor: "#FFFFFF",
          boxShadow: "0 8px 24px rgba(7, 21, 34, 0.12)",
          transition: "border-color 0.2s ease",
          "&:hover, &:focus-visible": { borderColor: "primary.main" },
          // The tail, pointing down at the round button's centre.
          "&::after": {
            content: '""',
            position: "absolute",
            bottom: -6,
            [side]: 20,
            width: 10,
            height: 10,
            bgcolor: "#FFFFFF",
            borderRight: NEUTRAL_BORDER,
            borderBottom: NEUTRAL_BORDER,
            transform: "rotate(45deg)",
          },
        }}
      >
        {/* The longest question, unseen, keeps the size still while the lines are typed and erased. */}
        <Box aria-hidden="true" sx={{ display: "grid" }}>
          <Typography variant="body2" sx={{ gridArea: "1 / 1", visibility: "hidden" }}>
            {longest}
          </Typography>
          <Typography variant="body2" color="text.primary" sx={{ gridArea: "1 / 1" }}>
            {text}
            {animated && (
              <Box
                component="span"
                sx={{ display: "inline-block", width: "1.5px", height: "1.1em", ml: "1px", verticalAlign: "text-bottom", bgcolor: "primary.main", animation: `${blink} 1s step-end infinite` }}
              />
            )}
          </Typography>
        </Box>
      </ButtonBase>
      <Tooltip title={hideLabel} placement={tooltip}>
        <IconButton
          className="rwp-balloon-hide"
          size="small"
          aria-label={hideLabel}
          onClick={onHide}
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
          <CloseRoundedIcon sx={{ fontSize: 14 }} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
