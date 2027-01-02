import { describe, expect, it } from "vitest";
import type { HubApp } from "./types";
import { appCounts, firstName, greeting, playsIntro } from "./welcome";

const app = (state: HubApp["state"]) => ({ state }) as HubApp;

describe("the welcome", () => {
  it("greets by first name, and by none for an email address or no name", () => {
    expect(firstName("Demo Admin")).toBe("Demo");
    expect(firstName("  Ana  ")).toBe("Ana");
    expect(firstName("me@example.com")).toBe("");
    expect(firstName(undefined)).toBe("");
  });

  it("plays the entry film on every visit, but not on the reload after Refresh", () => {
    expect(playsIntro("?page=reinventwp-apps")).toBe(true);
    expect(playsIntro("")).toBe(true);
    expect(playsIntro("?page=reinventwp-apps&refresh=1&_wpnonce=x")).toBe(false);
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
