import { describe, expect, it } from "vitest";
import type { HubApp } from "./types";
import { appCounts, firstName, greeting, INTRO_SEEN_KEY, playsIntro, rememberIntro } from "./welcome";

const memory = (): Pick<Storage, "getItem" | "setItem"> => {
  const kept = new Map<string, string>();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) };
};

const app = (state: HubApp["state"]) => ({ state }) as HubApp;

describe("the welcome", () => {
  it("greets by first name, and by none for an email address or no name", () => {
    expect(firstName("Demo Admin")).toBe("Demo");
    expect(firstName("  Ana  ")).toBe("Ana");
    expect(firstName("me@example.com")).toBe("");
    expect(firstName(undefined)).toBe("");
  });

  it("plays the intro once per tab, never right after Refresh, and always when asked", () => {
    const session = memory();
    expect(playsIntro("?page=reinventwp-apps", session)).toBe(true);
    expect(playsIntro("?page=reinventwp-apps&refresh=1&_wpnonce=x", session)).toBe(false);
    rememberIntro(session);
    expect(session.getItem(INTRO_SEEN_KEY)).toBe("1");
    expect(playsIntro("?page=reinventwp-apps", session)).toBe(false);
    expect(playsIntro("?page=reinventwp-apps&intro=1", session)).toBe(true);
    // Blocked storage: it plays.
    expect(playsIntro("", undefined)).toBe(true);
  });

  it("greets by the time of day and counts the apps by state", () => {
    expect([greeting(6), greeting(12), greeting(17), greeting(18), greeting(23)]).toEqual([
      "Good morning",
      "Good afternoon",
      "Good afternoon",
      "Good evening",
      "Good evening",
    ]);
    expect(appCounts([app("active"), app("active"), app("inactive"), app("missing")])).toEqual({ active: 2, off: 1, missing: 1 });
  });
});
