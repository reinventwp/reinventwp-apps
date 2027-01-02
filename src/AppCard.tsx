import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PowerSettingsNewRoundedIcon from "@mui/icons-material/PowerSettingsNewRounded";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import { Box, Button, CircularProgress, IconButton, Link, Stack, Tooltip, Typography } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { useInView } from "framer-motion";
import { memo, useContext, useLayoutEffect, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";
import hubApps from "./apps";
import { switchApp, UpdateAppContext } from "./appSwitch";
import FluidFill from "./bot/FluidFill";
import { SoulBackdrop } from "./bot/SoulIntro";
import Carousel from "./shots/Carousel";
import appStories from "./story";
import { STORY_HEIGHT } from "./story/StoryFrame";
import { hubThemes } from "./sun/theme";
import { alwaysLight, RAISED, surface, tokens } from "./sun/tokens";
import strings from "./strings";
import type { HubApp } from "./types";

interface AppCardProps {
  app: HubApp;
}

/** Extra height of a card's canvas, for a row that a taller neighbour stretches. */
const SPARE = 48;
/** How far a card grows up into the gap above it under the pointer (STORY_GROWN). */
const RISE = 24;

/**
 * A canvas goes blank for a moment each time its size changes. This keeps a card's canvas at one height, tall enough for
 * the grown card too, while the card grows and shrinks around it.
 */
function SteadyHeight({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const card = box.current?.parentElement;
    if (!card) return undefined;
    let width = 0;
    const measure = () => {
      if (!card.offsetWidth || card.offsetWidth === width) return;
      width = card.offsetWidth;
      setHeight(card.offsetHeight + RISE + SPARE);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, []);
  return (
    <Box ref={box} sx={{ bottom: 0, height: height ?? "100%", left: 0, position: "absolute", right: 0 }}>
      {children}
    </Box>
  );
}

/** The layer behind a flagship card's content. Out of view its moving parts stand still. */
function Scenery({ children }: { children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const inView = useInView(layer);
  return (
    <Box
      aria-hidden
      ref={layer}
      sx={{
        borderRadius: "inherit",
        inset: 0,
        pointerEvents: "none",
        position: "absolute",
        zIndex: 0,
        ...(!inView && { "& *, & *::before, & *::after": { animationPlayState: "paused !important" } }),
      }}
    >
      {children}
    </Box>
  );
}

/**
 * The two flagship cards stand out from the rest (operator, 12-05): Text to Speech sits on the fluid gradient (clear,
 * with a light veil only, operator 12-05) and AI Agent on its welcome scene (lights, sparks, DNA). Both scenes are
 * bright, so these cards keep the light set of colours after dark.
 */
const CARD_BACKGROUND: Partial<Record<string, ComponentType>> = {
  "natural-text-to-speech": () => (
    <SteadyHeight>
      <FluidFill fluid={{ surfaceOpacity: 0.12, movementSpeed: 0.8 }} sx={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {null}
      </FluidFill>
    </SteadyHeight>
  ),
  "ai-agent": () => <SoulBackdrop />,
};

/** Cards whose background is strong colour: their grey text goes near-black so it stays readable on it. */
const ON_COLOUR = new Set(["natural-text-to-speech"]);

/**
 * Under the pointer the story grows to the card's width, so its small texts can be read (operator, 2 Jan 2027). It takes
 * the card's own padding and grows the card up into the gap above it (App.tsx leaves that room), so the name, the
 * buttons and the description stay where they are and no other card moves: RISE + TOP + BOTTOM is what the scene gains.
 */
const TOP = 18;
const BOTTOM = 12;
const STORY_BIG = {
  "& [data-story-scene]": { height: STORY_HEIGHT + RISE + TOP + BOTTOM },
  "& [data-story-caption]": { fontSize: 15 },
} as const;
const STORY_GROWN = { mt: `-${RISE}px`, pt: `${24 - TOP}px`, "& > [data-card-story]": { mb: `${8 - BOTTOM}px` }, ...STORY_BIG } as const;
const GROW = "0.3s cubic-bezier(0.22, 1, 0.36, 1) 0.06s";
const STORY_MOTION = {
  transition: `margin ${GROW}, padding ${GROW}, box-shadow ${GROW}`,
  "& > [data-card-story]": { transition: `margin ${GROW}` },
  "& [data-story-scene]": { transition: `height ${GROW}` },
  "& [data-story-caption]": { transition: `font-size ${GROW}` },
} as const;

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
/** Memoized below: a list that changes around a card doesn't make the card draw itself again. */
function AppCard({ app }: AppCardProps) {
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
        ...(Story && {
          "@media (prefers-reduced-motion: no-preference)": STORY_MOTION,
          // No pointer to grow it with: big from the start.
          "@media (hover: none)": STORY_BIG,
        }),
        // The line under the name, and the settings and power icons beside it, show under the pointer or the keyboard (operator, 2 Jan 2027).
        // A touch screen has no pointer: there they always show.
        "@media (hover: hover)": {
          "&:hover, &:has(:focus-visible)": { boxShadow: RAISED, ...(Story && STORY_GROWN) },
          ...(!busy && {
            "&:not(:hover):not(:has(:focus-visible)) [data-card-switch]": { opacity: 0 },
            "&:not(:hover):not(:has(:focus-visible)) [data-card-shots-arrow]": { opacity: 0 },
            "&:not(:hover):not(:has(:focus-visible)) h3 a": { textDecorationColor: "transparent" },
          }),
        },
        // A flagship card's background sits behind everything else in the card.
        ...(Background && { ...alwaysLight, backgroundColor: "#FFFFFF", backgroundImage: "none", position: "relative", overflow: "hidden", isolation: "isolate", "& > [data-card-content]": { position: "relative", zIndex: 1 } }),
      }}
    >
      {Background && (
        <Scenery>
          <Background />
        </Scenery>
      )}
      {Story && (
        <Box data-card-content data-card-story sx={{ mx: -1, mb: 1 }}>
          {/* The story first, then the app's screenshots (shots/Carousel.tsx). */}
          <Carousel name={app.name} slug={app.slug}>
            <Story />
          </Carousel>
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
              // wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
              sx={{ textUnderlineOffset: "0.18em", textDecorationThickness: "1px", "&, &:hover, &:focus": { color: "inherit" } }}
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
                  sx={{ "&, &:hover, &:focus": { borderRadius: "50%", color: "inherit" } }}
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
                sx={{ "&, &:hover, &:focus": { borderRadius: "50%", color: power.kind === "deactivate" ? "success.main" : "text.disabled" } }}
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

export default memo(AppCard);
