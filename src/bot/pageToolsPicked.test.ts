import { describe, expect, it } from "vitest";
import { firstTools, MAX_TOOLS, pickedTools } from "./agent";
import { PAGE_ACTION_TOOLS } from "./pageActions";
import type { AgentTool } from "./types";

/** A site with more tools than fit: AI Agent's WordPress tools (one saves the settings) and a plugin's. */
const tool = (name: string, label: string, description = ""): AgentTool => ({ name, label, description, input_schema: null, readonly: false, destructive: false });
const siteTools: AgentTool[] = [
  tool("wordpress/update-settings", "Change the site settings", "Change the site title, tagline, timezone and other settings."),
  tool("wordpress/run-api-function", "Run API Function", "Call the WordPress REST API."),
  tool("wordpress/run-api-read", "Read API", "Read the WordPress REST API."),
  ...Array.from({ length: 12 }, (_, i) => tool(`wordpress/tool-${i}`, `WordPress tool ${i}`)),
  ...Array.from({ length: 12 }, (_, i) => tool(`reinvent-media-cleanup/tool-${i}`, `Media Cleanup tool ${i}`)),
];
const all = [...PAGE_ACTION_TOOLS, ...siteTools];
const pageNames = PAGE_ACTION_TOOLS.map((item) => item.name);

describe("the page tools are always offered on a page that has them (Fix bug's check after 4c7738c)", () => {
  it("sends page/fill and page/check on Settings › General for \"set the tagline\", not only the saving settings tool", () => {
    expect(all.length).toBeGreaterThan(MAX_TOOLS);
    const sent = firstTools(all, [], [], 'set the tagline to "QA tagline"', "options-general").map((item) => item.name);
    expect(sent).toEqual(expect.arrayContaining(pageNames));
    expect(sent).toContain("wordpress/update-settings");
    expect(sent.length).toBeLessThanOrEqual(MAX_TOOLS);
  });

  it("keeps them after the model picks an app", () => {
    const sent = pickedTools(all, "reinvent-media-cleanup", [], "clean up the media")!.map((item) => item.name);
    expect(sent).toEqual(expect.arrayContaining(pageNames));
    expect(sent.length).toBeLessThanOrEqual(MAX_TOOLS);
  });
});
