import { useCallback, useEffect, useState } from "react";
import { MINIMIZED_KEY } from "./storedFlag";

/** Where the closed assistant sits: the ask bar at the bottom centre, or a chat button in a bottom corner. */
export type Placement = "bar" | "right" | "left";

export const PLACEMENTS: Placement[] = ["bar", "right", "left"];

/** The admin's choice from the settings dialog, kept in this browser. */
export const PLACEMENT_KEY = "reinventwp-assistant-placement";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

/**
 * The saved placement. Before the setting existed, minimizing saved MINIMIZED_KEY, which means the
 * button on the right. Blocked storage (private mode, policies) gives the default bar.
 */
export function readPlacement(storage: Storage | undefined): Placement {
  try {
    const saved = storage?.getItem(PLACEMENT_KEY);
    if (saved && (PLACEMENTS as string[]).includes(saved)) return saved as Placement;
    return storage?.getItem(MINIMIZED_KEY) === "1" ? "right" : "bar";
  } catch {
    return "bar";
  }
}

/** Saves the placement and drops the old minimized flag; best effort, so blocked storage only loses it on reload. */
export function writePlacement(storage: Storage | undefined, placement: Placement): void {
  try {
    storage?.setItem(PLACEMENT_KEY, placement);
    storage?.removeItem(MINIMIZED_KEY);
  } catch {
    // Keep the in-memory value.
  }
}

const browserStorage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

/** The placement, remembered in localStorage across reloads and admin pages. */
export default function usePlacement(): [Placement, (placement: Placement) => void] {
  const [placement, setPlacement] = useState<Placement>(() => readPlacement(browserStorage()));

  const update = (next: Placement) => {
    setPlacement(next);
    writePlacement(browserStorage(), next);
  };

  return [placement, update];
}

/** How the open chat panel sits: beside the page (the page narrows to make room) or over it. */
export type PanelMode = "beside" | "over";

export const PANEL_MODES: PanelMode[] = ["beside", "over"];

export const PANEL_MODE_KEY = "reinventwp-assistant-panel";

/** The saved panel mode; "beside" (the page makes room) when nothing valid is saved or storage is blocked. */
export function readPanelMode(storage: Storage | undefined): PanelMode {
  try {
    return storage?.getItem(PANEL_MODE_KEY) === "over" ? "over" : "beside";
  } catch {
    return "beside";
  }
}

/** Saves the panel mode; best effort. */
export function writePanelMode(storage: Storage | undefined, mode: PanelMode): void {
  try {
    storage?.setItem(PANEL_MODE_KEY, mode);
  } catch {
    // Keep the in-memory value.
  }
}

/** The panel mode, remembered in localStorage across reloads and admin pages. */
export function usePanelMode(): [PanelMode, (mode: PanelMode) => void] {
  const [mode, setMode] = useState<PanelMode>(() => readPanelMode(browserStorage()));

  const update = (next: PanelMode) => {
    setMode(next);
    writePanelMode(browserStorage(), next);
  };

  return [mode, update];
}

/**
 * The panel's width beside the page (operator, 12-05): the admin drags its left edge, and the page narrows with it.
 * Kept in this browser like the placement; on screen it's always clamped to the window, so a smaller window never
 * loses the page, and a larger one gets the chosen width back.
 */
export const BESIDE_WIDTH_KEY = "reinventwp-assistant-beside-width";

/** The panel's width beside the page until the admin drags its edge (and after a double-click on it). */
export const BESIDE_DEFAULT_WIDTH = 400;

/** The narrowest the panel gets beside the page. */
export const BESIDE_MIN_WIDTH = 320;

/** The widest the panel gets, as a share of the window, so the page keeps most of it. */
export const BESIDE_MAX_SHARE = 0.55;

/** How far one arrow key press moves the edge (Shift: four times as far). */
export const BESIDE_STEP = 16;

/** The width that fits a window `viewport` px wide: between BESIDE_MIN_WIDTH and BESIDE_MAX_SHARE of it. */
export function clampBesideWidth(width: number, viewport: number): number {
  const max = Math.max(BESIDE_MIN_WIDTH, Math.floor(viewport * BESIDE_MAX_SHARE));
  const wanted = Number.isFinite(width) ? Math.round(width) : BESIDE_DEFAULT_WIDTH;
  return Math.min(max, Math.max(BESIDE_MIN_WIDTH, wanted));
}

/** The saved width, unclamped (the window decides later); the default when nothing valid is saved or storage is blocked. */
export function readBesideWidth(storage: Storage | undefined): number {
  try {
    const saved = Number(storage?.getItem(BESIDE_WIDTH_KEY));
    return Number.isFinite(saved) && saved >= BESIDE_MIN_WIDTH ? Math.round(saved) : BESIDE_DEFAULT_WIDTH;
  } catch {
    return BESIDE_DEFAULT_WIDTH;
  }
}

/** Saves the width; the default is saved as nothing, so a reset follows a later change of the default. Best effort. */
export function writeBesideWidth(storage: Storage | undefined, width: number): void {
  try {
    if (width === BESIDE_DEFAULT_WIDTH) storage?.removeItem(BESIDE_WIDTH_KEY);
    else storage?.setItem(BESIDE_WIDTH_KEY, String(Math.round(width)));
  } catch {
    // Keep the in-memory value.
  }
}

/** The width after a key on the focused edge: Left widens, Right narrows, Home/End go to the extremes; null for other keys. */
export function besideWidthForKey(width: number, key: string, shift: boolean, viewport: number): number | null {
  const step = shift ? BESIDE_STEP * 4 : BESIDE_STEP;
  if (key === "ArrowLeft") return clampBesideWidth(width + step, viewport);
  if (key === "ArrowRight") return clampBesideWidth(width - step, viewport);
  if (key === "Home") return BESIDE_MIN_WIDTH;
  if (key === "End") return clampBesideWidth(Number.MAX_SAFE_INTEGER, viewport);
  return null;
}

export interface BesideWidth {
  /** The width on screen now: the saved one, clamped to the window. */
  width: number;
  /** Shows a width at once (clamped); `save` also keeps it (on release, or on each key press). */
  set: (width: number, save?: boolean) => void;
  /** Back to the default width (double-click on the edge). */
  reset: () => void;
}

/** The panel's width beside the page, remembered in localStorage and kept inside the window when it's resized. */
export function useBesideWidth(): BesideWidth {
  const [wanted, setWanted] = useState(() => readBesideWidth(browserStorage()));
  const [viewport, setViewport] = useState(() => (typeof window === "undefined" ? 1440 : window.innerWidth));

  useEffect(() => {
    const measure = () => setViewport(window.innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const set = useCallback((width: number, save = false) => {
    const next = clampBesideWidth(width, window.innerWidth);
    setWanted(next);
    if (save) writeBesideWidth(browserStorage(), next);
  }, []);

  const reset = useCallback(() => {
    setWanted(BESIDE_DEFAULT_WIDTH);
    writeBesideWidth(browserStorage(), BESIDE_DEFAULT_WIDTH);
  }, []);

  return { width: clampBesideWidth(wanted, viewport), set, reset };
}
