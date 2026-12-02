import MovieOutlinedIcon from "@mui/icons-material/MovieOutlined";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { Box, Chip, CircularProgress, IconButton, Link, Stack, type Theme, Tooltip, Typography, useMediaQuery } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppCard from "./AppCard";
import SuitePassBadge from "./SuitePassBadge";
import { announceApp, UpdateAppContext } from "./appSwitch";
import Intro from "./Intro";
import Receptionist, { hasAssistant } from "./Receptionist";
import Summary from "./Summary";
import SuitePassCard from "./suite/SuitePassCard";
import hubApps from "./apps";
import strings from "./strings";
import theme, { NEUTRAL_BORDER, sectionSurface } from "./theme";
import type { HubApp, HubData } from "./types";
import { browser, introWords, isReturning, playsIntro, rememberIntro } from "./welcome";

/** Every Reinvent WP plugin, on reinventwp.com. */
const CATALOG_URL = "https://reinventwp.com/plugins";

/** wp-admin's bar, as a CSS length. */
const ADMIN_BAR = "var(--wp-admin--admin-bar--height, 32px)";
/** Room a heading keeps above it when the page scrolls to it. */
const SCROLL_MARGIN = `calc(${ADMIN_BAR} + 20px)`;

function CardGrid({ apps }: { apps: HubApp[] }) {
  return (
    <Box
      sx={{
        display: "grid",
        gap: 2,
        // Columns follow the space the page has, not the window: the assistant panel narrows the
        // page, so cards drop from three columns to two instead of squeezing.
        gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))",
      }}
    >
      {apps.map((app) => (
        <AppCard key={app.slug} app={app} />
      ))}
    </Box>
  );
}

function SectionTitle({ id, title, intro }: { id: string; title: string; intro: string }) {
  return (
    <Box sx={{ mb: 2 }}>
      <Typography id={id} variant="h6" component="h2" sx={{ scrollMarginTop: SCROLL_MARGIN }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {intro}
      </Typography>
    </Box>
  );
}

/** The catalog's "Must have" apps: Install for the ones the site doesn't have, Open or Activate for the ones it has. */
function MustHave({ apps }: { apps: HubApp[] }) {
  if (!apps.length) return null;
  return (
    <Box component="section" aria-labelledby="rwp-must-have">
      <SectionTitle id="rwp-must-have" title={strings.must_have} intro={strings.must_have_intro} />
      <CardGrid apps={apps} />
    </Box>
  );
}

/** Chips that filter a list of apps by category: each category with its count, then "All" last. */
function CategoryChips({ apps, category, onChange }: { apps: HubApp[]; category: string; onChange: (category: string) => void }) {
  return (
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
      {hubApps.chips(apps, strings.all).map((chip) => (
        <Chip
          key={chip.value || "all"}
          label={`${chip.label}  ${chip.count}`}
          clickable
          color={category === chip.value ? "primary" : "default"}
          variant={category === chip.value ? "filled" : "outlined"}
          onClick={() => onChange(chip.value)}
          aria-pressed={category === chip.value}
          sx={{ fontWeight: 600, whiteSpace: "pre" }}
        />
      ))}
    </Stack>
  );
}

/** The apps the site already has, as the same cards, with Open or Activate; from 4 apps on, with category chips. */
function YourApps({ apps }: { apps: HubApp[] }) {
  // Null until the user picks a chip: the first category is on by default.
  const [picked, setPicked] = useState<string | null>(null);
  if (!apps.length) return null;
  const active = apps.filter((app) => app.state === "active").length;
  const categorized = hubApps.categorized(apps);
  const category = hubApps.selectedCategory(hubApps.chips(apps, strings.all), picked);
  return (
    <Box component="section" aria-labelledby="rwp-your-apps">
      <Stack direction="row" spacing={1.5} alignItems="baseline" sx={{ mb: 2 }}>
        <Typography id="rwp-your-apps" variant="h6" component="h2" sx={{ scrollMarginTop: SCROLL_MARGIN }}>
          {strings.your_apps}
        </Typography>
        <Typography variant="body2" sx={{ color: "success.main", fontWeight: 600 }}>
          {strings.your_apps_active.replace("%d", String(active))}
        </Typography>
      </Stack>
      {categorized && <CategoryChips apps={apps} category={category} onChange={setPicked} />}
      <CardGrid apps={categorized ? hubApps.inCategory(apps, category) : apps} />
    </Box>
  );
}

/** The other apps the site doesn't have, with chips that filter them by category. */
function MoreApps({ apps }: { apps: HubApp[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  if (!apps.length) return null;
  const chips = hubApps.chips(apps, strings.all);
  // One category only: no chips, every app shows.
  const filtered = chips.length > 2;
  const category = hubApps.selectedCategory(chips, picked);
  return (
    <Box component="section" aria-labelledby="rwp-more-apps">
      <SectionTitle id="rwp-more-apps" title={strings.more_apps} intro={strings.more_apps_intro} />
      {filtered && <CategoryChips apps={apps} category={category} onChange={setPicked} />}
      <CardGrid apps={filtered ? hubApps.inCategory(apps, category) : apps} />
    </Box>
  );
}

/** Whether wp-admin printed anything visible (other plugins' notices) above this page. */
function useNoticesAbove(): boolean {
  const [above, setAbove] = useState(false);
  useEffect(() => {
    let node = document.getElementById("reinventwp-apps-root")?.previousElementSibling;
    while (node) {
      if (node instanceof HTMLElement && node.offsetHeight > 0) {
        setAbove(true);
        return;
      }
      node = node.previousElementSibling;
    }
  }, []);
  return above;
}

/** The front desk is never shorter than this, even when what is above it leaves less room. */
const DESK_MIN_HEIGHT = 440;
/** The gap the front desk keeps to the window's bottom, and to wp-admin's bar once it sticks. */
const DESK_GAP = 20;

/**
 * The second column: it sticks under wp-admin's bar while the lists scroll, and its bottom edge stays on screen
 * from the first moment. Its height is the room between its top and the window's bottom, so when a promo above
 * pushes it down it starts shorter and grows as the page scrolls, and the chat's field is never below the fold.
 * Stacked (narrow windows) it is a block of a fixed height between the summary and the lists.
 */
function DeskColumn({ entrance, children }: { entrance: boolean; children: ReactNode }) {
  const wide = useMediaQuery((current: Theme) => current.breakpoints.up("lg"));
  const column = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = column.current;
    if (!element) return undefined;
    if (!wide) {
      element.style.removeProperty("height");
      return undefined;
    }
    let frame = 0;
    const fit = () => {
      frame = 0;
      const room = window.innerHeight - Math.max(element.getBoundingClientRect().top, 0) - DESK_GAP;
      element.style.height = `${Math.max(DESK_MIN_HEIGHT, Math.round(room))}px`;
    };
    const ask = () => {
      frame ||= window.requestAnimationFrame(fit);
    };
    fit();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    // What sits above (the promo, the summary) can change height after load.
    const above = new ResizeObserver(ask);
    if (element.parentElement) above.observe(element.parentElement);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      above.disconnect();
    };
  }, [wide]);

  return (
    <Box
      animate={entrance ? { opacity: 1, x: 0 } : undefined}
      component={motion.div}
      initial={entrance ? { opacity: 0, x: 36 } : false}
      ref={column}
      sx={{
        gridArea: "desk",
        height: "min(74vh, 620px)",
        position: { lg: "sticky" },
        top: { lg: `calc(${ADMIN_BAR} + ${DESK_GAP}px)` },
      }}
      transition={{ delay: 0.3, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Box>
  );
}

/**
 * The "Reinvent WP Apps" page, in two acts like a game: the intro (the 3D story with a welcome over it), then the
 * dashboard, one sharp section panel (reinventwp.com design system). The dashboard has the title, the Suite Pass
 * offer (sites without a paid licence only), and two columns: the summary and the app lists (the "Must have" apps,
 * the rest of the catalog with category chips, the site's own apps), and beside them the front desk, the assistant
 * drawn into the page. The intro plays once per browser tab (welcome.ts).
 */
export default function App({ data }: { data: HubData }) {
  // Activate and Deactivate change a card in place (appSwitch.ts).
  const [apps, setApps] = useState(data.apps);
  const updateApp = useCallback((app: HubApp) => {
    setApps((current) => current.map((item) => (item.slug === app.slug ? app : item)));
    announceApp(app);
  }, []);
  const { installed, mustHave, more } = hubApps.sections(apps);
  const showSuite = data.show_suite !== false;
  const [refreshing, setRefreshing] = useState(false);
  const noticesAbove = useNoticesAbove();
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<"intro" | "dashboard">(() => (playsIntro(window.location.search, browser.session()) ? "intro" : "dashboard"));
  /** The dashboard was reached through the intro on this load, so it makes an entrance. */
  const [arrived, setArrived] = useState(false);
  // Read once: leaving the intro marks the browser as returning.
  const words = useMemo(() => introWords(data, data.apps, isReturning(browser.local())), [data]);
  const withDesk = hasAssistant();

  // After a refresh or an asked-for intro, drop the parameters from the address bar so reloading doesn't repeat them.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("refresh") !== "1" && url.searchParams.get("intro") !== "1") return;
    ["refresh", "_wpnonce", "intro"].forEach((name) => url.searchParams.delete(name));
    window.history.replaceState(null, "", url);
  }, []);

  const enterDashboard = useCallback(() => {
    rememberIntro(browser.session(), browser.local());
    window.scrollTo(0, 0);
    setArrived(true);
    setStage("dashboard");
  }, []);

  const rise = (delay: number) =>
    arrived && !reduce
      ? { animate: { opacity: 1, y: 0 }, initial: { opacity: 0, y: 26 }, transition: { delay, duration: 0.55, ease: [0.22, 1, 0.36, 1] as const } }
      : {};

  if (stage === "intro") {
    return (
      <ThemeProvider theme={theme}>
        <Box sx={{ color: "text.primary", fontFamily: theme.typography.fontFamily, mr: { xs: 1.25, sm: 2.5 }, my: 2.5 }}>
          <Intro flush={!noticesAbove} onDone={enterDashboard} words={words} />
        </Box>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <Box
        sx={{
          color: "text.primary",
          fontFamily: theme.typography.fontFamily,
          mr: { xs: 1.25, sm: 2.5 },
          my: 2.5,
        }}
      >
        <Box
          component="main"
          sx={{
            ...sectionSurface,
            boxSizing: "border-box",
            p: { xs: 2.5, md: 3, xl: 5 },
            // Fill the screen down to wp-admin's footer area (20px margin + its 85px), which also
            // leaves room for the bot's "Describe a problem…" field pinned to the bottom (bot.js).
            minHeight: `calc(100vh - ${ADMIN_BAR} - 105px)`,
          }}
        >
          <Stack {...rise(0)} component={motion.div} direction="row" spacing={2} alignItems="flex-start" justifyContent="space-between">
            <Stack direction="row" alignItems="center" spacing={1.5} useFlexGap flexWrap="wrap" sx={{ mb: "0.35em" }}>
              <Typography variant="h5" component="h1" color="primary" sx={{ fontWeight: 700 }}>
                <Tooltip title={strings.catalog_hint} placement="right">
                  <Link
                    href={hubApps.siteLink(CATALOG_URL, "apps_hub", "all_plugins")}
                    target="_blank"
                    rel="noopener"
                    color="inherit"
                    underline="hover"
                    // wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
                    sx={{ "&:hover, &:focus": { color: "primary.main" } }}
                  >
                    {strings.title}
                  </Link>
                </Tooltip>
              </Typography>
              {data.suite_pass && <SuitePassBadge pass={data.suite_pass} />}
            </Stack>
            <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
              <Tooltip title={strings.intro_replay}>
                <IconButton
                  aria-label={strings.intro_replay}
                  onClick={() => {
                    setArrived(false);
                    setStage("intro");
                  }}
                  sx={{ border: NEUTRAL_BORDER, borderRadius: 2, color: "primary.main" }}
                >
                  <MovieOutlinedIcon />
                </IconButton>
              </Tooltip>
              <Tooltip title={strings.refresh_hint}>
                <IconButton
                  aria-label={strings.refresh_hint}
                  href={data.refresh_url}
                  onClick={() => setRefreshing(true)}
                  disabled={refreshing}
                  sx={{ border: NEUTRAL_BORDER, borderRadius: 2, color: "primary.main" }}
                >
                  {refreshing ? <CircularProgress size={22} /> : <RefreshRoundedIcon />}
                </IconButton>
              </Tooltip>
            </Stack>
          </Stack>

          {showSuite && (
            <Box {...rise(0.08)} component={motion.div} sx={{ mt: 3 }}>
              <SuitePassCard />
            </Box>
          )}

          {/*
            Two columns from a wide window on: the summary and the app lists, and the front desk beside them, which
            stays on screen while the lists scroll. Narrower, they stack: summary, front desk, lists.
          */}
          <Box
            sx={{
              alignItems: "start",
              columnGap: 3,
              display: "grid",
              gridTemplateAreas: { xs: '"summary" "desk" "lists"', lg: withDesk ? '"summary desk" "lists desk"' : '"summary" "lists"' },
              gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: withDesk ? "minmax(0, 1fr) clamp(340px, 30%, 420px)" : "minmax(0, 1fr)" },
              gridTemplateRows: { lg: "auto 1fr" },
              mt: 3,
              rowGap: 4,
            }}
          >
            <Box {...rise(0.16)} component={motion.div} sx={{ gridArea: "summary" }}>
              <Summary apps={apps} data={data} />
            </Box>
            {withDesk && (
              <DeskColumn entrance={arrived && !reduce}>
                <Receptionist />
              </DeskColumn>
            )}
            <Stack {...rise(0.24)} component={motion.div} spacing={5} sx={{ gridArea: "lists", minWidth: 0 }}>
              <UpdateAppContext.Provider value={updateApp}>
                <MustHave apps={mustHave} />
                <MoreApps apps={more} />
                <YourApps apps={installed} />
              </UpdateAppContext.Provider>
            </Stack>
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
