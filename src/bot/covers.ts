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

/** Points to probe inside a box: the centres of a cols × rows grid. */
export function probePoints(box: Box, cols = 6, rows = 3): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      points.push([box.left + ((col + 0.5) * box.width) / cols, box.top + ((row + 0.5) * box.height) / rows]);
    }
  }
  return points;
}

/**
 * Whether a page control lies under the box: at any probe point, the topmost element that isn't the assistant's own
 * is (or is inside) a control.
 */
export function coversControl(box: Box, elementsAt: (x: number, y: number) => Element[]): boolean {
  return probePoints(box).some(([x, y]) => {
    const below = elementsAt(x, y).find((element) => !element.closest(OWN_ROOT));
    return Boolean(below?.closest(CONTROL_SELECTOR));
  });
}

/** How long the spot must stay free before the bar comes back, so it doesn't flash in the gap between two rows. */
export const RETURN_DELAY_MS = 600;

/**
 * The ask bar steps aside while it would hide one of the page's buttons or fields (#1125): `covered` turns true and
 * the small chat button shows in the corner instead, until scrolling or resizing frees the spot again. The admin's
 * chosen placement stays as it is. Attach `barRef` to the visible bar; its last spot is kept while it's hidden.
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
        if (box && coversControl(box, (x, y) => document.elementsFromPoint(x, y))) return;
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
    setCovered(coversControl(lastBox.current, (x, y) => document.elementsFromPoint(x, y)));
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
