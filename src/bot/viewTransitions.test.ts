import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { quietViewTransitions, SKIP_KEY, skipNextViewTransition } from "./viewTransitions";

/** A window with sessionStorage and event listeners the test can fire. */
function fakeWindow() {
  const store = new Map<string, string>();
  const handlers = new Map<string, Set<(event: unknown) => void>>();
  const win = {
    sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    addEventListener: (type: string, handler: (event: unknown) => void) => handlers.set(type, new Set([...(handlers.get(type) ?? []), handler])),
    removeEventListener: (type: string, handler: (event: unknown) => void) => void handlers.get(type)?.delete(handler),
  } as unknown as Window;
  const fire = (type: string, event: unknown) => handlers.get(type)?.forEach((handler) => handler(event));
  return { win, store, fire };
}

const transition = () => ({ ready: Promise.resolve(), finished: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition: vi.fn() });

describe("the hub's page changes skip wp-admin's transition (run 3, cases 72 and 76)", () => {
  it("a page change that didn't happen gives the transition back: the admin's own next navigation keeps it", () => {
    const { win, store, fire } = fakeWindow();
    const undo = skipNextViewTransition(win);
    expect(store.has(SKIP_KEY)).toBe(true);
    undo();
    expect(store.has(SKIP_KEY)).toBe(false);

    const outgoing = transition();
    fire("pageswap", { viewTransition: outgoing });
    expect(outgoing.skipTransition).not.toHaveBeenCalled();
    quietViewTransitions(win);
    const incoming = transition();
    fire("pagereveal", { viewTransition: incoming });
    expect(incoming.skipTransition).not.toHaveBeenCalled();
  });

  it("is set up in leaving(), so a page/click that leaves or saves is covered like page/open, and undone when the page stays", () => {
    const source = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(source).toMatch(/leaving: \(line, pending\) => \{[\s\S]{0,400}?keepTransition = skipNextViewTransition\(window\);/);
    expect(source).toMatch(/stayed: \(\) => \{\s*keepTransition\?\.\(\);/);
    expect(source).toMatch(/navigate: \(target\) => window\.location\.assign\(target\.href\),/);
  });
});
