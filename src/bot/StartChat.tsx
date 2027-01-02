import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import { Box, Button, Typography } from "@mui/material";
import { useState } from "react";
import strings from "../strings";
import { PAPER, brand } from "./colors";
import type { BotWelcome } from "./embed";

/** Same surface as the chat (AssistantPanel CHAT_BG), so pressing Start only swaps this page for the chat. */
const CHAT_BG = PAPER;
/** The chat's surface with none of it showing: where the picture's fade starts. */
const CHAT_BG_CLEAR = "rgba(var(--rwpbot-paper, 255, 255, 255), 0)";

/**
 * The chat's entry page, drawn into a host's spot that asked to wait (embed.ts `waitForStart`): a front desk
 * (operator, 2 Jan 2027). The host's picture of its receptionist on top, fading into the page; a greeting; one
 * sentence; and one button. The chat itself stays behind that button: until it is pressed, nothing is asked of
 * Reinvent WP Services. The picture is a drawn character, not a photograph of a person; it carries no tag (operator,
 * 2 Jan 2027).
 *
 * The picture takes the room the texts and the button leave, so a low card shows less of it and never pushes the
 * button out. Without a picture (a host that gave none, or one that failed to load) the texts stand alone.
 */
export default function StartChat({ onStart, welcome }: { onStart: () => void; welcome: BotWelcome | null }) {
  const [failed, setFailed] = useState(false);
  const picture = failed ? "" : (welcome?.picture ?? "");

  return (
    <Box sx={{ bgcolor: CHAT_BG, boxSizing: "border-box", color: "text.primary", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {picture ? (
        <Box data-rwpbot-welcome-picture sx={{ flex: "1 1 0", maxHeight: "62%", minHeight: 120, overflow: "hidden", position: "relative" }}>
          <Box
            alt=""
            component="img"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
            src={picture}
            // Her head and her waving hand stay in view when the card is low; the desk goes first.
            sx={{ display: "block", height: "100%", objectFit: "cover", objectPosition: "45% 28%", width: "100%" }}
          />
          {/* The desk fades into the page. */}
          <Box aria-hidden="true" sx={{ background: `linear-gradient(to bottom, ${CHAT_BG_CLEAR}, ${CHAT_BG})`, bottom: 0, height: 56, left: 0, pointerEvents: "none", position: "absolute", right: 0 }} />
        </Box>
      ) : (
        <Box sx={{ flex: "1 1 0" }} />
      )}
      <Box sx={{ boxSizing: "border-box", display: "flex", flex: "0 0 auto", flexDirection: "column", gap: 1.25, p: 2.5, pt: picture ? 0.5 : 2.5 }}>
        <Typography component="h2" sx={{ fontSize: 22, fontWeight: 750, letterSpacing: "-0.01em", lineHeight: 1.2, m: 0, textWrap: "balance" }}>
          {welcome?.greeting ? (
            <>
              {welcome.greeting}
              <br />
            </>
          ) : null}
          <Box component="span" sx={{ backgroundClip: "text", backgroundImage: "linear-gradient(90deg, #2F7DE1, #8B5CF6)", color: "transparent", WebkitBackgroundClip: "text" }}>
            {strings.reception_help}
          </Box>
        </Typography>
        <Typography sx={{ color: "text.secondary", fontSize: 15, lineHeight: 1.5, m: 0 }}>{strings.reception_intro}</Typography>
        <Button
          variant="contained"
          disableElevation
          size="large"
          startIcon={<ChatBubbleOutlineRoundedIcon />}
          onClick={onStart}
          sx={{
            alignSelf: "center",
            borderRadius: 999,
            fontWeight: 700,
            mt: 1.5,
            px: 3.5,
            py: 1.1,
            // A slow breathing ring, so the one thing to press is easy to find; still for reduced motion.
            "@keyframes rwpStartPulse": { "0%": { boxShadow: `0 0 0 0 ${brand(0.35)}` }, "70%, 100%": { boxShadow: `0 0 0 14px ${brand(0)}` } },
            animation: "rwpStartPulse 2.4s ease-out infinite",
            "@media (prefers-reduced-motion: reduce)": { animation: "none" },
          }}
        >
          {strings.reception_start}
        </Button>
      </Box>
    </Box>
  );
}
