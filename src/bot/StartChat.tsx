import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import { Box, Button } from "@mui/material";
import strings, { RECEPTION_PHRASES } from "../strings";
import SoulIntro from "./SoulIntro";
import { PAPER, brand } from "./colors";

/** Same surface as the chat (AssistantPanel CHAT_BG), so pressing Start only swaps the button for the chat. */
const CHAT_BG = PAPER;

/**
 * The chat before it starts, drawn into a host's spot that asked to wait (embed.ts `waitForStart`): the chat's own
 * welcome scene with one button. Until it is pressed, nothing is asked of Reinvent WP Services.
 */
export default function StartChat({ onStart, agentUrl, calm }: { onStart: () => void; agentUrl: string; calm: boolean }) {
  return (
    <Box sx={{ bgcolor: CHAT_BG, boxSizing: "border-box", color: "text.primary", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", p: 2 }}>
      <SoulIntro
        title={strings.reception_title}
        phrases={calm ? RECEPTION_PHRASES.slice(-1) : RECEPTION_PHRASES}
        intro={strings.reception_intro}
        linkLabel={strings.ask_soul_link}
        href={agentUrl}
        external
        calm={calm}
      >
        <Button
          variant="contained"
          disableElevation
          size="large"
          startIcon={<ChatBubbleOutlineRoundedIcon />}
          onClick={onStart}
          sx={{
            borderRadius: 999,
            fontWeight: 700,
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
      </SoulIntro>
    </Box>
  );
}
