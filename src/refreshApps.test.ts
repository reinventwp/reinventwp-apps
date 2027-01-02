import { afterEach, describe, expect, it, vi } from "vitest";
import { readApps, refreshApps } from "./refreshApps";

const page = (data: string) => `<html><script id="reinventwp-apps-js-before">\nwindow.reinventwpApps = ${data};\n//# sourceURL=reinventwp-apps-js-before\n</script><p>{x};</p></html>`;

afterEach(() => vi.unstubAllGlobals());

describe("refreshApps", () => {
  it("reads the apps the page prints, also with a closing brace and semicolon in a text", () => {
    expect(readApps(page('{"apps":[{"slug":"a","description":"Use {name}; done"}],"site_name":"S"}'))).toEqual([{ slug: "a", description: "Use {name}; done" }]);
  });

  it("is null for the sign-in page, a broken list and a list that isn't one", () => {
    expect(readApps("<html>Log in</html>")).toBeNull();
    expect(readApps(page('{"apps":[}'))).toBeNull();
    expect(readApps(page('{"apps":{}}'))).toBeNull();
  });

  it("is null when the request fails, so the button can follow its link", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await refreshApps("/x")).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, text: async () => page('{"apps":[]}') }));
    expect(await refreshApps("/x")).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => page('{"apps":[]}') }));
    expect(await refreshApps("/x")).toEqual([]);
  });
});
