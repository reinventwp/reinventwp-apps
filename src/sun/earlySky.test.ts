import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sunlight, sunVars } from "./engine";

/** The small script that class-hub.php puts in the page's head. */
const php = readFileSync(path.resolve(__dirname, "../../php/class-hub.php"), "utf8");
const script = /\$js {2}= '([^']*)';/.exec(php)?.[1] ?? "";

/** Runs the script in a small pretend page. */
function run(minute: number, { systemDark = false, mode = "", search = "" } = {}) {
  const attributes: Record<string, string> = {};
  let color = "";
  let onLoad = () => {};
  const root = {
    style: { setProperty: (_: string, value: string) => (color = value) },
    setAttribute: (name: string, value: string) => (attributes[name] = value),
    hasAttribute: (name: string) => name in attributes,
    removeAttribute: (name: string) => delete attributes[name],
  };
  class Clock {
    getHours = () => Math.floor(minute / 60);
    getMinutes = () => minute % 60;
  }
  const page = {
    document: { documentElement: root },
    Date: Clock,
    localStorage: { getItem: () => mode || null },
    sessionStorage: { getItem: () => null },
    location: { search },
    matchMedia: () => ({ matches: systemDark }),
    addEventListener: (_: string, listener: () => void) => (onLoad = listener),
  };
  new Function(...Object.keys(page), script)(...Object.values(page));
  return { set: attributes["data-rwphub-sky"], color, attributes, load: () => onLoad() };
}
const engine = (minute: number) => sunVars(minute, { accent: [0, 73, 132], onAccent: [255, 255, 255] }).edge;
const apart = (a: string, b: string) => Math.max(...a.split(",").map((v, i) => Math.abs(Number(v) - Number(b.split(",")[i]))));

describe("the page's colour before the app starts", () => {
  it("is the colour of the app's own sky all day", () => {
    // Every fifth minute, and each minute around the two changes between light and dark: the engine is slow to ask 1440 times.
    const minutes = Array.from({ length: 1440 }, (_, i) => i).filter((m) => m % 5 === 0 || Math.abs(m - 384) < 3 || Math.abs(m - 1056) < 3);
    for (const minute of minutes) {
      const { set, color } = run(minute);
      expect(set).toBe(sunlight(minute).dark ? "dark" : "light");
      expect(apart(color, engine(minute))).toBeLessThanOrEqual(7);
    }
  });

  it("follows the person's choice, the hour they look at, and a system that is set to dark", () => {
    expect(run(720, { systemDark: true })).toMatchObject({ set: "dark", color: "15,27,41" });
    expect(run(1300, { mode: "light", systemDark: true }).set).toBe("light");
    expect(apart(run(1300, { mode: "light" }).color, engine(450))).toBeLessThanOrEqual(7);
    expect(apart(run(720, { mode: "dark" }).color, engine(1290))).toBeLessThanOrEqual(7);
    expect(apart(run(720, { search: "?rwp_hour=18" }).color, engine(1080))).toBeLessThanOrEqual(7);
    expect(run(720, { search: "?rwp_hour=now" }).color).toBe(run(720).color);
  });

  it("goes away when the app doesn't start, and stays when it does", () => {
    const failed = run(1300);
    failed.load();
    expect(failed.attributes).toEqual({});
    const started = run(1300);
    started.attributes["data-rwphub-theme"] = "dark";
    started.load();
    expect(started.attributes["data-rwphub-sky"]).toBe("dark");
  });
});
