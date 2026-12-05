/**
 * wp-admin turns on cross-document view transitions (since WordPress 7.0, wp-includes/view-transitions.php). When the hub
 * navigated (page/open, a click that leaves the page), Chrome aborted the transition on the new page with an
 * unhandled "InvalidStateError: Transition was aborted because of invalid state. Page already revealed", which the
 * dev server shows as a full-page overlay (run 3, cases 72 and 76). So the hub skips the transition for its own
 * navigation (on the old page, so the new one gets none), and never leaves a transition's promises unhandled.
 */

/** sessionStorage: when the hub last navigated, so the new page skips a transition it still gets. */
export const SKIP_KEY = "rwpbot-skip-view-transition";
const SKIP_MS = 60_000;

interface TransitionLike {
  skipTransition?: () => void;
  ready?: Promise<unknown>;
  finished?: Promise<unknown>;
  updateCallbackDone?: Promise<unknown>;
}

type TransitionEvent = Event & { viewTransition?: TransitionLike | null };

/** Handles the transition's promises (an aborted one rejects them) and skips it when asked. */
export function quietTransition(transition: TransitionLike | null | undefined, skip: boolean): void {
  if (!transition) return;
  for (const promise of [transition.ready, transition.finished, transition.updateCallbackDone]) promise?.catch(() => undefined);
  if (!skip) return;
  try {
    transition.skipTransition?.();
  } catch {
    // Already finished or skipped.
  }
}

/**
 * Before the hub's own navigation (page/open, or a page/click that leaves or saves): this page's outgoing transition
 * is skipped. Returns the undo for when the page stays (a click that didn't leave), so the admin's own next
 * navigation keeps wp-admin's transition.
 */
export function skipNextViewTransition(win: Window): () => void {
  try {
    win.sessionStorage.setItem(SKIP_KEY, String(Date.now()));
  } catch {
    // Private mode: the old page's skip below still covers it.
  }
  const skip = (event: Event) => quietTransition((event as TransitionEvent).viewTransition, true);
  win.addEventListener("pageswap", skip, { once: true });
  return () => {
    win.removeEventListener("pageswap", skip);
    try {
      win.sessionStorage.removeItem(SKIP_KEY);
    } catch {
      // Nothing kept.
    }
  };
}

/** Once, as bot.js starts: every transition's promises are handled; the one after the hub's navigation is skipped. */
export function quietViewTransitions(win: Window): void {
  win.addEventListener("pageswap", (event) => quietTransition((event as TransitionEvent).viewTransition, false));
  win.addEventListener("pagereveal", (event) => {
    let skip = false;
    try {
      const at = Number(win.sessionStorage.getItem(SKIP_KEY));
      skip = at > 0 && Date.now() - at < SKIP_MS;
      win.sessionStorage.removeItem(SKIP_KEY);
    } catch {
      // No storage: nothing to skip.
    }
    quietTransition((event as TransitionEvent).viewTransition, skip);
  });
}
