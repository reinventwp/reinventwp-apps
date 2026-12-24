import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import { Box, Button, Chip, Link, Stack, Typography } from "@mui/material";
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
  const activating = app.state === "inactive" && action?.href === app.activate_url;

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
        {app.category && <Chip label={app.category} size="small" variant="outlined" sx={{ mt: 0.75 }} />}
      </Box>

      <Typography data-card-content variant="body2" sx={{ flexGrow: 1, color: quietText }}>
        {app.description}
      </Typography>

      {(action || app.coming_soon || app.deactivate_url) && (
        <Stack data-card-content direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
          {app.coming_soon && (
            <Button variant="outlined" disabled>
              {strings.coming_soon}
            </Button>
          )}
          {action && !action.external && (
            <Button
              variant={action.variant}
              disableElevation
              href={action.href}
              onClick={activating ? runSwitch("activate", action.href) : undefined}
              disabled={busy !== null}
              startIcon={action.install ? <DownloadRoundedIcon /> : undefined}
            >
              {busy === "activate" ? strings.activating : action.label}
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
          {/* Active apps: a quiet Deactivate next to Open; it runs in the background and the card shows Activate again. */}
          {app.deactivate_url && (
            <Button
              size="small"
              color="inherit"
              href={app.deactivate_url}
              onClick={runSwitch("deactivate", app.deactivate_url)}
              disabled={busy !== null}
              sx={{ color: quietText, ml: "auto", "&:hover": { color: "text.primary" } }}
            >
              {busy === "deactivate" ? strings.deactivating : strings.deactivate}
            </Button>
          )}
        </Stack>
      )}
    </Box>
  );

  return Background ? <ThemeProvider theme={hubThemes.light}>{card}</ThemeProvider> : card;
}
