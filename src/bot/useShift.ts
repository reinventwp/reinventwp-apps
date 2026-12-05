import { useEffect, useState } from "react";

/** Narrower than this, the panel covers the page instead of pushing it aside. */
export const SHIFT_MIN_WIDTH = 900;

/** On <html> while the open panel sits beside the page; `--rwpbot-beside` then holds the room it takes. */
export const BESIDE_CLASS = "rwpbot-beside";
export const BESIDE_VAR = "--rwpbot-beside";
/** On <html> while the admin drags the panel's edge: the page follows the pointer without easing. */
export const BESIDE_LIVE_CLASS = "rwpbot-beside-live";

/**
 * wp-admin layouts that are `position: fixed` (or absolute to the whole window), so a margin on #wpcontent doesn't
 * move them: the block editor's frame (posts, pages, widgets: top bar, canvas, settings sidebar), the site editor,
 * and the admin footer. Each gets its right edge moved in by the panel's room, so the whole layout gets narrower.
 */
export const FIXED_LAYOUTS = [".interface-interface-skeleton", "#site-editor.edit-site", "#wpfooter"];

/** The stylesheet behind BESIDE_CLASS; inert until the class is on <html>. */
export const BESIDE_CSS =
  `${FIXED_LAYOUTS.map((selector) => `html.${BESIDE_CLASS} ${selector}`).join(",")}{right:var(${BESIDE_VAR});transition:right .2s ease}` +
  `${FIXED_LAYOUTS.map((selector) => `html.${BESIDE_LIVE_CLASS} ${selector}`).join(",")}{transition:none}`;

const STYLE_ID = "rwpbot-beside-style";

/** Puts the page-wide "beside" state on <html> (class + room), or takes it off. */
export function setBeside(root: Pick<HTMLElement, "classList" | "style">, room: number | null): void {
  if (room === null) {
    root.classList.remove(BESIDE_CLASS);
    root.style.removeProperty(BESIDE_VAR);
    return;
  }
  root.style.setProperty(BESIDE_VAR, `${room}px`);
  root.classList.add(BESIDE_CLASS);
}

/**
 * Makes room for the open panel by narrowing `selector` (its right margin), the way the Apps
 * page grid used to, and the page's fixed layouts (FIXED_LAYOUTS: the block and site editors) with it;
 * restores the element's own margin on close. `live` (while the admin drags the panel's edge): no easing, so the page
 * follows the pointer.
 */
export function useShift(selector: string | undefined, open: boolean, width: number, live = false): void {
  useEffect(() => {
    const element = selector ? document.querySelector<HTMLElement>(selector) : null;
    if (!element || !open) return undefined;
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = BESIDE_CSS;
      document.head.appendChild(style);
    }
    const root = document.documentElement;
    const previous = { margin: element.style.marginRight, transition: element.style.transition };
    const apply = () => {
      const wide = window.innerWidth >= SHIFT_MIN_WIDTH;
      element.style.transition = live ? "none" : "margin-right 0.2s ease";
      root.classList.toggle(BESIDE_LIVE_CLASS, live);
      element.style.marginRight = wide ? `${width}px` : previous.margin;
      setBeside(root, wide ? width : null);
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      element.style.marginRight = previous.margin;
      element.style.transition = previous.transition;
      root.classList.remove(BESIDE_LIVE_CLASS);
      setBeside(root, null);
    };
  }, [selector, open, width, live]);
}

/** The left edge and width of `selector` (else the viewport), kept up to date, to centre the ask bar over it. */
export function useAnchor(selector: string | undefined): { left: number; width: number } {
  const [box, setBox] = useState({ left: 0, width: typeof window === "undefined" ? 0 : window.innerWidth });

  useEffect(() => {
    const element = selector ? document.querySelector<HTMLElement>(selector) : null;
    const measure = () => {
      const rect = element?.getBoundingClientRect();
      setBox(rect ? { left: rect.left, width: rect.width } : { left: 0, width: window.innerWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = element && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (element) observer?.observe(element);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [selector]);

  return box;
}
