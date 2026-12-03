import { useCallback, useEffect, useRef, useState } from "react";

/** What the closed assistant must never hide: anything the visitor clicks or types into. */
export const CONTROL_SELECTOR =
  "button, a[href], input:not([type='hidden']), select, textarea, label, summary, [role='button'], [role='link'], [role='checkbox'], [role='tab'], [contenteditable='true']";

/** The assistant's own root: its elements never count as page controls. */
export const OWN_ROOT = "#reinventwp-bot";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The part two boxes share, or null when they don't overlap. */
export function overlap(a: Box, b: Box): Box | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** The page's own controls (CONTROL_SELECTOR), never the assistant's. */
export function pageControls(root: ParentNode = document): Element[] {
  return Array.from(root.querySelectorAll(CONTROL_SELECTOR)).filter((element) => !element.closest(OWN_ROOT));
}

/** Where along each overlapping line the hit test probes, as fractions of the overlap's width: centre first. */
const LINE_PROBES = [0.5, 0.25, 0.75];

/**
 * Whether the box hides a page control (#1125, hub 2.7.2). Every control that overlaps the box counts, however small
 * (a 16×16 icon button, a 15 px link), when it is really drawn there: at the centre of the overlap the topmost element
 * that isn't the assistant's own is the control or inside it. A link that wraps is tested line by line
 * (getClientRects): the centre of its whole box can fall in the gap between two lines. Each line is probed at a few
 * points (LINE_PROBES), so a spot drawn over by something else doesn't hide the rest of the line. A control behind a
 * dialog, or clipped away by a scrolling box, doesn't count. Replaces 2.7.1's 6×3 grid of probe points, which small
 * controls fell between.
 */
export function coversControl(box: Box, controls: Element[], elementsAt: (x: number, y: number) => Element[]): boolean {
  return controls.some((control) => {
    const lines = Array.from(control.getClientRects?.() ?? []);
    const parts = lines.length > 0 ? lines : [control.getBoundingClientRect()];
    return parts.some((rect) => {
      if (rect.width <= 0 || rect.height <= 0) return false;
      const shared = overlap(box, { left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      if (!shared) return false;
      // A few points across the line: its centre, then a quarter in from each end.
      const y = shared.top + shared.height / 2;
      return LINE_PROBES.some((fraction) => {
        const below = elementsAt(shared.left + shared.width * fraction, y).find((element) => !element.closest(OWN_ROOT));
        return Boolean(below && (below === control || control.contains(below)));
      });
    });
  });
}

/** Whether the box hides one of the document's controls right now. */
function coversPageControl(box: Box): boolean {
  return coversControl(box, pageControls(), (x, y) => document.elementsFromPoint(x, y));
}

/** How long the spot must stay free before the bar comes back, so it doesn't flash in the gap between two rows. */
export const RETURN_DELAY_MS = 600;

/**
 * The closed assistant steps aside while it would hide one of the page's buttons or fields (#1125): `covered` turns
 * true until scrolling or resizing frees the spot again. The ask bar then gives way to the small chat button; the chat
 * button itself hides (2.7.2). The admin's chosen placement stays as it is. Attach `barRef` to the visible element; its
 * last spot is kept while it's hidden.
 */
export function useCoveredBar(active: boolean): { barRef: (element: HTMLElement | null) => void; covered: boolean } {
  const [covered, setCoveredState] = useState(false);
  const bar = useRef<HTMLElement | null>(null);
  const lastBox = useRef<Box | null>(null);
  const isCovered = useRef(false);
  const returnTimer = useRef(0);

  const stopReturn = useCallback(() => {
    if (returnTimer.current) window.clearTimeout(returnTimer.current);
    returnTimer.current = 0;
  }, []);

  // Step aside at once; come back only after the spot has stayed free for RETURN_DELAY_MS.
  const setCovered = useCallback(
    (now: boolean) => {
      if (now) {
        stopReturn();
        isCovered.current = true;
        setCoveredState(true);
        return;
      }
      if (!isCovered.current || returnTimer.current) return;
      returnTimer.current = window.setTimeout(() => {
        returnTimer.current = 0;
        const box = lastBox.current;
        if (box && coversPageControl(box)) return;
        isCovered.current = false;
        setCoveredState(false);
      }, RETURN_DELAY_MS);
    },
    [stopReturn],
  );

  const check = useCallback(() => {
    const element = bar.current;
    // Never swap while the admin drags the bar.
    if (element?.closest("[data-dragging='true']")) return;
    if (element) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) lastBox.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    if (!lastBox.current || typeof document.elementsFromPoint !== "function") return;
    setCovered(coversPageControl(lastBox.current));
  }, [setCovered]);

  const barRef = useCallback(
    (element: HTMLElement | null) => {
      bar.current = element;
      if (element) requestAnimationFrame(check);
    },
    [check],
  );

  useEffect(() => {
    if (!active) {
      stopReturn();
      isCovered.current = false;
      setCoveredState(false);
      return undefined;
    }
    let frame = 0;
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          check();
        });
      }
    };
    schedule();
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    // Admin apps draw their content after the bar; check again now and then.
    const timer = window.setInterval(schedule, 1000);
    return () => {
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      window.clearInterval(timer);
      if (frame) cancelAnimationFrame(frame);
      stopReturn();
    };
  }, [active, check, stopReturn]);

  return { barRef, covered: active && covered };
}
