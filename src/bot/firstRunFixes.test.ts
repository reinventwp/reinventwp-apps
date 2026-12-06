import { afterEach, describe, expect, it, vi } from "vitest";
import strings from "../strings";
import { cardKinds, compactSteps, NOT_NOW_NOTE, parseTools, runAgentLoop, stepLine, stillOffNote, turnOnAgentTools, turnOnGroup, turnOnText } from "./agent";
import { namedControl, PAGE_ACTION_TOOLS } from "./pageActions";
import type { PageControl } from "./pageContext";
import type { AgentStep, AgentTool, AgentToolCall } from "./types";

/**
 * First-run findings on a fresh install (AI Agent 1.1.0, 2026-12-06):
 * 1. "Write a draft post" showed a Turn it on card for Add Post; pressing it left the tool off (Create is off in the MCP
 *    settings on a fresh install) and the step read "Declined: Add Post".
 * 2. "Where do I change the site title?" on the Dashboard outlined Quick Draft's "Title".
 */

afterEach(() => vi.unstubAllGlobals());

const tool = (name: string, label: string, extra: Partial<AgentTool> = {}): AgentTool => ({ name, label, description: "", input_schema: null, readonly: false, destructive: true, ...extra });
const ADD = tool("wordpress/wp-add-post", "Add Post", { off: true, offKind: "create" });
const UPDATE = tool("wordpress/wp-update-post", "Update Post", { off: true, offKind: "update" });
const DELETE = tool("wordpress/wp-delete-post", "Delete Post", { off: true, offKind: "delete" });
const PLUGINS = tool("wordpress/wp-list-plugins", "List Plugins", { off: true, readonly: true, destructive: false });
const on = (item: AgentTool): AgentTool => {
  const { off: _off, offKind: _kind, ...rest } = item;
  return rest;
};
const call = (id: string, item: AgentTool, input: Record<string, unknown> = {}): AgentToolCall => ({ id, name: item.name, input });
/** Services: the given calls on the first round, then an answer; `sent` keeps the steps of every round. */
const asker = (calls: AgentToolCall[], sent: AgentStep[][] = []) =>
  vi.fn(async (steps: AgentStep[]) => {
    sent.push(compactSteps(steps));
    return steps.length ? { answer: "Done." } : { answer: "", tool_calls: calls };
  });

describe("1. Turn it on when the tool's kind is off in the MCP settings", () => {
  it("bot/tools' off_kind is read, only for a tool that is off", () => {
    const tools = parseTools({
      tools: [
        { name: ADD.name, label: "Add Post", off: true, off_kind: "create" },
        { name: PLUGINS.name, label: "List Plugins", off: true, off_kind: "" },
        { name: "wordpress/wp-get-post", label: "Get Post", off: false, off_kind: "create" },
        { name: "wordpress/x", label: "X", off: true, off_kind: "everything" },
      ],
    });
    expect(tools.map((item) => item.offKind)).toEqual(["create", undefined, undefined, undefined]);
  });

  it("the card names the setting it turns on and what that allows", () => {
    expect(turnOnText([ADD])).toBe("Add Post\nThis needs “Create content” turned on in AI Agent › MCP. Turning it on lets the assistant and the apps you connected add posts, pages, media, categories, tags and user accounts.");
    expect(turnOnText([UPDATE])).toContain("This needs “Change content and settings” turned on in AI Agent › MCP.");
    const both = turnOnText([ADD, UPDATE]);
    expect(both).toContain("Add Post, Update Post\nThis needs “Create content” and “Change content and settings” turned on in AI Agent › MCP. Turning them on lets");
    expect(both).toContain("add posts, pages, media, categories, tags and user accounts; and edit what is already on your site");
    // A tool that is only switched off keeps the card it had.
    expect(turnOnText([PLUGINS])).toBe("List Plugins\nIt's off on the MCP page. Turning it on lets the assistant and the apps you connected use it.");
    expect(turnOnText([PLUGINS, on(ADD)])).toContain("They're off on the MCP page.");
  });

  it("a card only ever turns on Create and Change", () => {
    expect(cardKinds([ADD, UPDATE, DELETE, PLUGINS])).toEqual(["create", "update"]);
    expect(cardKinds([DELETE])).toEqual([]);
    expect(cardKinds([on(ADD)])).toEqual([]);
    // A tool that needs Delete never joins another tool's card.
    expect(turnOnGroup(ADD, [ADD, UPDATE, DELETE], [ADD, UPDATE, DELETE], [call("2", UPDATE), call("3", DELETE)]).map((item) => item.name)).toEqual([ADD.name, UPDATE.name]);
  });

  it("Turn it on sends the kinds the card named", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, tools: [{ name: ADD.name, label: "Add Post", off: false, off_kind: "" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const fresh = await turnOnAgentTools({ tools: "/t", run: "/r", turnOn: "/bot/turn-on", nonce: "n" }, [ADD.name], ["create"]);
    expect(fresh[0]).toMatchObject({ name: ADD.name });
    expect(fresh[0].off).toBeUndefined();
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ tools: [ADD.name], kinds: ["create"] });
    // No kinds, no key: an older AI Agent gets the request it knows.
    await turnOnAgentTools({ tools: "/t", run: "/r", turnOn: "/bot/turn-on", nonce: "n" }, [PLUGINS.name]);
    expect(JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body))).toEqual({ tools: [PLUGINS.name] });
  });

  it("turned on: the tool runs in the same question", async () => {
    const run = vi.fn(async () => ({ result: { id: 7, title: "Bali" } }));
    const turnOn = vi.fn(async () => [on(ADD), UPDATE]);
    const outcome = await runAgentLoop({ tools: [ADD, UPDATE], ask: asker([call("1", ADD, { title: "Bali" })]), run, approve: async () => true, turnOn, onProgress: () => undefined });
    expect(turnOn).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(outcome.steps[0]).toMatchObject({ name: ADD.name, result: { id: 7, title: "Bali" } });
    expect(outcome.steps[0].declined).toBeUndefined();
  });

  it("pressed, but still off (an AI Agent that can't switch the kind): not a decline, and the line says which switch", async () => {
    const sent: AgentStep[][] = [];
    const run = vi.fn();
    // The server flipped the tool's own switch only: it comes back still off.
    const turnOn = vi.fn(async () => [ADD, UPDATE]);
    const outcome = await runAgentLoop({ tools: [ADD, UPDATE], ask: asker([call("1", ADD), call("2", ADD, { title: "again" })], sent), run, approve: vi.fn(), turnOn, onProgress: () => undefined });
    expect(run).not.toHaveBeenCalled();
    // One card for the question, however often the model calls it.
    expect(turnOn).toHaveBeenCalledTimes(1);
    expect(outcome.steps).toHaveLength(2);
    for (const step of outcome.steps) {
      expect(step.declined).toBeUndefined();
      expect(step.notNow).toBeUndefined();
      expect(step).toMatchObject({ toolOff: true, offKind: "create", error: stillOffNote("create") });
    }
    // The model reads where the switch is, and that nobody said no.
    expect(sent[1][0].error).toContain('"Create content" is switched off in AI Agent › MCP');
    expect(sent[1][0].error).toContain("The admin did not decline anything");
    expect(sent[1][0].error).not.toBe(NOT_NOW_NOTE);
    const line = stepLine(outcome.steps[0], ADD);
    expect(line).toMatchObject({ status: "failed", toolOff: true, text: "Add Post failed: “Create content” is switched off in AI Agent › MCP › Settings." });
    expect(line.text).not.toContain("Declined");
  });

  it("still off on an AI Agent that doesn't say why (1.1.0): the line points at Create, Change and Delete", async () => {
    const old = tool(ADD.name, "Add Post", { off: true });
    const outcome = await runAgentLoop({ tools: [old], ask: asker([call("1", old)]), run: vi.fn(), approve: vi.fn(), turnOn: async () => [old], onProgress: () => undefined });
    expect(outcome.steps[0]).toMatchObject({ toolOff: true, stillOff: true });
    expect(outcome.steps[0].declined).toBeUndefined();
    expect(stepLine(outcome.steps[0], old).text).toBe(`Add Post failed: ${strings.ask_tool_still_off}`);
  });

  it("Not now is still a Not now", async () => {
    const sent: AgentStep[][] = [];
    const outcome = await runAgentLoop({ tools: [ADD], ask: asker([call("1", ADD)], sent), run: vi.fn(), approve: vi.fn(), turnOn: async () => null, onProgress: () => undefined });
    expect(outcome.steps[0]).toMatchObject({ declined: true, notNow: true });
    expect(sent[1][0].error).toBe(NOT_NOW_NOTE);
    expect(stepLine(outcome.steps[0], ADD).text).toBe("Declined: Add Post");
  });

  it("a tool that needs Delete gets no card: the step says where the switch is", async () => {
    const turnOn = vi.fn();
    const run = vi.fn();
    const outcome = await runAgentLoop({ tools: [DELETE], ask: asker([call("1", DELETE, { id: 3 })]), run, approve: vi.fn(), turnOn, onProgress: () => undefined });
    expect(turnOn).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(outcome.steps[0]).toMatchObject({ toolOff: true, offKind: "delete" });
    expect(stepLine(outcome.steps[0], DELETE).text).toBe("Delete Post failed: “Delete content” is switched off in AI Agent › MCP › Settings.");
  });

  it("a tool refused as switched off by bot/run keeps its plain line", () => {
    expect(stepLine({ id: "1", name: PLUGINS.name, input: {}, result: null, error: "This tool is switched off on the MCP page.", toolOff: true }, PLUGINS).text).toBe("List Plugins failed: This tool is switched off.");
  });
});

describe("2. 'Where is…' outlines only the field the question names", () => {
  const control = (id: string, label: string, kind: PageControl["kind"] = "field"): PageControl => ({ id, label, kind, type: "text" });
  // The Dashboard: Quick Draft's fields.
  const dashboard = [control("c1", "Title"), control("c2", "Content"), control("c3", "Save Draft", "button")];
  // Settings > General.
  const general = [control("c1", "Site Title"), control("c2", "Tagline"), control("c3", "Title"), control("c4", "Administration Email Address")];

  it("the site title isn't Quick Draft's Title", () => {
    expect(namedControl("Where do I change the site title?", dashboard)).toBeNull();
    expect(namedControl("where is the site title", dashboard)).toBeNull();
    expect(namedControl("Where do I change the title of my site?", dashboard)).toBeNull();
    expect(namedControl("where do I set the title for my homepage?", dashboard)).toBeNull();
    expect(namedControl("where is the post title?", dashboard)).toBeNull();
    expect(namedControl("where do I edit the title tag?", dashboard)).toBeNull();
    expect(namedControl("where can I change my content settings?", dashboard)).toBeNull();
  });

  it("a field named as it is labelled is still outlined", () => {
    expect(namedControl("Where do I change the site title?", general)?.id).toBe("c1");
    expect(namedControl("Where is the site title field?", general)?.id).toBe("c1");
    expect(namedControl("where do I change the tagline?", general)?.id).toBe("c2");
    expect(namedControl("where's the tagline on this page?", general)?.id).toBe("c2");
    expect(namedControl("where is the title?", dashboard)?.id).toBe("c1");
    expect(namedControl("where do I type the title and content here?", dashboard)?.id).toBe("c2");
    expect(namedControl("Where is the administration email address setting, please?", general)?.id).toBe("c4");
  });

  it("page/show's description tells the model not to show a look-alike", () => {
    const show = PAGE_ACTION_TOOLS.find((item) => item.name === "page/show");
    expect(show?.description).toContain("never show a field here that only has a similar label");
    // Services cuts a description at 1,000 characters.
    expect((show?.description ?? "").length).toBeLessThan(400);
  });
});
