import { describe, expect, it } from "vitest";
import strings from "../strings";
import { imageTooltip } from "./imageTooltip";
import { clampPan, clampScale, doubleClickScale, FIT, MAX_ZOOM, wheelFactor, zoomAt } from "./zoomMath";

const size = { width: 400, height: 300 };

describe("image card tooltip (task #1246)", () => {
  it("says the picture drags into the post only where it does", () => {
    expect(imageTooltip(true)).toBe("Click to view full size, or drag it into the post");
    expect(imageTooltip(false)).toBe("Click to view full size");
    expect(imageTooltip(true)).toBe(strings.image_view_drag);
  });
});

describe("full-size view zoom maths (task #1246)", () => {
  it("keeps the scale between fit and 4×", () => {
    expect(clampScale(0.3)).toBe(1);
    expect(clampScale(9)).toBe(MAX_ZOOM);
    expect(clampScale(Number.NaN)).toBe(1);
    expect(zoomAt(FIT, 100, { x: 0, y: 0 }, size).scale).toBe(4);
    expect(zoomAt({ scale: 2, x: 30, y: 10 }, 0.1, { x: 0, y: 0 }, size)).toEqual(FIT);
  });

  it("zooms around the pointer: the point under it stays put", () => {
    const point = { x: 100, y: -50 };
    const zoomed = zoomAt(FIT, 2, point, size);
    expect(zoomed).toEqual({ scale: 2, x: -100, y: 50 });
    // The picture point under the pointer (screen = translate + scale × point) is the same before and after.
    expect({ x: (point.x - zoomed.x) / zoomed.scale, y: (point.y - zoomed.y) / zoomed.scale }).toEqual(point);
    const again = zoomAt(zoomed, 1.5, point, size);
    expect((point.x - again.x) / again.scale).toBeCloseTo(point.x);
  });

  it("never pans the picture off its frame", () => {
    expect(clampPan({ scale: 2, x: 500, y: -500 }, size)).toEqual({ scale: 2, x: 200, y: -150 });
    expect(clampPan({ scale: 1, x: 20, y: 20 }, size)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("turns wheel and pinch deltas into a gentle factor", () => {
    expect(wheelFactor(-100, 0)).toBeCloseTo(Math.exp(0.2));
    expect(wheelFactor(100, 0)).toBeLessThan(1);
    expect(wheelFactor(-3, 1)).toBeCloseTo(wheelFactor(-48, 0));
    // A pinch's small deltas zoom as much as a bigger scroll.
    expect(wheelFactor(-10, 0, true)).toBeCloseTo(wheelFactor(-50, 0));
    expect(wheelFactor(-100000, 0)).toBeCloseTo(Math.exp(0.5));
    expect(wheelFactor(100000, 0, true)).toBeCloseTo(Math.exp(-0.5));
  });

  it("double-click: fit → real size (at least 2×, at most 4×) → fit", () => {
    expect(doubleClickScale(1, 1024, 512)).toBe(2);
    expect(doubleClickScale(1, 2048, 400)).toBe(4);
    expect(doubleClickScale(1, 300, 400)).toBe(2);
    expect(doubleClickScale(2.5, 1024, 512)).toBe(1);
  });
});
