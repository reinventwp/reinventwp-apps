import BlockRoundedIcon from "@mui/icons-material/BlockRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, Button, Link, Stack, Typography } from "@mui/material";
import strings from "../strings";
import { NEUTRAL_BORDER } from "../theme";
import type { StepView } from "./agent";

const ICONS = {
  done: <CheckRoundedIcon sx={{ fontSize: 15, color: "success.main" }} />,
  failed: <ErrorOutlineRoundedIcon sx={{ fontSize: 15, color: "error.main" }} />,
  declined: <BlockRoundedIcon sx={{ fontSize: 15, color: "text.disabled" }} />,
  skipped: <InfoOutlinedIcon sx={{ fontSize: 15, color: "text.disabled" }} />,
};

/** What the assistant did on the site, one short line per tool: "✓ Listed 12 unused files". */
export function StepLines({ steps }: { steps: StepView[] }) {
  return (
    <Stack spacing={0.25} component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {steps.map((step) => (
        <Stack key={step.id} component="li" direction="row" spacing={0.75} alignItems="flex-start" sx={{ color: "text.secondary", m: 0 }}>
          <Box sx={{ display: "flex", pt: "2px", flexShrink: 0 }}>{ICONS[step.status]}</Box>
          <Typography variant="body2" sx={{ fontSize: "0.85rem", overflowWrap: "anywhere" }}>
            {step.text}
            {step.undoUrl && (
              <>
                {" · "}
                <Link href={step.undoUrl} target="_blank" rel="noopener" underline="hover" title={strings.ask_agent_undo_title} sx={{ fontSize: "inherit" }}>
                  {strings.ask_agent_undo}
                </Link>
              </>
            )}
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}

/**
 * A change waiting for the admin: what will happen, with Approve and Decline. Or (`kind` "turn_on") a tool switched
 * off on the MCP page, with Turn it on and Not now, the way Claude asks for a permission.
 */
export function ApprovalCard({ text, kind = "approve", onAnswer }: { text: string; kind?: "approve" | "turn_on"; onAnswer: (approved: boolean) => void }) {
  const turnOn = kind === "turn_on";
  const title = turnOn ? strings.ask_agent_needs : strings.ask_agent_wants;
  return (
    <Box role="group" aria-label={title} sx={{ border: NEUTRAL_BORDER, borderRadius: 2, p: 1.5, bgcolor: "#FFFFFF" }}>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      <Typography variant="body2" sx={{ mt: 0.25, fontSize: "0.95rem", whiteSpace: "pre-line" }}>
        {text}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 1.25 }}>
        <Button size="small" variant="contained" disableElevation onClick={() => onAnswer(true)}>
          {turnOn ? strings.ask_agent_turn_on : strings.ask_agent_approve}
        </Button>
        <Button size="small" variant="outlined" onClick={() => onAnswer(false)}>
          {turnOn ? strings.ask_agent_not_now : strings.ask_agent_decline}
        </Button>
      </Stack>
    </Box>
  );
}
