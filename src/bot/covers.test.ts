import { describe, expect, it } from "vitest";
import { coversControl, probePoints } from "./covers";

/** A fake element: `closest` answers from its own tag and its ancestors' ids/tags. */
const element = (tags: string[]): Element =>
  ({
    closest: (selector: string) => (selector.split(",").some((part) => tags.includes(part.trim().replace(/[[:].*$/, ""))) ? ({} as Element) : null),
  }) as unknown as Element;

const bar = { left: 100, top: 800, width: 480, height: 52 };

describe("covers", () => {
  it("probes a grid inside the box", () => {
    const points = probePoints(bar);
    expect(points).toHaveLength(18);
    expect(points.every(([x, y]) => x > 100 && x < 580 && y > 800 && y < 852)).toBe(true);
  });

  it("sees a page button under the bar, past the assistant's own elements", () => {
    const own = element(["#reinventwp-bot", "button"]);
    const pageButton = element(["button"]);
    expect(coversControl(bar, () => [own, pageButton])).toBe(true);
  });

  it("ignores plain page text and the assistant itself", () => {
    const own = element(["#reinventwp-bot", "button"]);
    const text = element(["p"]);
    expect(coversControl(bar, () => [own, text])).toBe(false);
    expect(coversControl(bar, () => [own])).toBe(false);
  });

  it("counts fields and links as controls", () => {
    expect(coversControl(bar, () => [element(["input"])])).toBe(true);
    expect(coversControl(bar, () => [element(["a"])])).toBe(true);
  });
});
