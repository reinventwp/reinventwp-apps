import { describe, expect, it, vi } from "vitest";
import { bindZoomInput } from "./zoomInput";

/** A wheel-like event on Node's EventTarget (no DOM in these tests). */
function wheel(props: { deltaY: number; deltaMode?: number; ctrlKey?: boolean; clientX?: number; clientY?: number }) {
  return Object.assign(new Event("wheel", { cancelable: true }), { deltaMode: 0, clientX: 10, clientY: 20, ...props });
}

describe("full-size view zoom input (task #1246)", () => {
  it("zooms on the very first wheel after binding: plain scroll, two-finger scroll and a pinch (ctrlKey) alike", () => {
    const frame = new EventTarget();
    const zoomBy = vi.fn();
    bindZoomInput(frame, { zoomBy });

    const scroll = wheel({ deltaY: -100 });
    frame.dispatchEvent(scroll);
    expect(zoomBy).toHaveBeenCalledTimes(1);
    expect(zoomBy.mock.calls[0][0]).toBeGreaterThan(1);
    expect(zoomBy.mock.calls[0].slice(1)).toEqual([10, 20]);
    // The page never scrolls or zooms underneath.
    expect(scroll.defaultPrevented).toBe(true);

    const pinch = wheel({ deltaY: 8, ctrlKey: true });
    frame.dispatchEvent(pinch);
    expect(zoomBy.mock.calls[1][0]).toBeLessThan(1);
    expect(pinch.defaultPrevented).toBe(true);
  });

  it("follows Safari's pinch gesture by its change in scale", () => {
    const frame = new EventTarget();
    const zoomBy = vi.fn();
    bindZoomInput(frame, { zoomBy });
    frame.dispatchEvent(new Event("gesturestart", { cancelable: true }));
    frame.dispatchEvent(Object.assign(new Event("gesturechange", { cancelable: true }), { scale: 1.5, clientX: 1, clientY: 2 }));
    frame.dispatchEvent(Object.assign(new Event("gesturechange", { cancelable: true }), { scale: 3, clientX: 1, clientY: 2 }));
    expect(zoomBy.mock.calls.map((call) => call[0])).toEqual([1.5, 2]);
  });

  it("unbinds cleanly", () => {
    const frame = new EventTarget();
    const zoomBy = vi.fn();
    const unbind = bindZoomInput(frame, { zoomBy });
    unbind();
    frame.dispatchEvent(wheel({ deltaY: -100 }));
    expect(zoomBy).not.toHaveBeenCalled();
  });
});
