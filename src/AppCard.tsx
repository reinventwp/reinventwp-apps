import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PowerSettingsNewRoundedIcon from "@mui/icons-material/PowerSettingsNewRounded";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import { Box, Button, CircularProgress, IconButton, Link, Stack, Tooltip, Typography } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { useContext, useState, type ComponentType, type MouseEvent } from "react";
import hubApps from "./apps";
import { switchApp, UpdateAppContext } from "./appSwitch";
import FluidFill from "./bot/FluidFill";
import { SoulBackdrop } from "./bot/SoulIntro";
import appStories from "./story";
import { hubThemes } from "./sun/theme";
import { alwaysLight, surface, tokens } from "./sun/tokens";
import strings from "./strings";
import type { HubApp } from "./types";

interface AppCardProps {
  app: HubApp;
}

/**
 * The two flagship cards stand out from the rest (operator, 12-05): Text to Speech sits on the fluid gradient (clear,
 * with a light veil only, operator 12-05) and AI Agent on its welcome scene (lights, sparks, DNA). Both scenes are
 * bright, so these cards keep the light set of colours after dark.
 */
const CARD_BACKGROUND: Partial<Record<string, ComponentType>> = {
  "natural-text-to-speech": () => (
    <FluidFill fluid={{ surfaceOpacity: 0.12, movementSpeed: 0.8 }} sx={{ position: "absolute", inset: 0, borderRadius: "inherit", pointerEvents: "none" }}>
      {null}
    </FluidFill>
  ),
  "ai-agent": () => <SoulBackdrop />,
};

/** Cards whose background is strong colour: their grey text goes near-black so it stays readable on it. */
const ON_COLOUR = new Set(["natural-text-to-speech"]);

/**
 * Install, Get it and Coming soon: a soft grey pill without an outline, in the card's text colour (operator, 2 Jan 2027).
 * wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
 */
const PILL = {
  backgroundColor: tokens.color.track,
  borderRadius: 999,
  flexShrink: 0,
  fontWeight: 700,
  minWidth: 0,
  px: 1.5,
  "& .MuiButton-startIcon": { ml: -0.25, mr: 0.5 },
  "& .MuiButton-endIcon": { ml: 0.5, mr: -0.25 },
  "&, &:hover, &:focus, &:active": { color: "inherit" },
  "&:hover, &.Mui-focusVisible": { backgroundColor: `color-mix(in srgb, ${tokens.color.text} 15%, transparent)` },
  "&.Mui-disabled": { color: "text.secondary" },
  // High contrast modes drop soft fills: the edge comes back there.
  "@media (forced-colors: active), (prefers-contrast: more)": { border: "1px solid currentColor" },
} as const;

/** On a flagship card's picture the pill is see-through white, so its dark text stays readable. */
const PILL_ON_PICTURE = {
  ...PILL,
  backgroundColor: "rgba(255,255,255,0.5)",
  "&:hover, &.Mui-focusVisible": { backgroundColor: "rgba(255,255,255,0.7)" },
} as const;

/** One app, styled like the plugin cards on reinventwp.com/plugins. */
export default function AppCard({ app }: AppCardProps) {
  const action = hubApps.action(app);
  const updateApp = useContext(UpdateAppContext);
  const [busy, setBusy] = useState<"activate" | "deactivate" | null>(null);

  /** Activate and Deactivate run in the background and change this card; if that fails, the link runs as before. */
  const runSwitch = (kind: "activate" | "deactivate", url: string) => async (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || busy) return;
    event.preventDefault();
    setBusy(kind);
    const result = await switchApp(url);
    if (result && "app" in result) {
      updateApp(result.app);
      setBusy(null);
    } else {
      window.location.href = result?.reload ?? url;
    }
  };
  const opens = app.state === "active" && action !== null && !action.external;
  /** The power button: what a press does now. Null for an app the site doesn't have. */
  const power =
    app.state === "active" && app.deactivate_url
      ? ({ kind: "deactivate", label: strings.deactivate, url: app.deactivate_url, working: strings.deactivating } as const)
      : app.state === "inactive" && app.activate_url
        ? ({ kind: "activate", label: strings.activate, url: app.activate_url, working: strings.activating } as const)
        : null;

  const Story = appStories[app.slug];
  const Background = CARD_BACKGROUND[app.slug];
  const quietText = ON_COLOUR.has(app.slug) ? "#1E293B" : "text.secondary";

  const card = (
    <Box
      component="article"
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 2,
        p: 3,
        borderRadius: 2,
        ...surface,
        // The line under the name, and the settings and power icons beside it, show under the pointer or the keyboard (operator, 2 Jan 2027).
        // A touch screen has no pointer: there they always show.
        ...(!busy && {
          "@media (hover: hover)": {
            "&:not(:hover):not(:has(:focus-visible)) [data-card-switch]": { opacity: 0 },
            "&:not(:hover):not(:has(:focus-visible)) h3 a": { textDecorationColor: "transparent" },
          },
        }),
        // A flagship card's background sits behind everything else in the card.
        ...(Background && { ...alwaysLight, backgroundColor: "#FFFFFF", backgroundImage: "none", position: "relative", overflow: "hidden", isolation: "isolate", "& > [data-card-content]": { position: "relative", zIndex: 1 } }),
      }}
    >
      {Background && (
        <Box aria-hidden sx={{ position: "absolute", inset: 0, zIndex: 0, borderRadius: "inherit", pointerEvents: "none" }}>
          <Background />
        </Box>
      )}
      {Story && (
        <Box data-card-content sx={{ mx: -1, mb: 1 }}>
          <Story />
        </Box>
      )}

      {/* The name, and at the other end of its line what you can do with the app (operator, 2 Jan 2027). */}
      <Stack data-card-content direction="row" alignItems="center" justifyContent="space-between" spacing={0.75} sx={{ minHeight: 34 }}>
        <Typography variant="h6" component="h3" sx={{ lineHeight: 1.3, minWidth: 0 }}>
          {app.learn_url ? (
            <Link
              href={hubApps.siteLink(app.learn_url, "apps_hub", app.slug)}
              target="_blank"
              rel="noopener noreferrer"
              color="inherit"
              underline="always"
              sx={{ textUnderlineOffset: "0.18em", textDecorationThickness: "1px" }}
            >
              {app.name}
            </Link>
          ) : (
            app.name
          )}
        </Typography>
        {power && (
          <Stack data-card-switch direction="row" sx={{ flexShrink: 0, mr: -0.625, transition: "opacity 0.15s ease", "@media (prefers-reduced-motion: reduce)": { transition: "none" } }}>
            {opens && (
              <Tooltip title={strings.settings}>
                <IconButton
                  aria-label={`${app.name} ${strings.settings.toLowerCase()}`}
                  href={action.href}
                  size="small"
                  // wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
                  sx={{ borderRadius: 2, "&, &:hover, &:focus": { color: "inherit" } }}
                >
                  <SettingsOutlinedIcon />
                </IconButton>
              </Tooltip>
            )}
            {/* Green while the app is on, grey while it is off. It switches in the background. */}
            <Tooltip title={busy ? power.working : power.label}>
              <IconButton
                aria-label={`${power.label} ${app.name}`}
                aria-busy={busy !== null}
                href={power.url}
                onClick={runSwitch(power.kind, power.url)}
                size="small"
                sx={{ borderRadius: 2, "&, &:hover, &:focus": { color: power.kind === "deactivate" ? "success.main" : "text.disabled" } }}
              >
                {busy ? <CircularProgress color="inherit" size={24} /> : <PowerSettingsNewRoundedIcon />}
              </IconButton>
            </Tooltip>
          </Stack>
        )}
        {/* An app the site doesn't have: its button stands there too, always visible. */}
        {!power && app.coming_soon && (
          <Button variant="text" size="small" disabled sx={Background ? PILL_ON_PICTURE : PILL}>
            {strings.coming_soon}
          </Button>
        )}
        {/* "Get it", not on WordPress.org yet: a link to the plugin's page on reinventwp.com, which offers the zip; the hub never downloads or installs it. */}
        {!power && action && (
          <Button
            variant="text"
            color="inherit"
            size="small"
            href={action.href}
            aria-label={`${action.label}: ${app.name}`}
            startIcon={action.install ? <DownloadRoundedIcon /> : undefined}
            {...(action.external && { target: "_blank", rel: "noopener noreferrer", endIcon: <OpenInNewRoundedIcon /> })}
            sx={Background ? PILL_ON_PICTURE : PILL}
          >
            {action.label}
          </Button>
        )}
      </Stack>

      <Typography data-card-content variant="body2" sx={{ flexGrow: 1, color: quietText }}>
        {app.description}
      </Typography>
    </Box>
  );

  return Background ? <ThemeProvider theme={hubThemes.light}>{card}</ThemeProvider> : card;
}
