import { describe, expect, it } from "vitest";
import { infoUrl, readShots } from "./shots";

describe("an app's screenshots from WordPress.org", () => {
  it("asks WordPress.org for one plugin's screenshots only", () => {
    const url = new URL(infoUrl("reinvent-media-cleanup"));
    expect(url.origin + url.pathname).toBe("https://api.wordpress.org/plugins/info/1.2/");
    expect(url.searchParams.get("action")).toBe("plugin_information");
    expect(url.searchParams.get("request[slug]")).toBe("reinvent-media-cleanup");
    expect(url.searchParams.get("request[fields][screenshots]")).toBe("1");
    expect(url.searchParams.get("request[fields][sections]")).toBe("0");
  });

  it("reads them in their order, with plain captions", () => {
    const answer = {
      screenshots: {
        "10": { src: "https://ps.w.org/x/assets/screenshot-10.png?rev=1", caption: "Ten" },
        "2": { src: "https://ps.w.org/x/assets/screenshot-2.png?rev=1", caption: "<p>Review &amp; <em>undo</em></p>" },
        "1": { src: "https://ps.w.org/x/assets/screenshot-1.png?rev=1", caption: "Home" },
      },
    };
    expect(readShots(answer)).toEqual([
      { src: "https://ps.w.org/x/assets/screenshot-1.png?rev=1", caption: "Home" },
      { src: "https://ps.w.org/x/assets/screenshot-2.png?rev=1", caption: "Review & undo" },
      { src: "https://ps.w.org/x/assets/screenshot-10.png?rev=1", caption: "Ten" },
    ]);
  });

  it("takes pictures from WordPress.org's own servers only", () => {
    const answer = { screenshots: { "1": { src: "https://example.com/a.png", caption: "" }, "2": { src: "http://ps.w.org/x/assets/a.png", caption: "" }, "3": { src: "https://ps.w.org/x/assets/ok.png" } } };
    expect(readShots(answer)).toEqual([{ src: "https://ps.w.org/x/assets/ok.png", caption: "" }]);
  });

  it("gives none for a plugin that is not on WordPress.org, or an answer in another shape", () => {
    expect(readShots({ error: "Plugin not found." })).toEqual([]);
    expect(readShots({ screenshots: [] })).toEqual([]);
    expect(readShots(null)).toEqual([]);
    expect(readShots("nothing")).toEqual([]);
  });
});
