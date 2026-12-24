import { useState } from "react";
import BlockRoundedIcon from "@mui/icons-material/BlockRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import HourglassEmptyRoundedIcon from "@mui/icons-material/HourglassEmptyRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, Button, Link, Stack, Typography } from "@mui/material";
import strings from "../strings";
import { NEUTRAL_BORDER } from "../theme";
import { UNDO_TOOL, type StepView } from "./agent";
import { mcpToolUrl } from "./agentLink";
import { LINK_SX } from "./linkStyle";
import { isPutBackLink, putBack } from "./pageActions";
import { PAPER } from "./colors";

const ICONS = {
  done: <CheckRoundedIcon sx={{ fontSize: 15, color: "success.main" }} />,
  failed: <ErrorOutlineRoundedIcon sx={{ fontSize: 15, color: "error.main" }} />,
  declined: <BlockRoundedIcon sx={{ fontSize: 15, color: "text.disabled" }} />,
  skipped: <InfoOutlinedIcon sx={{ fontSize: 15, color: "text.disabled" }} />,
  // Held until the admin saves (run 3, case 64): grey, never red.
  waiting: <HourglassEmptyRoundedIcon sx={{ fontSize: 15, color: "text.secondary" }} />,
};

/**
 * A tool switched off on the MCP page (REST `tool_off`) is no dead end: AI Agent › MCP opens in a new tab with step 3
 * "Choose what connected apps may do" spotlit. Nothing outside wp-admin.
 */
export function ToolOffLink({ tool }: { tool: string }) {
  const href = mcpToolUrl();
  if (!href) return null;
  return (
    <Link href={href} target="_blank" rel="noopener" underline="always" title={strings.ask_tool_off_title} sx={{ ...LINK_SX, fontSize: "inherit" }} data-rwpbot-tool-off={tool}>
      {strings.ask_tool_off_link}
    </Link>
  );
}

/** An error line's text, and when the tool is switched off on the MCP page, the link there. */
export function FailedText({ text, toolOff }: { text: string; toolOff?: string }) {
  return (
    <>
      {text}
      {toolOff && (
        <>
          {" "}
          <ToolOffLink tool={toolOff} />
        </>
      )}
    </>
  );
}

/**
 * What the assistant did on the site, one short line per tool: "✓ Listed 12 unused files". A change with its journal
 * id gets an Undo that undoes it right here (`onUndo`, AI Agent's wp_undo_change; the click is the approval); without
 * one, the link to AI Agent › MCP › Usage.
 */
export function StepLines({ steps, onUndo }: { steps: StepView[]; onUndo?: (changeId: number) => Promise<string> }) {
  // A page action's Put back (pageActions.ts) works once, in the page; then its link goes.
  const [putBackDone, setPutBackDone] = useState<string[]>([]);
  const [undoing, setUndoing] = useState<number | null>(null);
  const [undoErrors, setUndoErrors] = useState<Record<number, string>>({});
  const undo = (changeId: number) => {
    if (!onUndo || undoing !== null) return;
    setUndoing(changeId);
    setUndoErrors(({ [changeId]: _gone, ...rest }) => rest);
    void onUndo(changeId)
      .then((error) => {
        if (error) setUndoErrors((current) => ({ ...current, [changeId]: error }));
      })
      .finally(() => setUndoing(null));
  };
  return (
    <Stack spacing={0.25} component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {steps.map((step) => (
        <Stack key={step.id} component="li" direction="row" spacing={0.75} alignItems="flex-start" sx={{ color: "text.secondary", m: 0 }}>
          <Box sx={{ display: "flex", pt: "2px", flexShrink: 0 }}>{ICONS[step.status]}</Box>
          <Typography variant="body2" sx={{ fontSize: "0.85rem", overflowWrap: "anywhere" }}>
            {step.text}
            {step.toolOff && (
              <>
                {" "}
                <ToolOffLink tool={step.name} />
              </>
            )}
            {step.undoUrl && isPutBackLink(step.undoUrl) && !putBackDone.includes(step.id) && (
              <>
                {" · "}
                <Link
                  component="button"
                  type="button"
                  underline="hover"
                  title={strings.page_put_back_title}
                  sx={{ fontSize: "inherit", verticalAlign: "baseline" }}
                  onClick={() => {
                    // The whole group goes back (the step's fills and ticks), so all their links go.
                    if (step.undoUrl) {
                      const back = putBack(step.undoUrl);
                      setPutBackDone((done) => [...done, step.id, ...back]);
                    }
                  }}
                >
                  {strings.page_put_back}
                </Link>
              </>
            )}
            {step.undone && (
              <>
                {" · "}
                <Box component="span" data-rwpbot-undone="">
                  {strings.ask_agent_undone}
                </Box>
              </>
            )}
            {!step.undone && step.changeId && onUndo && (
              <>
                {" · "}
                <Link
                  component="button"
                  type="button"
                  underline="hover"
                  title={strings.ask_agent_undo_here_title}
                  disabled={undoing !== null}
                  onClick={() => step.changeId && undo(step.changeId)}
                  sx={{ fontSize: "inherit", verticalAlign: "baseline" }}
                  data-rwpbot-undo={step.changeId}
                >
                  {undoing === step.changeId ? strings.ask_agent_undoing : strings.ask_agent_undo}
                </Link>
                {undoErrors[step.changeId] && (
                  <Box component="span" sx={{ display: "block", color: "error.main" }}>
                    <FailedText
                      text={strings.ask_agent_undo_failed.replace("%s", undoErrors[step.changeId])}
                      toolOff={undoErrors[step.changeId] === strings.ask_tool_off ? UNDO_TOOL : undefined}
                    />
                  </Box>
                )}
              </>
            )}
            {!step.undone && !(step.changeId && onUndo) && step.undoUrl && !isPutBackLink(step.undoUrl) && (
              <>
                {" · "}
                <Link href={step.undoUrl} target="_blank" rel="noopener" underline="hover" title={strings.ask_agent_undo_title} sx={{ fontSize: "inherit" }}>
                  {strings.ask_agent_undo}
                </Link>
              </>
            )}
            {step.note && (
              <Box component="span" data-rwpbot-step-note="" sx={{ display: "block", color: "warning.dark" }}>
                {step.note}
              </Box>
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
    <Box role="group" aria-label={title} sx={{ border: NEUTRAL_BORDER, borderRadius: 2, p: 1.5, bgcolor: PAPER }}>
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
