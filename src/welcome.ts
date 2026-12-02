import type { HeroWords } from "./hero/HeroCopy";
import strings from "./strings";
import type { HubApp, HubData } from "./types";

/*
 * The words of the welcome: the intro's headline and line, and the summary's greeting. Also whether the intro plays:
 * once per browser tab, so activating an app or pressing Refresh (both reload the page) doesn't play it again.
 */

/** Set in sessionStorage once the intro has been left: the rest of this tab's visits go straight to the dashboard. */
export const INTRO_SEEN_KEY = "reinventwp-hub-intro-seen";
/** Set in localStorage on the first visit, so later ones say "Welcome back". */
export const VISITED_KEY = "reinventwp-hub-visited";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const read = (storage: Storage | undefined, key: string): boolean => {
  try {
    return storage?.getItem(key) === "1";
  } catch {
    return false;
  }
};

const write = (storage: Storage | undefined, key: string): void => {
  try {
    storage?.setItem(key, "1");
  } catch {
    // Blocked storage: the intro simply plays again next time.
  }
};

/**
 * The name to greet: the first word of the admin's display name, or "" when there is none or it is an email address.
 *
 * @example
 * firstName("Demo Admin") // "Demo"
 * firstName("me@example.com") // ""
 */
export function firstName(name: string | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first.includes("@") ? "" : first;
}

/**
 * Whether the intro plays on this load: not when this tab has seen it, and not on the reload after Refresh.
 * `?intro=1` plays it anyway (the dashboard's "Play the intro again" and the dev page).
 */
export function playsIntro(search: string, session: Storage | undefined): boolean {
  const params = new URLSearchParams(search);
  if (params.get("intro") === "1") return true;
  if (params.has("refresh")) return false;
  return !read(session, INTRO_SEEN_KEY);
}

/** Whether this browser has opened the Apps page before. */
export const isReturning = (local: Storage | undefined): boolean => read(local, VISITED_KEY);

/** Remembers that the intro was left: this tab skips it from now on, and later visits say "Welcome back". */
export function rememberIntro(session: Storage | undefined, local: Storage | undefined): void {
  write(session, INTRO_SEEN_KEY);
  write(local, VISITED_KEY);
}

/**
 * The intro's headline and line.
 *
 * @example
 * introWords({ user_name: "Demo Admin", site_name: "Demo" }, apps, true)
 * // { heading: "Welcome back, Demo.", line: "Demo runs 12 Reinvent WP apps. Your dashboard is ready." }
 */
export function introWords(data: Pick<HubData, "user_name" | "site_name">, apps: HubApp[], returning: boolean): HeroWords {
  const name = firstName(data.user_name);
  const heading = name
    ? (returning ? strings.intro_welcome_back : strings.intro_welcome).replace("%s", name)
    : returning ? strings.intro_welcome_back_plain : strings.intro_welcome_plain;
  const active = apps.filter((app) => app.state === "active").length;
  const site = data.site_name?.trim() || "Your site";
  const line = (active === 1 ? strings.intro_line_one : strings.intro_line).replace("%1$s", site).replace("%2$d", String(active));
  return { heading, line };
}

/** "Good morning" before noon, "Good afternoon" until 18:00, then "Good evening", by the browser's clock. */
export function greeting(hour: number): string {
  if (hour < 12) return strings.greeting_morning;
  return hour < 18 ? strings.greeting_afternoon : strings.greeting_evening;
}

/** How many apps are active, installed but off, and not installed. */
export function appCounts(apps: HubApp[]): { active: number; off: number; missing: number } {
  const count = (state: HubApp["state"]) => apps.filter((app) => app.state === state).length;
  return { active: count("active"), off: count("inactive"), missing: count("missing") };
}

const safe = (pick: () => globalThis.Storage): globalThis.Storage | undefined => {
  try {
    return pick();
  } catch {
    return undefined;
  }
};

/** The browser's storages, or undefined where they are blocked. */
export const browser = {
  session: () => safe(() => window.sessionStorage),
  local: () => safe(() => window.localStorage),
};
