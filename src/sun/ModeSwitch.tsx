import BrightnessAutoIcon from "@mui/icons-material/BrightnessAutoOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import DarkModeIcon from "@mui/icons-material/DarkModeOutlined";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import LightModeIcon from "@mui/icons-material/LightModeOutlined";
import { ButtonBase, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from "@mui/material";
import { useId, useState } from "react";
import { LiquidGlass } from "./glass";
import { setSunMode, useSun, type SunMode } from "./sun";
import { surface, tokens } from "./tokens";

const MODES = [
  { mode: "auto", name: "Auto", hint: "Follows the sun", Icon: BrightnessAutoIcon },
  { mode: "light", name: "Light", hint: "Morning sun", Icon: LightModeIcon },
  { mode: "dark", name: "Dark", hint: "Moonlit night", Icon: DarkModeIcon },
] as const;

/**
 * Auto, Light or Dark: the colours of the hub, in this browser only. One small button with the icon of the choice,
 * and a menu. The button is glass, the menu is solid.
 */
export default function ModeSwitch() {
  const { mode } = useSun();
  const [button, setButton] = useState<HTMLElement | null>(null);
  const id = useId();
  const open = Boolean(button);
  const chosen = MODES.find((item) => item.mode === mode) ?? MODES[0];

  const choose = (next: SunMode) => {
    setSunMode(next);
    setButton(null);
  };

  return (
    <>
      <LiquidGlass style={{ borderRadius: 8 }}>
        <Tooltip title={open ? "" : `Colours: ${chosen.name}`}>
          <ButtonBase
            aria-label={`Colours: ${chosen.name}`}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={(event) => setButton(event.currentTarget)}
            sx={{ borderRadius: 2, color: "text.primary", height: 40, pl: 1, pr: 0.5, "&.Mui-focusVisible": { outline: `2px solid ${tokens.color.accent}`, outlineOffset: 2 } }}
          >
            <chosen.Icon />
            <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />
          </ButtonBase>
        </Tooltip>
      </LiquidGlass>
      <Menu
        id={id}
        anchorEl={button}
        open={open}
        onClose={() => setButton(null)}
        // The page behind it doesn't jump when the scrollbar would go.
        disableScrollLock
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        // Above wp-admin's own bars, like the dialogs.
        sx={{ zIndex: 10001 }}
        slotProps={{
          list: { "aria-label": "Colours", dense: true },
          paper: { sx: { ...surface, borderRadius: 2, color: "text.primary", minWidth: 190, mt: 0.75 } },
        }}
      >
        {MODES.map(({ mode: value, name, hint, Icon }) => (
          <MenuItem key={value} role="menuitemradio" aria-checked={value === mode} selected={value === mode} onClick={() => choose(value)} sx={{ minHeight: 44 }}>
            <ListItemIcon sx={{ color: "inherit" }}>
              <Icon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary={name} secondary={hint} slotProps={{ primary: { sx: { fontSize: 14, fontWeight: 600 } }, secondary: { sx: { fontSize: 12.5 } } }} sx={{ my: 0 }} />
            {value === mode && <CheckRoundedIcon aria-hidden sx={{ color: "primary.main", fontSize: 18, ml: 1.5 }} />}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
