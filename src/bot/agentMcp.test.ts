import { afterEach, describe, expect, it, vi } from "vitest";
import { appPicker, OFF_NOTE, parseTools, pickedTools, rankTools, runAgentLoop, runAgentTool, toolsForService, turnOnAgentTools } from "./agent";
import type { AgentStep, AgentTool } from "./types";

// AI Agent 1.1.0: the assistant uses the MCP page's tools and switches; a switched-off tool asks "Turn it on" first.
const wp = (name: string, label: string, off = false): AgentTool => ({
  name: `wordpress/${name}`,
  label,
  description: `${label}.`,
  input_schema: null,
  readonly: true,
  destructive: false,
  ...(off && { off: true }),
});
const SITE_INFO = wp("get-site-info", "Get site info");
const UPDATES = wp("wp-list-updates", "List available updates", true);
const PLUGINS = wp("wp-list-plugins", "List plugins", true);
const AGENT = { tools: "/bot/tools", run: "/bot/run", turnOn: "/bot/turn-on", nonce: "n1" };

afterEach(() => vi.unstubAllGlobals());

describe("MCP tools in the assistant (AI Agent 1.1.0)", () => {
  it("keeps the off flag from bot/tools, and tells the model a switched-off tool asks first", () => {
    const tools = parseTools({ tools: [{ ...SITE_INFO }, { ...UPDATES }] });
    expect(tools.map((tool) => tool.off === true)).toEqual([false, true]);
    const sent = toolsForService(tools);
    expect(sent[0].description).toBe("Get site info.");
    expect(sent[1].description).toBe(`List available updates. ${OFF_NOTE}`);
    expect(sent[1]).not.toHaveProperty("off");
  });

  it("ranks the tools that match the question first, on tools before switched-off ones", () => {
    const ranked = rankTools([SITE_INFO, PLUGINS, UPDATES, wp("wp-posts-search", "Search posts")], "Which plugins have updates?");
    expect(ranked.slice(0, 2).map((tool) => tool.name)).toEqual(["wordpress/wp-list-plugins", "wordpress/wp-list-updates"]);
    expect(rankTools([UPDATES, SITE_INFO]).map((tool) => tool.name)).toEqual(["wordpress/get-site-info", "wordpress/wp-list-updates"]);
  });

  it("sends a big app's best-matching tools after the pick", () => {
    const many = Array.from({ length: 40 }, (_, i) => wp(`tool-${i}`, `Tool ${i}`));
    const picked = pickedTools([...many, PLUGINS], "wordpress", [], "list my plugins") ?? [];
    expect(picked).toHaveLength(20);
    expect(picked[0].name).toBe("wordpress/wp-list-plugins");
  });

  it("names WordPress' own tools in the app picker", () => {
    const picker = appPicker([SITE_INFO, { ...SITE_INFO, name: "reinvent-watermark/get-status" }], []);
    expect(picker.description).toContain("WordPress (wordpress): WordPress itself");
  });

  it("asks Turn it on for a switched-off tool, then runs it with the fresh list", async () => {
    const asked: AgentTool[][] = [];
    const ask = vi.fn(async (_steps: AgentStep[], tools: AgentTool[]) => {
      asked.push(tools);
      return asked.length === 1 ? { tool_calls: [{ id: "c1", name: UPDATES.name, input: {} }] } : { answer: "2 updates." };
    });
    const run = vi.fn(async () => ({ result: { updates: 2 } }));
    const turnOn = vi.fn(async () => [SITE_INFO, { ...UPDATES, off: undefined }]);
    const approve = vi.fn(async () => true);
    const outcome = await runAgentLoop({ tools: [SITE_INFO, UPDATES], ask, run, approve, turnOn, onProgress: () => undefined });
    expect(turnOn).toHaveBeenCalledTimes(1);
    expect(approve).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
    expect(outcome.steps[0]).toMatchObject({ name: UPDATES.name, result: { updates: 2 } });
    // The next request sends the tool as on.
    expect(asked[1].find((tool) => tool.name === UPDATES.name)?.off).toBeFalsy();
    expect(outcome.reply).toEqual({ answer: "2 updates." });
  });

  it("records Not now as declined and never runs the tool", async () => {
    let n = 0;
    const ask = vi.fn(async () => (n++ === 0 ? { tool_calls: [{ id: "c1", name: UPDATES.name, input: {} }] } : { answer: "OK." }));
    const run = vi.fn();
    const outcome = await runAgentLoop({ tools: [SITE_INFO, UPDATES], ask, run, approve: vi.fn(), turnOn: async () => null, onProgress: () => undefined });
    expect(run).not.toHaveBeenCalled();
    expect(outcome.steps[0]).toMatchObject({ name: UPDATES.name, declined: true });
  });

  it("tells the model when turning it on failed", async () => {
    let n = 0;
    const ask = vi.fn(async () => (n++ === 0 ? { tool_calls: [{ id: "c1", name: UPDATES.name, input: {} }] } : { answer: "OK." }));
    const run = vi.fn();
    const turnOn = async () => {
      throw new Error("Turn on \"Let AI apps connect to this site\" first.");
    };
    const outcome = await runAgentLoop({ tools: [UPDATES], ask, run, approve: vi.fn(), turnOn, onProgress: () => undefined });
    expect(run).not.toHaveBeenCalled();
    expect(outcome.steps[0].error).toContain("Let AI apps connect");
  });

  // Item 3 (12-04): reads never show a card; a change's card says what happens to which item, in plain words.
  const REST = { ...wp("run-api-function", "Run API Function"), readonly: false, destructive: true, siteChecks: true };

  it("keeps AI Agent's per-call check from bot/tools, and doesn't send it to Services", () => {
    const [tool] = parseTools({ tools: [{ ...REST, siteChecks: undefined, approval: "site" }] });
    expect(tool.siteChecks).toBe(true);
    expect(toolsForService([tool])[0]).not.toHaveProperty("siteChecks");
  });

  it("runs a read through a site-checked tool at once, with no Approve card", async () => {
    let n = 0;
    const ask = vi.fn(async () => (n++ === 0 ? { tool_calls: [{ id: "c1", name: REST.name, input: { route: "/wp/v2/posts", method: "GET" } }] } : { answer: "3 posts." }));
    const run = vi.fn(async () => ({ result: [{ id: 1 }] }));
    const approve = vi.fn(async () => true);
    const outcome = await runAgentLoop({ tools: [REST], ask, run, approve, onProgress: () => undefined });
    expect(approve).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }), false, { turn: expect.any(String), step: 0 });
    expect(outcome.steps[0]).toMatchObject({ result: [{ id: 1 }] });
  });

  it("shows AI Agent's own words on the card for a change, then runs it approved", async () => {
    let n = 0;
    const call = { id: "c1", name: REST.name, input: { route: "/wp/v2/posts/1", method: "DELETE" } };
    const ask = vi.fn(async () => (n++ === 0 ? { tool_calls: [call] } : { answer: "Done." }));
    const run = vi.fn(async (_call: unknown, approved: boolean) => (approved ? { result: { deleted: true } } : { result: null, approval: "Delete the post: Hello world (it goes to the trash)" }));
    const approve = vi.fn(async () => true);
    const outcome = await runAgentLoop({ tools: [REST], ask, run, approve, onProgress: () => undefined });
    expect(approve).toHaveBeenCalledWith(call, REST, "Delete the post: Hello world (it goes to the trash)");
    expect(run.mock.calls.map((args) => args[1])).toEqual([false, true]);
    expect(outcome.steps).toHaveLength(1);
    expect(outcome.steps[0]).toMatchObject({ result: { deleted: true } });
  });

  it("reads needs_approval from bot/run as the card's text", async () => {
    const body = { code: "needs_approval", message: "The admin must approve this action first.", data: { status: 409, text: "Create a draft post: Manual mode check" } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 409 })));
    expect(await runAgentTool(AGENT, { id: "c1", name: REST.name, input: {} }, false)).toEqual({ result: null, error: "The admin must approve this action first.", approval: "Create a draft post: Manual mode check" });
    // Once approved, a 409 is an error like any other.
    expect((await runAgentTool(AGENT, { id: "c1", name: REST.name, input: {} }, true)).error).toBe("The admin must approve this action first.");
  });

  it("posts Turn it on to AI Agent with the nonce and reads the fresh list", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, tools: [{ ...SITE_INFO }, { ...UPDATES, off: false }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const fresh = await turnOnAgentTools(AGENT, [UPDATES.name]);
    expect(fresh.find((tool) => tool.name === UPDATES.name)?.off).toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/bot/turn-on");
    expect(JSON.parse(String(init.body))).toEqual({ tools: [UPDATES.name] });
    expect((init.headers as Record<string, string>)["X-WP-Nonce"]).toBe("n1");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "not_allowed", message: "Not available." }), { status: 403 })));
    await expect(turnOnAgentTools(AGENT, ["x/y"])).rejects.toThrow("Not available.");
  });
});
