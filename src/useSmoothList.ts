import { useLayoutEffect, useRef, useState } from "react";

const OUT_MS = 110;
const IN_MS = 240;
const HEIGHT_MS = 300;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Changes a list of cards softly: the old ones fade out, the new ones fade in, and the box grows or shrinks to its new
 * height, so what stands below glides along. Only the list itself is touched. With reduced motion it just changes.
 *
 * Returns the names to show now (they follow `names` a moment later) and the ref for the box around the cards.
 */
export function useSmoothList(names: string[]) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(names);
  const before = useRef<number | null>(null);
  const wanted = names.join("\n");
  const current = shown.join("\n");

  useLayoutEffect(() => {
    const element = box.current;
    if (wanted === current) return undefined;
    const next = wanted ? wanted.split("\n") : [];
    if (!element || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(next);
      return undefined;
    }
    const out = element.animate({ opacity: [getComputedStyle(element).opacity, "0"] }, { duration: OUT_MS, easing: "ease-in", fill: "forwards" });
    const timer = window.setTimeout(() => {
      before.current = element.offsetHeight;
      setShown(next);
      out.cancel();
    }, OUT_MS);
    return () => {
      window.clearTimeout(timer);
      out.cancel();
    };
  }, [wanted, current]);

  // Right after the new cards are in, before the browser paints them.
  useLayoutEffect(() => {
    const element = box.current;
    const from = before.current;
    before.current = null;
    if (!element || from === null) return;
    element.getAnimations().forEach((animation) => animation.cancel());
    const to = element.offsetHeight;
    element.animate({ opacity: [0, 1] }, { duration: IN_MS, easing: "ease-out" });
    // Cut at the bottom while it grows, so the cards don't lie over the next list; their shadows keep room at the sides.
    const clip = "inset(-48px -48px -24px -48px)";
    if (from !== to) element.animate({ clipPath: [clip, clip], height: [`${from}px`, `${to}px`] }, { duration: HEIGHT_MS, easing: EASE });
  }, [current]);

  return { box, shown };
}
