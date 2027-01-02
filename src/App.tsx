import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import { Box, Chip, GlobalStyles, IconButton, InputBase, Link, Stack, Tooltip, Typography } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import visuallyHidden from "@mui/utils/visuallyHidden";
import { motion, useReducedMotion } from "framer-motion";
import { type MouseEvent, type ReactNode, startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import AppCard from "./AppCard";
import SuitePassBadge from "./SuitePassBadge";
import { announceApp, UpdateAppContext } from "./appSwitch";
import { categoryLook } from "./categoryLook";
import { refreshApps } from "./refreshApps";
import { useSmoothList } from "./useSmoothList";
import Intro from "./Intro";
import Receptionist, { hasAssistant } from "./Receptionist";
import Summary from "./Summary";
import SuitePassCard from "./suite/SuitePassCard";
import { suiteVariables } from "./suite/suiteTone";
import hubApps from "./apps";
import strings from "./strings";
import ModeSwitch from "./sun/ModeSwitch";
import Sky from "./sun/Sky";
import { useSun } from "./sun/sun";
import { hubThemes } from "./sun/theme";
import { colorVariables, pageStyles, tokens, windowSurface } from "./sun/tokens";
import theme from "./theme";
import type { HubApp, HubData } from "./types";
import { browser, playsIntro, rememberIntro } from "./welcome";

/** The colours of both sets, and the page around the hub: the sky instead of wp-admin's grey, on this page only. */
const LIGHT = <GlobalStyles styles={[colorVariables, suiteVariables, pageStyles]} />;

/** Reinvent WP's home page, behind "by Reinvent WP". */
const SITE_URL = "https://reinventwp.com/";

/** wp-admin's bar, as a CSS length. */
const ADMIN_BAR = "var(--wp-admin--admin-bar--height, 32px)";
/** Room a heading keeps above it when the page scrolls to it. */
const SCROLL_MARGIN = `calc(${ADMIN_BAR} + 20px)`;

/**
 * The cards; another list fades in softly (useSmoothList.ts). `waiting` are cards that are built but hidden: building a card
 * takes a moment, so a chip only has to show them.
 */
/**
 * A waiting card stands far above the page at a card's width, not `display: none`: a card with a canvas would draw its
 * picture anew each time it came back, and out of view its story stands still.
 */
const SHELVED = { left: 0, pointerEvents: "none", position: "absolute", top: -99999, visibility: "hidden", width: "var(--rwphub-card-width, 360px)" } as const;

function CardGrid({ apps, waiting = [] }: { apps: HubApp[]; waiting?: HubApp[] }) {
  const { box, shown } = useSmoothList(apps.map((app) => app.slug));
  const bySlug = new Map([...waiting, ...apps].map((app) => [app.slug, app]));
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return undefined;
    const measure = () => {
      const width = element.querySelector<HTMLElement>(":scope > [data-shown]")?.offsetWidth;
      if (width) element.style.setProperty("--rwphub-card-width", `${width}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    // The margin: room for a card in the first row to grow up into (AppCard.tsx).
    <Box ref={box} sx={{ mt: 4 }}>
      <Box
        ref={grid}
        sx={{
          display: "grid",
          gap: 6,
          position: "relative",
          // Columns follow the space the page has, not the window: the assistant panel narrows the
          // page, so cards drop from three columns to two instead of squeezing.
          gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))",
        }}
      >
        {/* Always in the same order in the page, so a card is never taken out and put back: it only shows or hides. */}
        {[...bySlug.values()].map((app) => {
          const on = shown.includes(app.slug);
          return (
            <div key={app.slug} data-shown={on ? "" : undefined} style={{ display: "grid", minWidth: 0, ...(!on && SHELVED) }}>
              <AppCard app={app} />
            </div>
          );
        })}
      </Box>
    </Box>
  );
}

/** `action` stands at the other end of the title's line. */
function SectionTitle({ id, title, intro, action }: { id: string; title: string; intro?: string; action?: ReactNode }) {
  return (
    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography id={id} variant="h6" component="h2" sx={{ scrollMarginTop: SCROLL_MARGIN }}>
          {title}
        </Typography>
        {intro && (
          <Typography variant="body2" color="text.secondary">
            {intro}
          </Typography>
        )}
      </Box>
      {action}
    </Stack>
  );
}

interface RefreshProps {
  href: string;
  onApps: (apps: HubApp[]) => void;
}

/** Gets the newest list of apps in the background; only the cards change. When that doesn't work, its link loads the page again. */
function RefreshButton({ href, onApps }: RefreshProps) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async (event: MouseEvent) => {
    // A new tab or window is the browser's business.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (refreshing) return;
    setRefreshing(true);
    const apps = await refreshApps(href);
    if (!apps) {
      window.location.assign(href);
      return;
    }
    onApps(apps);
    setRefreshing(false);
  };
  return (
    <Tooltip title={strings.refresh_hint}>
      <IconButton
        aria-label={strings.refresh_hint}
        href={href}
        onClick={refresh}
        aria-busy={refreshing}
        sx={{ "&, &:focus": { borderRadius: "50%" }, color: "text.primary", flexShrink: 0 }}
      >
        {/* The same icon turns: another one in its place would change the button's height and move the page. */}
        <RefreshRoundedIcon
          sx={{
            ...(refreshing && { animation: "rwphubTurn 0.9s linear infinite" }),
            "@keyframes rwphubTurn": { to: { transform: "rotate(360deg)" } },
            "@media (prefers-reduced-motion: reduce)": { animation: "none", opacity: refreshing ? 0.5 : 1 },
          }}
        />
      </IconButton>
    </Tooltip>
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

/** The category chips are solid pills with a soft shadow all around, no outline (operator, 2 Jan 2027). */
const CHIP_SHADOW = "0 2px 12px rgba(0,0,0,0.12), 0 0 2px rgba(0,0,0,0.08)";
/** On the dark page a shadow hardly shows, so the pill itself is lighter there. */
const chipPaper = (dark: boolean) => ({
  backgroundColor: dark ? `color-mix(in srgb, ${tokens.color.group} 84%, #FFFFFF)` : tokens.color.group,
  "&:hover, &.Mui-focusVisible": { backgroundColor: dark ? `color-mix(in srgb, ${tokens.color.group} 74%, #FFFFFF)` : tokens.color.segment },
  // High contrast modes drop shadows: the edge comes back there.
  "@media (forced-colors: active), (prefers-contrast: more)": { border: `1px solid ${tokens.color.separator}` },
});

/** The search field before the chips, a pill like them. Escape clears it. */
function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { dark } = useSun();
  const input = useRef<HTMLInputElement>(null);
  return (
    <InputBase
      inputProps={{ "aria-label": strings.search_apps, role: "searchbox" }}
      inputRef={input}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Escape") onChange("");
      }}
      placeholder={strings.search_apps}
      value={value}
      startAdornment={<SearchRoundedIcon sx={{ color: "text.secondary", flexShrink: 0, fontSize: 20, mr: 0.75 }} />}
      endAdornment={
        value && (
          <IconButton
            aria-label={strings.search_clear}
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
            size="small"
            sx={{ color: "text.secondary", mr: -0.75, p: 0.5 }}
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        )
      }
      sx={{
        ...chipPaper(dark),
        borderRadius: 999,
        boxShadow: CHIP_SHADOW,
        color: "text.primary",
        flex: { xs: "1 0 100%", sm: "0 0 190px" },
        height: 36,
        px: 1.5,
        "&.Mui-focused": { outline: `2px solid ${tokens.color.accent}` },
        // wp-admin gives every text field its own box, which outranks MUI's classes. 16 px on a phone: smaller makes it zoom in.
        "&& input, && input:focus": { background: "none", border: 0, boxShadow: "none", color: "inherit", fontSize: { xs: 16, sm: 14 }, lineHeight: "20px", minHeight: 0, outline: "none", p: 0 },
      }}
    />
  );
}

/** Chips that filter a list of apps by category: each category with its icon and count, then "All" last. No chip is on for null. */
function CategoryChips({ apps, category, onChange, before }: { apps: HubApp[]; category: string | null; onChange: (category: string) => void; before?: ReactNode }) {
  const { dark } = useSun();
  return (
    <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap" sx={{ mb: 3 }}>
      {before}
      {hubApps.chips(apps, strings.all).map((chip) => {
        const chosen = category === chip.value;
        const { Icon, onLight, onDark } = categoryLook(chip.value);
        return (
          <Chip
            key={chip.value || "all"}
            label={`${chip.label}  ${chip.count}`}
            icon={<Icon />}
            clickable
            color={chosen ? "primary" : "default"}
            onClick={() => onChange(chip.value)}
            aria-pressed={chosen}
            // The chosen chip is dark on the light page and light on the dark one.
            sx={{
              ...(!chosen && chipPaper(dark)),
              boxShadow: CHIP_SHADOW,
              "&:active": { boxShadow: CHIP_SHADOW },
              fontWeight: 600,
              height: 36,
              px: 0.5,
              whiteSpace: "pre",
              "& .MuiChip-icon": { color: chosen === dark ? onLight : onDark, fontSize: 20 },
            }}
          />
        );
      })}
    </Stack>
  );
}

/** The apps the site already has, as the same cards, with Open or Activate; from 4 apps on, with category chips. */
function YourApps({ apps }: { apps: HubApp[] }) {
  // Null until the user picks a chip: the first category is on by default.
  const [picked, setPicked] = useState<string | null>(null);
  if (!apps.length) return null;
  const categorized = hubApps.categorized(apps);
  const category = hubApps.selectedCategory(hubApps.chips(apps, strings.all), picked);
  return (
    <Box component="section" aria-labelledby="rwp-your-apps">
      <Typography id="rwp-your-apps" variant="h6" component="h2" sx={{ mb: 2, scrollMarginTop: SCROLL_MARGIN }}>
        {strings.your_apps}
      </Typography>
      {categorized && <CategoryChips apps={apps} category={category} onChange={setPicked} />}
      <CardGrid apps={categorized ? hubApps.inCategory(apps, category) : apps} />
    </Box>
  );
}

/** Turns true in a quiet moment after the page's entrance and the chat (Receptionist.tsx). */
function useLater(): boolean {
  const [later, setLater] = useState(false);
  useEffect(() => {
    // As a transition, React builds the cards in small pieces and lets clicks and scrolling go first.
    const timer = window.setTimeout(() => startTransition(() => setLater(true)), 2500);
    return () => window.clearTimeout(timer);
  }, []);
  return later;
}

/** The list follows the typing after this pause, in one step for a whole word. */
const TYPING_REST_MS = 180;

/**
 * The other apps the site doesn't have, with chips that filter them by category and a search before them (operator, 2 Jan
 * 2027). The search looks through `all` our apps, so it also finds the ones from the other two lists.
 */
function MoreApps({ apps, all, refresh }: { apps: HubApp[]; all: HubApp[]; refresh: RefreshProps }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const later = useLater();
  useEffect(() => {
    const next = typed.trim();
    if (next === query) return undefined;
    const timer = window.setTimeout(() => setQuery(next), next ? TYPING_REST_MS : 0);
    return () => window.clearTimeout(timer);
  }, [typed, query]);
  if (!apps.length) return null;
  const chips = hubApps.chips(apps, strings.all);
  // One category only: no chips, every app shows.
  const filtered = chips.length > 2;
  const category = hubApps.selectedCategory(chips, picked);
  const pick = (value: string) => {
    setTyped("");
    setQuery("");
    setPicked(value);
  };
  const shown = query ? hubApps.search(all, query) : filtered ? hubApps.inCategory(apps, category) : apps;
  return (
    <Box component="section" aria-labelledby="rwp-more-apps">
      <SectionTitle id="rwp-more-apps" title={strings.more_apps} action={<RefreshButton {...refresh} />} />
      {filtered && <CategoryChips apps={apps} before={<SearchField onChange={setTyped} value={typed} />} category={query ? null : category} onChange={pick} />}
      <Box component="p" role="status" sx={query && !shown.length ? { color: "text.secondary", fontSize: "1rem", my: 4 } : visuallyHidden}>
        {query && (shown.length ? strings.search_found.replace("%d", String(shown.length)) : strings.search_none.replace("%s", query))}
      </Box>
      <CardGrid apps={shown} waiting={later ? apps : undefined} />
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

/** From this much room on, the front desk fits beside two columns of cards (300 + 48 + 300, a gap of 56, and the desk's own 300). */
const DESK_BESIDE_FROM = 1004;

/** Whether an element has room for the front desk beside the lists. Its own width counts, not the window's: wp-admin's menu can be open or folded. */
function useDeskBeside(element: HTMLElement | null): boolean {
  const [beside, setBeside] = useState(false);
  useLayoutEffect(() => {
    if (!element) return undefined;
    const measure = () => setBeside(element.offsetWidth >= DESK_BESIDE_FROM);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return beside;
}

/** The front desk is never shorter than this, even when what is above it leaves less room. */
const DESK_MIN_HEIGHT = 440;
/** The page counts as standing still this long after the last scroll step. */
const SCROLL_REST_MS = 120;
/** The gap the front desk keeps to the window's bottom, and to wp-admin's bar once it sticks. */
const DESK_GAP = 20;

/**
 * The second column: it sticks under wp-admin's bar while the lists scroll, and its bottom edge stays on screen
 * from the first moment. Its height is the room between its top and the window's bottom, so when a promo above
 * pushes it down it starts shorter and grows once the page has scrolled, and the chat's field is never below the fold.
 */
function DeskColumn({ entrance, children }: { entrance: boolean; children: ReactNode }) {
  const column = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = column.current;
    if (!element) return undefined;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const room = window.innerHeight - Math.max(element.getBoundingClientRect().top, 0) - DESK_GAP;
      element.style.height = `${Math.max(DESK_MIN_HEIGHT, Math.round(room))}px`;
    };
    const ask = () => {
      frame ||= window.requestAnimationFrame(fit);
    };
    // Every new height makes the chat draw itself again, so while the page scrolls or a list changes its height it waits for a rest.
    let rest = 0;
    const onScroll = () => {
      window.clearTimeout(rest);
      rest = window.setTimeout(ask, SCROLL_REST_MS);
    };
    fit();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", ask);
    // What sits above (the promo, the summary) can change height after load.
    const above = new ResizeObserver(onScroll);
    if (element.parentElement) above.observe(element.parentElement);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(rest);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", ask);
      above.disconnect();
    };
  }, []);

  return (
    <Box
      animate={entrance ? { opacity: 1, x: 0 } : undefined}
      component={motion.div}
      initial={entrance ? { opacity: 0, x: 36 } : false}
      ref={column}
      sx={{
        gridArea: "desk",
        minHeight: DESK_MIN_HEIGHT,
        position: "sticky",
        top: `calc(${ADMIN_BAR} + ${DESK_GAP}px)`,
      }}
      transition={{ delay: 0.3, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Box>
  );
}

/**
 * The "Reinvent WP Apps" page, in two acts like a game: the intro (the homepage's 3D story and headline), then the
 * dashboard, a window in the sky of the person's hour (sun/). The dashboard has the title, the Suite Pass
 * offer (sites without a paid licence only), and two columns: the summary and the app lists (the "Must have" apps,
 * the rest of the catalog with category chips, the site's own apps), and beside them, when there is room, the front
 * desk, the assistant drawn into the page. The intro plays once per browser tab (welcome.ts).
 */
export default function App({ data }: { data: HubData }) {
  // Activate and Deactivate change a card in place (appSwitch.ts).
  const [apps, setApps] = useState(data.apps);
  const updateApp = useCallback((app: HubApp) => {
    setApps((current) => current.map((item) => (item.slug === app.slug ? app : item)));
    announceApp(app);
  }, []);
  const refresh: RefreshProps = {
    href: data.refresh_url,
    onApps: (fresh) => {
      // An app switched on or off elsewhere in the meantime: the assistant hears of it too.
      fresh.filter((app) => apps.some((old) => old.slug === app.slug && old.state !== app.state)).forEach(announceApp);
      setApps(fresh);
    },
  };
  const { installed, mustHave, more } = hubApps.sections(apps);
  const showSuite = data.show_suite !== false;
  const noticesAbove = useNoticesAbove();
  const reduce = useReducedMotion();
  const { dark } = useSun();
  const [stage, setStage] = useState<"intro" | "dashboard">(() => (playsIntro(window.location.search, browser.session()) ? "intro" : "dashboard"));
  /** The dashboard was reached through the intro on this load, so it makes an entrance. */
  const [arrived, setArrived] = useState(false);
  const [columns, setColumns] = useState<HTMLElement | null>(null);
  const withDesk = useDeskBeside(columns) && hasAssistant();

  // After a refresh or an asked-for intro, drop the parameters from the address bar so reloading doesn't repeat them.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("refresh") !== "1" && url.searchParams.get("intro") !== "1") return;
    // The refresh button stands beside that list: come back to it, not to the top.
    if (url.searchParams.get("refresh") === "1") document.getElementById("rwp-more-apps")?.scrollIntoView({ block: "start" });
    ["refresh", "_wpnonce", "intro"].forEach((name) => url.searchParams.delete(name));
    window.history.replaceState(null, "", url);
  }, []);

  const enterDashboard = useCallback(() => {
    rememberIntro(browser.session());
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
        {LIGHT}
        <Sky />
        <Box sx={{ color: "text.primary", fontFamily: theme.typography.fontFamily, mr: { xs: 1.25, sm: 2.5 }, my: 2.5 }}>
          <Intro flush={!noticesAbove} onDone={enterDashboard} />
        </Box>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={hubThemes[dark ? "dark" : "light"]}>
      {LIGHT}
      <Sky />
      {/* wp-admin's own 20px gutter (10px on small screens) is the left margin; the right one matches it. */}
      <Box sx={{ fontFamily: theme.typography.fontFamily, mr: { xs: 1.25, sm: 2.5 }, pt: { xs: 1.25, sm: 3 } }}>
        <Box
          component="main"
          sx={{
            ...windowSurface,
            boxSizing: "border-box",
            // On a bigger screen it stands in the middle, with the sky on both sides.
            maxWidth: tokens.windowWidth,
            mx: "auto",
            p: { xs: 2, sm: 2.5, xl: 3 },
            // Fill the screen down to wp-admin's footer area (20px margin + its 85px), which also
            // leaves room for the bot's "Describe a problem…" field pinned to the bottom (bot.js).
            minHeight: `calc(100vh - ${ADMIN_BAR} - 105px)`,
          }}
        >
          {/* The edge that faces the light. */}
          <Box aria-hidden sx={{ borderRadius: "inherit", boxShadow: tokens.sun.windowRim, inset: "-1px", pointerEvents: "none", position: "absolute" }} />
          <Stack {...rise(0)} component={motion.div} direction={{ xs: "column", sm: "row" }} spacing={{ xs: 1.5, sm: 2 }} alignItems="flex-start" justifyContent="space-between">
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" component="h1" sx={{ color: tokens.color.title, fontWeight: 750, letterSpacing: "-0.01em", lineHeight: 1.2 }}>
                {strings.dashboard_title}
              </Typography>
              <Tooltip title={strings.catalog_hint} placement="bottom-start">
                <Link
                  href={hubApps.siteLink(SITE_URL, "apps_hub", "dashboard_byline")}
                  target="_blank"
                  rel="noopener"
                  underline="hover"
                  variant="body2"
                  // wp-admin's "a:hover, a:focus { color }" outranks MUI's classes.
                  sx={{ color: "text.secondary", display: "inline-block", fontWeight: 600, mt: 0.25, "&:hover, &:focus": { color: "primary.main" } }}
                >
                  {strings.dashboard_by}
                </Link>
              </Tooltip>
            </Box>
            <Stack direction="row" alignItems="center" spacing={1} useFlexGap flexWrap="wrap" justifyContent={{ sm: "flex-end" }}>
              {data.suite_pass && <SuitePassBadge pass={data.suite_pass} />}
              <ModeSwitch />
              {/* It belongs to the list of more apps; a site that has them all keeps it here. */}
              {!more.length && <RefreshButton {...refresh} />}
            </Stack>
          </Stack>

          {/* Intentional (operator, 23 Dec 2026): the Suite Pass offer also shows when every plugin on the site is free. */}
          {showSuite && (
            <Box {...rise(0.08)} component={motion.div} sx={{ mt: 3 }}>
              <SuitePassCard />
            </Box>
          )}

          {/*
            Two columns when there is room (DESK_BESIDE_FROM): the summary and the app lists, and the front desk beside
            them, which stays on screen while the lists scroll. Narrower, there is no front desk: the assistant floats as
            on every other page.
          */}
          <Box
            ref={setColumns}
            sx={{
              alignItems: "start",
              columnGap: 7,
              display: "grid",
              gridTemplateAreas: withDesk ? '"summary desk" "lists desk"' : '"summary" "lists"',
              gridTemplateColumns: withDesk ? "minmax(0, 1fr) clamp(300px, 31%, 420px)" : "minmax(0, 1fr)",
              gridTemplateRows: withDesk ? "auto 1fr" : undefined,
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
                <MoreApps all={apps} apps={more} refresh={refresh} />
                <YourApps apps={installed} />
              </UpdateAppContext.Provider>
            </Stack>
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
