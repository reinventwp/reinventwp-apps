import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PowerSettingsNewRoundedIcon from "@mui/icons-material/PowerSettingsNewRounded";
import { Box, Button, CircularProgress, IconButton, Link, Stack, Tooltip, Typography } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { useContext, useState, type ComponentType, type MouseEvent } from "react";
import hubApps from "./apps";
import { switchApp, UpdateAppContext } from "./appSwitch";
import FluidFill from "./bot/FluidFill";
import { SoulBackdrop } from "./bot/SoulIntro";
import appStories from "./story";
import { hubThemes } from "./sun/theme";
import { alwaysLight, surface } from "./sun/tokens";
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

/** The description and the buttons trade places softly. */
const FADE = { transition: "opacity 0.15s ease", "@media (prefers-reduced-motion: reduce)": { transition: "none" } } as const;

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
        transition: "border-color 0.2s ease",
        "&:hover": { borderColor: "primary.main" },
        // Under the pointer or the keyboard the buttons take the description's place, so the card needs no room for them
        // (operator, 2 Jan 2027). A touch screen has no pointer: there they stand below the description.
        ...(power && {
          "@media (hover: hover)": {
            "& > [data-card-swap]": { display: "grid" },
            "& > [data-card-swap] > *": { gridArea: "1 / 1" },
            ...(busy
              ? { "& [data-card-text]": { opacity: 0 } }
              : {
                  "&:hover [data-card-text], &:has(:focus-visible) [data-card-text]": { opacity: 0 },
                  "&:not(:hover):not(:has(:focus-visible)) [data-card-footer]": { opacity: 0 },
                }),
          },
        }),
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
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

      <Box data-card-content>
        <Typography variant="h6" component="h3" sx={{ lineHeight: 1.3 }}>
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
      </Box>

      <Box data-card-content data-card-swap sx={{ display: "flex", flexDirection: "column", flexGrow: 1, gap: 2 }}>
        <Typography data-card-text variant="body2" sx={{ flexGrow: 1, color: quietText, ...FADE }}>
          {app.description}
        </Typography>

        {(action || app.coming_soon || power) && (
          <Stack
            data-card-footer
            direction="row"
            spacing={1}
            alignItems="center"
            useFlexGap
            flexWrap="wrap"
            sx={FADE}
          >
            {app.coming_soon && (
              <Button variant="outlined" disabled>
                {strings.coming_soon}
              </Button>
            )}
            {/* An app that is on: an arrow that opens it (operator, 2 Jan 2027). */}
            {opens && (
              <Tooltip title={strings.open}>
                <IconButton
                  aria-label={`${strings.open} ${app.name}`}
                  href={action.href}
                  // No fill; the arrow lines up with the text above it. wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
                  sx={{ borderRadius: 2, color: "inherit", ml: -1, "&:hover, &:focus": { color: "inherit" } }}
                >
                  <ArrowForwardRoundedIcon />
                </IconButton>
              </Tooltip>
            )}
            {action && !action.external && !opens && !power && (
              <Button
                variant={action.variant}
                disableElevation
                href={action.href}
                startIcon={action.install ? <DownloadRoundedIcon /> : undefined}
              >
                {action.label}
              </Button>
            )}
            {/* Not on WordPress.org yet: a link to the plugin's page on reinventwp.com, which offers the zip; the hub never downloads or installs it. */}
            {action?.external && (
              <Button
                variant={action.variant}
                disableElevation
                href={action.href}
                target="_blank"
                rel="noopener noreferrer"
                endIcon={<OpenInNewRoundedIcon />}
              >
                {action.label}
              </Button>
            )}
            {/* On or off: one power button in one place, green while the app is on, grey while it is off. It switches in the background. */}
            {power && (
              <Tooltip title={busy ? power.working : power.label}>
                <IconButton
                  aria-label={`${power.label} ${app.name}`}
                  aria-busy={busy !== null}
                  href={power.url}
                  onClick={runSwitch(power.kind, power.url)}
                  sx={{ borderRadius: 2, ml: "auto", mr: -1, "&, &:hover, &:focus": { color: power.kind === "deactivate" ? "success.main" : "text.disabled" } }}
                >
                  {busy ? <CircularProgress color="inherit" size={22} /> : <PowerSettingsNewRoundedIcon />}
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        )}
      </Box>
    </Box>
  );

  return Background ? <ThemeProvider theme={hubThemes.light}>{card}</ThemeProvider> : card;
}
