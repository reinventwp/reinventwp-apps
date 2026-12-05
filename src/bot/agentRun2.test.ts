import { describe, expect, it, vi } from "vitest";
import { APP_PICKER, askedElsewhere, mergeRepeats, FIRST_MATCHES, firstTools, MAX_TOOLS, matchingTools, pluginSwitches, REST_TOOL, restLine, runAgentLoop, screenApp, settleOptionalSteps, stepLine, turnOnGroup } from "./agent";
import { pageLabel } from "./pageContext";
import type { AgentTool, AgentToolCall } from "./types";

// Fixes from the CEO's run 2 (12-04): REST steps in words (#22, #19), one Turn it on card (#45, #50).
const REST: AgentTool = { name: "wordpress/run-api-function", label: "Run API Function", description: "", input_schema: null, readonly: false, destructive: true, siteChecks: true };
const rest = (method: string, route: string, result: unknown = null, extra = {}) => ({ id: "s", name: REST.name, input: { route, method }, result, ...extra });

describe("REST API steps in words", () => {
  it("names what was read or changed, never 'Ran 0 API Function'", () => {
    expect(restLine(rest("GET", "/wp/v2/posts?search=accessibility", [{ id: 1 }, { id: 2 }]))?.done).toBe("Read 2 posts");
    expect(restLine(rest("GET", "/wp/v2/posts/760", { id: 760, title: { rendered: "Test" } }))?.done).toBe('Read the post "Test"');
    // A new tag answers with its own "count": 0; that's no count of steps (#22).
    expect(stepLine(rest("POST", "/wp/v2/tags", { id: 260, name: "qa-test", count: 0 }), REST).text).toBe('Created the tag "qa-test"');
    expect(stepLine(rest("POST", "/wp/v2/posts/2135", { id: 2135, title: { rendered: "QA draft" } }), REST).text).toBe('Changed the post "QA draft"');
    expect(restLine(rest("DELETE", "/wp/v2/posts/12", { id: 12, status: "trash", title: { rendered: "Old" } }))?.done).toBe('Moved the post "Old" to the trash');
    expect(restLine(rest("POST", "/wp/v2/settings", {}))?.done).toBe("Changed the settings");
    expect(restLine(rest("GET", "/wp/v2/users/me", { id: 1, name: "Demo" }))?.done).toBe("Read your profile");
    expect(restLine(rest("GET", "/rank-math/v1/whatever", {}))?.done).toBe("Read site data");
    // The read-only twin has no method: always a read.
    expect(restLine({ id: "r", name: "wordpress/read-api-function", input: { route: "/wp/v2/posts?_fields=id,title" }, result: [{ id: 1 }, { id: 2 }, { id: 3 }] })?.done).toBe("Read 3 posts");
  });

  it("says what was declined, and keeps a failed call's error", () => {
    expect(stepLine(rest("POST", "/wp/v2/posts/2135", null, { declined: true }), REST).text).toBe("Declined: change post 2135");
    expect(stepLine(rest("POST", "/wp/v2/tags", null, { error: "Not allowed." }), REST).status).toBe("failed");
    expect(restLine({ id: "x", name: "reinvent-media-cleanup/scan", input: {}, result: null })).toBeNull();
  });

  it("lets a Reinvent plugin's tools win, with its last result (C25, run 3)", () => {
    const tool = (name: string, label: string, description: string, off = false): AgentTool => ({ name, label, description, input_schema: null, readonly: true, destructive: false, ...(off && { off: true }) });
    const tools = [
      tool("wordpress/wp-audit-media", "Check images in the media library", 'For questions like "which images aren\'t used?": a quick check of every image.'),
      tool("reinvent-media-cleanup/get-status", "Check Media Cleanup status", "Shows when the last scan finished and how many unused files it found.", true),
      tool("reinvent-media-cleanup/list-unused", "List unused files", "Lists the unused images and files found by the last finished scan.", true),
    ];
    const names = matchingTools(tools, "which images are not used anywhere?").map((item) => item.name);
    expect(names.slice(0, 2)).toEqual(["reinvent-media-cleanup/get-status", "reinvent-media-cleanup/list-unused"]);
    expect(names).toContain("wordpress/wp-audit-media");
  });

  it("shows the same read once with its count (C27, run 3)", () => {
    const view = (id: string, text: string, extra = {}) => ({ id, name: "wordpress/read-api-function", text, status: "done" as const, ...extra });
    const merged = mergeRepeats([view("a", "Read 9 media items"), view("b", "Read 9 media items"), view("c", "Read 9 media items"), view("d", "Read 2 posts")]);
    expect(merged.map((item) => item.text)).toEqual(["Read 9 media items (3 calls)", "Read 2 posts"]);
    // Changes keep a line each (each has its own Undo).
    expect(mergeRepeats([view("a", "Changed the post", { undoUrl: "/u" }), view("b", "Changed the post", { undoUrl: "/u" })])).toHaveLength(2);
  });

  it("never claims a change that didn't happen (D32, run 3)", () => {
    // Get function details only reads how a route works: its POST /wp/v2/users created nothing.
    const details = { id: "d", name: "wordpress/get-function-details", input: { route: "/wp/v2/users", method: "POST" }, result: { route: "/wp/v2/users", methods: ["POST"], args: {} } };
    expect(restLine(details)?.done).toBe("Looked up how to create a user");
    expect(stepLine(details).text).toBe("Looked up how to create a user");
    // Another tool that happens to take a route isn't read as a REST call.
    expect(restLine({ id: "o", name: "other-plugin/route-info", input: { route: "/wp/v2/users", method: "POST" }, result: null })).toBeNull();
    // A REST error passed on as the result is a failure, not "Deleted the tag" (and no Undo).
    const missing = rest("DELETE", "/wp/v2/tags/5", { code: "rest_no_route", message: "No route was found.", data: { status: 404 } }, { undo: "/usage" });
    const view = stepLine(missing, REST);
    expect(view.status).toBe("failed");
    expect(view.undoUrl).toBeUndefined();
    const auto = rest("POST", "/wp/v2/posts/9", { code: "rest_post_invalid_id", message: "Invalid post ID.", data: { status: 404 } }, { auto: { text: "Changed the post: X", url: "/usage" } });
    expect(stepLine(auto, REST).status).toBe("failed");
  });
});

describe("One Turn it on card per plugin", () => {
  const tool = (name: string, label: string, off = true): AgentTool => ({ name, label, description: "", input_schema: null, readonly: true, destructive: false, ...(off && { off: true }) });
  const SIZE = tool("reinvent-database-cleaner/get-size", "Get database size");
  const TABLES = tool("reinvent-database-cleaner/list-tables", "List tables");
  const ON = tool("reinvent-database-cleaner/get-status", "Get status", false);
  const ENV = tool("wordpress/get-environment-info", "Get Environment Info");
  const DB = tool("wordpress/wp-db-tables", "List Database Tables");

  it("names the plugin's other switched-off tools sent with the question", () => {
    expect(turnOnGroup(SIZE, [SIZE, TABLES, ON], [SIZE, TABLES, ON], []).map((item) => item.label)).toEqual(["Get database size", "List tables"]);
    const SET = { ...tool("reinvent-database-cleaner/set-settings", "Set settings"), readonly: false };
    // A read's card never switches on a change too (run 4, cases 45, 48, 50).
    expect(turnOnGroup(SIZE, [SET, SIZE, TABLES], [SET, SIZE, TABLES], []).map((item) => item.label)).toEqual(["Get database size", "List tables"]);
    // WordPress' own tools join only when called in the same step.
    expect(turnOnGroup(ENV, [ENV, DB], [ENV, DB], []).map((item) => item.label)).toEqual(["Get Environment Info"]);
    expect(turnOnGroup(ENV, [ENV, DB], [ENV, DB], [{ id: "c2", name: DB.name, input: {} }]).map((item) => item.label)).toEqual(["Get Environment Info", "List Database Tables"]);
  });

  it("asks once: Not now declines the plugin's other tools for this question with no second card", async () => {
    let n = 0;
    const ask = vi.fn(async () => (n++ === 0 ? { tool_calls: [{ id: "c1", name: SIZE.name, input: {} }] } : n === 2 ? { tool_calls: [{ id: "c2", name: TABLES.name, input: {} }] } : { answer: "OK." }));
    const turnOn = vi.fn(async () => null);
    const run = vi.fn();
    const outcome = await runAgentLoop({ tools: [SIZE, TABLES, ON], ask, run, approve: vi.fn(), turnOn, onProgress: () => undefined });
    expect(turnOn).toHaveBeenCalledTimes(1);
    expect((turnOn.mock.calls[0] as unknown as [AgentToolCall, AgentTool, AgentTool[]])[2].map((item) => item.name)).toEqual([SIZE.name, TABLES.name]);
    expect(run).not.toHaveBeenCalled();
    expect(outcome.steps.map((step) => step.declined)).toEqual([true, true]);
  });

  it("Turn it on turns on the whole group, and the next call runs with no card", async () => {
    let n = 0;
    const ask = vi.fn(async () => (n++ === 0 ? { tool_calls: [{ id: "c1", name: SIZE.name, input: {} }] } : n === 2 ? { tool_calls: [{ id: "c2", name: TABLES.name, input: {} }] } : { answer: "17 MB." }));
    const fresh = [{ ...SIZE, off: undefined }, { ...TABLES, off: undefined }, ON];
    const turnOn = vi.fn(async () => fresh);
    const run = vi.fn(async () => ({ result: { mb: 17 } }));
    await runAgentLoop({ tools: [SIZE, TABLES, ON], ask, run, approve: vi.fn(), turnOn, onProgress: () => undefined });
    expect(turnOn).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("A failed optional read once the answer came (#3, #6, #46)", () => {
  const VISITOR: AgentTool = { name: "wordpress/wp-get-rendered-page", label: "Read a page as a visitor gets it", description: "", input_schema: null, readonly: true, destructive: false };
  it("turns grey with plain words; a failed change stays red", () => {
    const steps = [
      { id: "a", name: VISITOR.name, input: { id: 760 }, result: null, error: "timed out" },
      rest("GET", "/wp/v2/posts/760", null, { error: "timed out" }),
      rest("POST", "/wp/v2/posts/760", null, { error: "Not allowed." }),
    ];
    const views = settleOptionalSteps(steps.map((step) => stepLine(step, step.name === VISITOR.name ? VISITOR : REST)), steps, [VISITOR, REST]);
    expect(views.map((view) => view.status)).toEqual(["skipped", "skipped", "failed"]);
    expect(views[0].text).toBe("Couldn't read a page as a visitor gets it, so answered without it");
    expect(views[1].text).toBe("Couldn't read post 760, so answered without it");
  });
});

describe("Plugin switches the assistant made (#36)", () => {
  it("tells which plugin went on or off, from the plugin tools or the REST API", () => {
    const steps = [
      { id: "a", name: "wordpress/wp-activate-plugin", input: { plugin: "reinvent-image-zoom/reinvent-image-zoom.php" }, result: { ok: true } },
      { id: "b", name: "wordpress/wp-deactivate-plugin", input: { plugin: "hello.php" }, result: { ok: true } },
      rest("POST", "/wp/v2/plugins/reinvent-alt-text%2Freinvent-alt-text", {}, { input: { route: "/wp/v2/plugins/reinvent-alt-text%2Freinvent-alt-text", method: "POST", data: { status: "active" } } }),
      { id: "d", name: "wordpress/wp-activate-plugin", input: { plugin: "x/x.php" }, result: null, declined: true as const },
    ];
    const ACTIVATE: AgentTool = { name: "wordpress/wp-activate-plugin", label: "Activate Plugin", description: "", input_schema: null, readonly: false, destructive: true };
    expect(stepLine(steps[0], ACTIVATE).text).toBe("Activated Reinvent Image Zoom");
    expect(pluginSwitches(steps)).toEqual([
      { slug: "reinvent-image-zoom", state: "active" },
      { slug: "hello", state: "inactive" },
      { slug: "reinvent-alt-text", state: "active" },
    ]);
  });
});

describe("Undo on every journaled change", () => {
  it("shows Undo on an approved change, not only on Auto's", () => {
    const view = stepLine(rest("POST", "/wp/v2/posts/2135", { id: 2135, title: { rendered: "QA draft" } }, { undo: "/wp-admin/admin.php?page=rwpai-settings&path=mcp" }), REST);
    expect(view).toMatchObject({ text: 'Changed the post "QA draft"', undoUrl: "/wp-admin/admin.php?page=rwpai-settings&path=mcp" });
    expect(stepLine(rest("POST", "/wp/v2/posts/2135", null, { declined: true, undo: "/x" }), REST).undoUrl).toBeUndefined();
  });
});

describe("The first request on a big site carries the tools that fit the question (#18, #26, #42)", () => {
  const tool = (name: string, label: string, description = ""): AgentTool => ({ name, label, description, input_schema: null, readonly: true, destructive: false });
  const AUDIT_POSTS = tool("wordpress/wp-audit-posts", "Check posts for missing parts", 'For questions like "which posts have no featured image?": checks every post and answers with counts and a list of the ones missing a featured image, an excerpt, an SEO description.');
  const AUDIT_MEDIA = tool("wordpress/wp-audit-media", "Check images in the media library", 'For questions like "which images are missing alt text?", "which images aren\'t used?" or "what are my biggest images?": checks every image.');
  const SPEED = tool("wordpress/wp-site-speed", "Check what slows the site", 'For "my site feels slow": the facts in one call: WordPress and PHP versions, active plugins, caching, database size.');
  const HEALTH = tool("wordpress/wp-site-health", "Check Site Health", 'For "does site health show any problems?": runs WordPress\' own Site Health checks.');
  const filler = Array.from({ length: 40 }, (_, i) => tool(`wordpress/wp-thing-${i}`, `Thing ${i}`, "Does a thing with settings."));
  const AFI = tool("reinvent-auto-featured-image/fill", "Fill featured images", "Gives posts without a featured image one from their content.");
  const ALL = [...filler, tool("wordpress/wp-list-posts", "List posts", "Lists posts."), AFI, AUDIT_POSTS, AUDIT_MEDIA, SPEED, HEALTH];

  it("puts the matching checks before the app picker, best first", () => {
    const names = (question: string) => firstTools(ALL, [], [], question).map((item) => item.name);
    expect(names("which posts have no featured image?")[0]).toBe(AUDIT_POSTS.name);
    expect(names("which images are missing alt text?")[0]).toBe(AUDIT_MEDIA.name);
    expect(names("my site feels slow, what can i check?")[0]).toBe(SPEED.name);
    expect(names("does site health show any problems?")[0]).toBe(HEALTH.name);
    expect(names("which posts have no featured image?").slice(-1)).toEqual([APP_PICKER]);
  });

  it("sends only the picker for a question no tool clearly fits, and never more than the limit", () => {
    expect(firstTools(ALL, [], [], "hello there").map((item) => item.name)).toEqual([APP_PICKER]);
    expect(matchingTools(ALL, "thing settings thing")).toHaveLength(FIRST_MATCHES);
    const page = ALL.slice(0, 15).map((item) => item.name);
    expect(firstTools(ALL, page, [], "which posts have no featured image?")).toHaveLength(MAX_TOOLS);
  });
});

describe("Questions asked on another screen (#2)", () => {
  it("say which screen they were asked on, only when it differs from the open one", () => {
    const here = 'the post "TTS" (ID 760)';
    expect(askedElsewhere("what page are we on?", 'the post "Add a Listen Button" (ID 772)', here)).toBe(
      '(Asked on another screen: the post "Add a Listen Button" (ID 772). That answer was about that screen; the page context now is a different one.)\nwhat page are we on?',
    );
    expect(askedElsewhere("what page are we on?", here, here)).toBe("what page are we on?");
    expect(askedElsewhere("hi", undefined, here)).toBe("hi");
  });

  it("names a post screen by its title and ID, any other by its heading", () => {
    expect(pageLabel({ url: "", screen: "post (post)", title: "Edit Post", text: "", controls: [], post: { id: 760, type: "post", title: "TTS", status: "publish", content: "", length: 0, words: 0, slug: "test" } })).toBe('the post "TTS" (ID 760)');
    expect(pageLabel({ url: "", screen: "plugins", title: "Plugins", text: "", controls: [] })).toBe("Plugins (plugins)");
    expect(pageLabel(null)).toBe("");
  });
});

describe("No app-picker round (speed plan item 2)", () => {
  const tool = (name: string, label: string, off = false): AgentTool => ({ name, label, description: "", input_schema: null, readonly: true, destructive: false, ...(off && { off: true }) });
  const wp = Array.from({ length: 30 }, (_, i) => tool(`wordpress/wp-thing-${i}`, `Thing ${i}`));
  const PLUGINS = tool("wordpress/wp-list-plugins", "List plugins");
  const UPDATES = tool("wordpress/wp-list-updates", "List updates");
  const REST_API = tool(REST_TOOL, "Run API Function");
  const READ_API = tool("wordpress/read-api-function", "Read through the REST API");
  const OFF = tool("wordpress/wp-off", "Plugins off", true);
  const others = Array.from({ length: 10 }, (_, i) => tool(`reinvent-watermark/tool-${i}`, `Watermark ${i}`));
  const ALL = [...wp, PLUGINS, UPDATES, REST_API, READ_API, OFF, ...others];

  it("fills the first request from the open WordPress screen, best match first, with the REST tool and the picker", () => {
    const sent = firstTools(ALL, [], [], "which plugins have updates?", "plugins");
    expect(sent).toHaveLength(MAX_TOOLS);
    expect(sent.slice(0, 4).map((item) => item.name).sort()).toEqual([READ_API.name, REST_TOOL, PLUGINS.name, UPDATES.name].sort());
    expect(sent.map((item) => item.name)).not.toContain(OFF.name);
    expect(sent.slice(-1)[0].name).toBe(APP_PICKER);
    expect(screenApp("edit (post)")).toBe("wordpress");
    expect(screenApp("tools_page_rwpdc-cleaner")).toBeNull();
  });

  it("asks once with that list and sends the same list again after a tool ran", async () => {
    const lists: string[][] = [];
    let n = 0;
    const ask = vi.fn(async (_steps: unknown, sent: AgentTool[]) => {
      lists.push(sent.map((item) => item.name));
      return n++ === 0 ? { tool_calls: [{ id: "c1", name: UPDATES.name, input: {} }] } : { answer: "2 updates." };
    });
    const run = vi.fn(async () => ({ result: [{ plugin: "a" }, { plugin: "b" }] }));
    await runAgentLoop({ tools: ALL, question: "which plugins have updates?", screen: "plugins", ask, run, approve: vi.fn(), onProgress: () => undefined });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(lists[1]).toEqual(lists[0]);
  });
});
