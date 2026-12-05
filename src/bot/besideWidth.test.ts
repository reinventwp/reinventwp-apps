import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BESIDE_DEFAULT_WIDTH,
  BESIDE_MAX_SHARE,
  BESIDE_MIN_WIDTH,
  BESIDE_STEP,
  BESIDE_WIDTH_KEY,
  besideWidthForKey,
  clampBesideWidth,
  readBesideWidth,
  writeBesideWidth,
} from "./placement";
import { BESIDE_CSS, BESIDE_LIVE_CLASS, FIXED_LAYOUTS } from "./useShift";
import { PANEL_WIDTH } from "./AssistantPanel";

// Operator, 12-05: in "Beside the page" the admin drags the panel's left edge to set its width; the page follows.
const memoryStorage = (initial: Record<string, string> = {}) => {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};
const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("the panel's width beside the page", () => {
  it("clamps between 320 px and 55% of the window", () => {
    expect(BESIDE_MIN_WIDTH).toBe(320);
    expect(BESIDE_MAX_SHARE).toBe(0.55);
    expect(clampBesideWidth(100, 1440)).toBe(320);
    expect(clampBesideWidth(500, 1440)).toBe(500);
    expect(clampBesideWidth(1200, 1440)).toBe(792);
    expect(clampBesideWidth(450.6, 1440)).toBe(451);
    // A smaller window pulls a wide panel in; the minimum still holds when 55% is less than it.
    expect(clampBesideWidth(700, 1000)).toBe(550);
    expect(clampBesideWidth(700, 500)).toBe(320);
    expect(clampBesideWidth(Number.NaN, 1440)).toBe(BESIDE_DEFAULT_WIDTH);
  });

  it("starts at the old fixed width", () => {
    expect(BESIDE_DEFAULT_WIDTH).toBe(400);
    expect(PANEL_WIDTH).toBe(BESIDE_DEFAULT_WIDTH);
  });

  it("is remembered in this browser, like the placement", () => {
    const storage = memoryStorage();
    expect(readBesideWidth(storage)).toBe(BESIDE_DEFAULT_WIDTH);
    writeBesideWidth(storage, 520);
    expect(storage.data.get(BESIDE_WIDTH_KEY)).toBe("520");
    expect(readBesideWidth(storage)).toBe(520);
    // The saved width isn't clamped here: a larger window later gets it back.
    writeBesideWidth(storage, 900);
    expect(readBesideWidth(storage)).toBe(900);
    // Back to the default (double-click): nothing is kept.
    writeBesideWidth(storage, BESIDE_DEFAULT_WIDTH);
    expect(storage.data.has(BESIDE_WIDTH_KEY)).toBe(false);
  });

  it("ignores a bad saved value and blocked storage", () => {
    expect(readBesideWidth(memoryStorage({ [BESIDE_WIDTH_KEY]: "wide" }))).toBe(BESIDE_DEFAULT_WIDTH);
    expect(readBesideWidth(memoryStorage({ [BESIDE_WIDTH_KEY]: "10" }))).toBe(BESIDE_DEFAULT_WIDTH);
    expect(readBesideWidth(memoryStorage({ [BESIDE_WIDTH_KEY]: "" }))).toBe(BESIDE_DEFAULT_WIDTH);
    expect(readBesideWidth(undefined)).toBe(BESIDE_DEFAULT_WIDTH);
    expect(readBesideWidth(blocked)).toBe(BESIDE_DEFAULT_WIDTH);
    expect(() => writeBesideWidth(blocked, 500)).not.toThrow();
  });

  it("moves with the arrow keys: Left widens, Right narrows, Shift goes further, clamped", () => {
    expect(besideWidthForKey(400, "ArrowLeft", false, 1440)).toBe(400 + BESIDE_STEP);
    expect(besideWidthForKey(400, "ArrowRight", false, 1440)).toBe(400 - BESIDE_STEP);
    expect(besideWidthForKey(400, "ArrowLeft", true, 1440)).toBe(400 + BESIDE_STEP * 4);
    expect(besideWidthForKey(330, "ArrowRight", false, 1440)).toBe(320);
    expect(besideWidthForKey(790, "ArrowLeft", false, 1440)).toBe(792);
    expect(besideWidthForKey(500, "Home", false, 1440)).toBe(320);
    expect(besideWidthForKey(500, "End", false, 1440)).toBe(792);
    expect(besideWidthForKey(500, "Enter", false, 1440)).toBeNull();
  });

  it("lets the page follow the drag without easing", () => {
    for (const selector of FIXED_LAYOUTS) expect(BESIDE_CSS).toContain(`html.${BESIDE_LIVE_CLASS} ${selector}`);
    expect(BESIDE_CSS).toMatch(/\{transition:none\}$/);
  });

  it("is wired: the page's room follows the width, and the edge only shows beside the page on a wide screen", () => {
    const bot = readFileSync(new URL("./Bot.tsx", import.meta.url), "utf8");
    expect(bot).toContain("besideWidth.width + 20, resizingBeside");
    expect(bot).toContain("besideWidth={besideWidth}");
    const panel = readFileSync(new URL("./AssistantPanel.tsx", import.meta.url), "utf8");
    expect(panel).toContain('!embedded && panelMode === "beside" && wideBeside && !placed');
    expect(panel).toContain('role="separator"');
    expect(panel).toContain("onDoubleClick={onReset}");
    expect(panel).toContain("setPointerCapture");
    // The floating panel keeps its header drag and its 8 handles.
    expect(panel).toContain("onPointerDown={inline ? undefined : floating.onDragStart}");
    expect(panel).toContain("HANDLES.map((handle) =>");
  });
});
