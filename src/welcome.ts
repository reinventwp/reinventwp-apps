import strings from "./strings";
import type { HubApp, HubData } from "./types";

/* The dashboard's greeting, and whether the entry film plays. */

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
 * Whether the entry film plays on this load: on every visit, the same film, and nothing is remembered about earlier
 * ones (procedure plugin-design-system, override/entry-screen.md E.2). Only the reload after the Refresh button goes
 * straight back to the list: that is a step inside the page, not a visit.
 */
export function playsIntro(search: string): boolean {
  return !new URLSearchParams(search).has("refresh");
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
