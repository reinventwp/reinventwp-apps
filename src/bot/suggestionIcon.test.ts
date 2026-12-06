import { describe, expect, it } from "vitest";
import { suggestionIcon } from "./suggestionIcon";

describe("suggestionIcon (task #1245)", () => {
  it("keeps a full http(s) URL", () => {
    expect(suggestionIcon("https://reinventwp.com/images/plugins/ai-agent/icon-256x256.png")).toBe("https://reinventwp.com/images/plugins/ai-agent/icon-256x256.png");
    expect(suggestionIcon(" http://localhost:3004/images/plugins/ai-agent/icon-256x256.png ")).toBe("http://localhost:3004/images/plugins/ai-agent/icon-256x256.png");
  });

  it("shows no icon for older answers without one, or anything that isn't a full URL", () => {
    expect(suggestionIcon(undefined)).toBe("");
    expect(suggestionIcon("")).toBe("");
    expect(suggestionIcon("/images/plugins/ai-agent/icon-256x256.png")).toBe("");
    expect(suggestionIcon("//evil.example/x.png")).toBe("");
    expect(suggestionIcon("javascript:alert(1)")).toBe("");
    expect(suggestionIcon(42)).toBe("");
  });
});
