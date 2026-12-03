import { describe, expect, it, vi } from "vitest";
import { coversControl, overlap, pageControls, type Box } from "./covers";

interface FakeOptions {
  /** Tags, ids and classes `closest` answers to (its own and its ancestors'). */
  matches?: string[];
  rect?: Box;
  /** One box per line of a wrapped inline element; left out, getClientRects gives the bounding box. */
  lines?: Box[];
  children?: Element[];
}

const domRect = (box: Box) => ({ ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top });

/** A fake element: `closest` answers from `matches`, `contains` from `children`. */
function fake({ matches = [], rect = { left: 0, top: 0, width: 0, height: 0 }, lines, children = [] }: FakeOptions = {}): Element {
  const element = {
    closest: (selector: string) => (selector.split(",").some((part) => matches.includes(part.trim().replace(/[[:].*$/, ""))) ? element : null),
    contains: (other: Element) => other === element || children.includes(other),
    getBoundingClientRect: () => domRect(rect),
    getClientRects: () => (lines ?? (rect.width > 0 && rect.height > 0 ? [rect] : [])).map(domRect),
  } as unknown as Element;
  return element;
}

// The ask bar at 1280×860 in QA's #1125 probe: 480–960 × 788–840.
const bar: Box = { left: 480, top: 788, width: 480, height: 52 };
const own = fake({ matches: ["#reinventwp-bot", "button"] });

describe("overlap", () => {
  it("is the shared part of two boxes, or null", () => {
    expect(overlap(bar, { left: 562, top: 806, width: 16, height: 16 })).toEqual({ left: 562, top: 806, width: 16, height: 16 });
    expect(overlap(bar, { left: 759, top: 756, width: 183, height: 37 })).toEqual({ left: 759, top: 788, width: 183, height: 5 });
    expect(overlap(bar, { left: 0, top: 0, width: 100, height: 100 })).toBeNull();
    // Touching edges don't overlap.
    expect(overlap(bar, { left: 960, top: 788, width: 40, height: 40 })).toBeNull();
  });
});

describe("coversControl (rect test, hub 2.7.2)", () => {
  it("sees a 16×16 button that fell between 2.7.1's probe columns (QA, Media Cleanup)", () => {
    const button = fake({ matches: ["button"], rect: { left: 562, top: 806, width: 16, height: 16 } });
    const elementsAt = vi.fn(() => [own, button]);
    expect(coversControl(bar, [button], elementsAt)).toBe(true);
    // Probed at the centre of the overlap.
    expect(elementsAt).toHaveBeenCalledWith(570, 814);
  });

  it("sees a 15 px link that fell between 2.7.1's probe rows (QA, Auto Featured Image scroll 350)", () => {
    const link = fake({ matches: ["a"], rect: { left: 754, top: 797, width: 299, height: 15 } });
    expect(coversControl(bar, [link], () => [own, link])).toBe(true);
  });

  it("sees a button whose bottom 5 px are under the bar (QA, Retina Advanced 'Clear check results')", () => {
    const button = fake({ matches: ["button"], rect: { left: 759, top: 756, width: 183, height: 37 } });
    expect(coversControl(bar, [button], () => [button])).toBe(true);
  });

  it("counts the control when the topmost element there is inside it (an icon or a label's text)", () => {
    const icon = fake({ matches: ["svg"] });
    const button = fake({ matches: ["button"], rect: { left: 600, top: 800, width: 40, height: 30 }, children: [icon] });
    expect(coversControl(bar, [button], () => [own, icon, button])).toBe(true);
  });

  it("ignores a control the bar doesn't overlap, without probing", () => {
    const button = fake({ matches: ["button"], rect: { left: 100, top: 100, width: 80, height: 30 } });
    const elementsAt = vi.fn(() => [button]);
    expect(coversControl(bar, [button], elementsAt)).toBe(false);
    expect(elementsAt).not.toHaveBeenCalled();
  });

  it("ignores controls that aren't drawn: zero size, behind a dialog, or clipped by a scrolling box", () => {
    const hidden = fake({ matches: ["button"], rect: { left: 600, top: 800, width: 0, height: 0 } });
    const behind = fake({ matches: ["button"], rect: { left: 600, top: 800, width: 40, height: 30 } });
    const dialog = fake({ matches: ["div"] });
    expect(coversControl(bar, [hidden], () => [hidden])).toBe(false);
    expect(coversControl(bar, [behind], () => [own, dialog, behind])).toBe(false);
  });

  it("ignores plain page text and the assistant itself", () => {
    const text = fake({ matches: ["p"], rect: { left: 480, top: 788, width: 480, height: 52 } });
    expect(coversControl(bar, [], () => [own, text])).toBe(false);
  });

  it("tests a wrapped link line by line: the centre of its whole box falls between the lines (QA, AFI at 390 scroll 525)", () => {
    // The bar at 390: 16–374 × 772–824. "Finnish Suomi on…": box 79–655 × 739–808 on two lines.
    const narrowBar: Box = { left: 16, top: 772, width: 358, height: 52 };
    const lines: Box[] = [
      { left: 280, top: 739, width: 375, height: 20 },
      { left: 79, top: 788, width: 200, height: 20 },
    ];
    const link = fake({ matches: ["a"], rect: { left: 79, top: 739, width: 576, height: 69 }, lines });
    const gap = fake({ matches: ["div"] });
    // Only the lines are the link; between them (y 759–788) is the list row.
    const elementsAt = (_x: number, y: number) => (y >= 788 && y <= 808) || (y >= 739 && y <= 759) ? [own, link] : [own, gap];
    expect(coversControl(narrowBar, [link], elementsAt)).toBe(true);
    // The bounding box alone (2.7.2 first build) probed the gap and missed it.
    const boxOnly = fake({ matches: ["a"], rect: { left: 79, top: 739, width: 576, height: 69 }, lines: [{ left: 79, top: 739, width: 576, height: 69 }] });
    expect(coversControl(narrowBar, [boxOnly], elementsAt)).toBe(false);
  });

  it("tests a two-line link at 1280 line by line: the centre of its box falls between the lines (QA synthetic check)", () => {
    // QA's two-line <a> under the bar: 500–684 × 797–813 and 500–570 × 827–843; the box centre (592, 818.5) is the gap.
    const lines: Box[] = [
      { left: 500, top: 797, width: 184, height: 16 },
      { left: 500, top: 827, width: 70, height: 16 },
    ];
    const box: Box = { left: 500, top: 797, width: 184, height: 46 };
    const link = fake({ matches: ["a"], rect: box, lines });
    const gap = fake({ matches: ["div"] });
    const onLine = (x: number, y: number) => lines.some((line) => x >= line.left && x <= line.left + line.width && y >= line.top && y <= line.top + line.height);
    const elementsAt = vi.fn((x: number, y: number) => (onLine(x, y) ? [own, link] : [own, gap]));
    expect(coversControl(bar, [link], elementsAt)).toBe(true);
    expect(elementsAt).toHaveBeenCalledWith(592, 805);
    const boxOnly = fake({ matches: ["a"], rect: box, lines: [box] });
    expect(coversControl(bar, [boxOnly], elementsAt)).toBe(false);
    expect(elementsAt).toHaveBeenCalledWith(592, 818.5);
  });

  it("probes a few points per line, so a spot drawn over by something else doesn't hide the rest", () => {
    // A link under the bar whose middle is covered by a badge: 600–800 × 800–816, the badge over x 690–710.
    const link = fake({ matches: ["a"], rect: { left: 600, top: 800, width: 200, height: 16 } });
    const badge = fake({ matches: ["span"] });
    const elementsAt = vi.fn((x: number) => (x >= 690 && x <= 710 ? [own, badge] : [own, link]));
    expect(coversControl(bar, [link], elementsAt)).toBe(true);
    expect(elementsAt.mock.calls.map(([x]) => x)).toEqual([700, 650]);
  });

  it("falls back to the bounding box when an element reports no line boxes", () => {
    const button = fake({ matches: ["button"], rect: { left: 600, top: 800, width: 40, height: 30 }, lines: [] });
    expect(coversControl(bar, [button], () => [button])).toBe(true);
  });

  it("works for the round chat button too (QA, Media Cleanup Review at 390: Keep/Trash under it)", () => {
    const chatButton: Box = { left: 318, top: 772, width: 52, height: 52 };
    const keep = fake({ matches: ["button"], rect: { left: 301, top: 790, width: 30, height: 28 } });
    const trash = fake({ matches: ["button"], rect: { left: 335, top: 790, width: 30, height: 28 } });
    expect(coversControl(chatButton, [keep, trash], (x) => (x < 333 ? [own, keep] : [own, trash]))).toBe(true);
  });
});

describe("pageControls", () => {
  it("leaves out the assistant's own buttons and fields", () => {
    const ownButton = fake({ matches: ["#reinventwp-bot", "button"] });
    const pageButton = fake({ matches: ["button"] });
    const root = { querySelectorAll: () => [ownButton, pageButton] } as unknown as ParentNode;
    expect(pageControls(root)).toEqual([pageButton]);
  });
});
