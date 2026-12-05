import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import UnfoldMoreRoundedIcon from "@mui/icons-material/UnfoldMoreRounded";
import { Box, Button, ButtonBase, Menu, MenuItem, Stack, Tooltip, Typography } from "@mui/material";
import { useState, type MouseEvent } from "react";
import strings from "../strings";
import DialogBlur from "./DialogBlur";
import { modeOptions, type AgentMode, type AgentModeSetting } from "./useAgentMode";

const WARN_BG = "rgba(237, 108, 2, 0.08)";

/** Auto or Bypass is chosen but can't work now (no Undo, no Full access): every change asks until then. */
export function modeWaiting(mode: AgentModeSetting["state"]): boolean {
  return Boolean(mode && mode.mode !== "manual" && !mode.ready);
}

/**
 * "Changes to your site" in the panel's footer, just before the usage ring (operator, 12-05): the current mode as a
 * small button that opens a compact menu with Manual, Auto and Bypass. Bypass shows only while Full access is on and
 * is picked only through its confirm dialog (AI Agent refuses it without). Nothing shows until AI Agent answered.
 */
export default function ModeControl({ mode }: { mode: AgentModeSetting }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [confirmBypass, setConfirmBypass] = useState(false);
  const state = mode.state;
  if (!state) return null;
  const options = modeOptions(state);
  const current = strings.ask_mode_options[state.mode].label;
  const bypass = state.mode === "bypass";
  const waiting = modeWaiting(state);
  const pick = (option: AgentMode) => {
    setAnchor(null);
    if (option === state.mode) return;
    if (option === "bypass") setConfirmBypass(true);
    else mode.change(option);
  };

  return (
    <>
      <Tooltip title={waiting && state.note ? state.note : bypass ? strings.ask_mode_bypass_chip_title : strings.ask_mode}>
        <ButtonBase
          aria-label={strings.ask_mode_button.replace("%s", current)}
          aria-haspopup="menu"
          aria-expanded={Boolean(anchor)}
          onClick={(event: MouseEvent<HTMLElement>) => setAnchor(event.currentTarget)}
          sx={{
            height: 24,
            pl: 0.75,
            pr: 0.25,
            gap: 0.25,
            borderRadius: "8px",
            fontSize: "0.75rem",
            fontWeight: bypass ? 600 : 500,
            lineHeight: 1,
            whiteSpace: "nowrap",
            color: bypass ? "warning.dark" : "text.secondary",
            border: "1px solid",
            borderColor: bypass ? "rgba(237, 108, 2, 0.5)" : "transparent",
            bgcolor: bypass ? WARN_BG : "transparent",
            "&:hover, &:focus-visible": { bgcolor: bypass ? "rgba(237, 108, 2, 0.14)" : "rgba(7, 21, 34, 0.06)" },
          }}
        >
          {waiting && <Box component="span" aria-hidden sx={{ width: 6, height: 6, mr: 0.5, borderRadius: "50%", bgcolor: "warning.main", flexShrink: 0 }} />}
          {current}
          <UnfoldMoreRoundedIcon aria-hidden sx={{ fontSize: 14, opacity: 0.7 }} />
        </ButtonBase>
      </Tooltip>
      <Menu
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "bottom", horizontal: "right" }}
        // Above the floating panel (z-index 9989), like the usage ring's popup.
        sx={{ zIndex: 100000 }}
        slotProps={{
          paper: { sx: { borderRadius: "14px", width: 300, maxWidth: "calc(100vw - 32px)", mt: -1, boxShadow: "0 12px 40px rgba(7, 21, 34, 0.16)" } },
          list: { "aria-label": strings.ask_mode, sx: { py: 0.75, px: 0.75 } },
        }}
      >
        <Typography variant="body2" color="text.secondary" component="li" role="presentation" sx={{ px: 1.25, pt: 0.5, pb: 0.75 }}>
          {strings.ask_mode}
        </Typography>
        {options.map((option) => {
          const selected = state.mode === option;
          return (
            <MenuItem
              key={option}
              role="menuitemradio"
              aria-checked={selected}
              selected={selected}
              disabled={mode.saving}
              onClick={() => pick(option)}
              // No outer margin: a click anywhere on the row, its edges too, picks it (run 3: a click on the left
              // edge of "Auto" landed in the margin and didn't switch). The list's padding keeps the inset look.
              sx={{ alignItems: "flex-start", gap: 1, py: 1, borderRadius: "10px", whiteSpace: "normal" }}
            >
              <Box sx={{ width: 18, flexShrink: 0, pt: "1px" }}>{selected && <CheckRoundedIcon sx={{ fontSize: 18, color: "primary.main" }} />}</Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: option === "bypass" ? "warning.dark" : "text.primary" }}>
                  {strings.ask_mode_options[option].label}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ lineHeight: 1.45 }}>
                  {strings.ask_mode_options[option].help}
                </Typography>
              </Box>
            </MenuItem>
          );
        })}
        {(waiting && state.note) || mode.error ? (
          <Typography
            variant="caption"
            component="li"
            role="presentation"
            sx={{ display: "block", mx: 0.75, mt: 0.75, mb: 0.5, px: 1.25, py: 1, borderRadius: "10px", lineHeight: 1.5, ...(mode.error ? { color: "error.main" } : { bgcolor: WARN_BG, color: "warning.dark" }) }}
          >
            {mode.error ? strings.ask_mode_error : state.note}
          </Typography>
        ) : (
          <Typography variant="caption" color="text.secondary" component="li" role="presentation" sx={{ display: "block", px: 1.25, pt: 0.5 }}>
            {strings.ask_mode_saved}
          </Typography>
        )}
      </Menu>
      <DialogBlur title={strings.ask_mode_bypass_confirm_title} open={confirmBypass} onClose={() => setConfirmBypass(false)} closeLabel={strings.ask_dialog_close} maxWidth="xs">
        <Typography variant="body2" color="text.secondary" component="p">
          {strings.ask_mode_bypass_confirm_text}
        </Typography>
        {/* The three cases that still ask, in one line, so nobody expects it to skip literally everything (CEO). */}
        <Typography variant="body2" component="p" sx={{ mt: 1.5, fontWeight: 600 }}>
          {strings.ask_mode_bypass_still_asks}
        </Typography>
        <Typography variant="caption" component="p" sx={{ mt: 1.5, px: 1.25, py: 1, borderRadius: "10px", bgcolor: WARN_BG, color: "warning.dark", lineHeight: 1.5 }}>
          {strings.ask_mode_bypass_trust}
        </Typography>
        <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 2.5 }}>
          <Button onClick={() => setConfirmBypass(false)}>{strings.ask_cancel}</Button>
          <Button
            variant="contained"
            color="warning"
            disableElevation
            onClick={() => {
              setConfirmBypass(false);
              mode.change("bypass", true);
            }}
          >
            {strings.ask_mode_bypass_confirm}
          </Button>
        </Stack>
      </DialogBlur>
    </>
  );
}
