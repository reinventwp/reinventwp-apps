import { afterEach, describe, expect, it, vi } from "vitest";
import { limitText, runAgentLoop, runAgentTool, stepLine, type RunAt, type ToolOutcome } from "./agent";
import type { AgentToolCall, AgentTool } from "./types";
import { readModeState } from "./useAgentMode";

// Auto mode (AI Agent 1.1.0): AI Agent decides which changes run without a card; the chat shows each one with Undo.
const REST: AgentTool = {
  name: "wordpress/run-api-function",
  label: "Run API Function",
  description: "Run API Function.",
  input_schema: null,
  readonly: false,
  destructive: true,
  siteChecks: true,
};
const AGENT = { tools: "/bot/tools", run: "/bot/run", nonce: "n1" };
const USAGE = "/wp-admin/admin.php?page=rwpai-settings&path=mcp";
const edit = (id: number, excerpt = "Short.") => ({ id: `c${id}`, name: REST.name, input: { route: `/wp/v2/posts/${id}`, method: "POST", data: { excerpt } } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("Auto mode in the assistant", () => {
  it("reads AI Agent's mode answer, and nothing else", () => {
    expect(readModeState({ mode: "auto", ready: true, note: "" })).toEqual({ mode: "auto", ready: true, note: "", bypass: false });
    expect(readModeState({ mode: "auto", ready: false, note: "Auto needs Undo." })).toEqual({ mode: "auto", ready: false, note: "Auto needs Undo.", bypass: false });
    expect(readModeState({ mode: "everything" })).toBeNull();
    expect(readModeState(null)).toBeNull();
    expect(readModeState("auto")).toBeNull();
  });

  it("shows a change Auto ran as AI Agent's own line, with Undo", () => {
    const step = { id: "c1", name: REST.name, input: {}, result: { id: 1 }, auto: { text: "Changed the excerpt of: Hello world", url: USAGE } };
    expect(stepLine(step, REST)).toEqual({ id: "c1", name: REST.name, text: "Changed the excerpt of: Hello world", status: "done", undoUrl: USAGE });
    // A failed step keeps its error line, with no Undo.
    const failed = stepLine({ ...step, error: "Not found." }, REST);
    expect(failed.status).toBe("failed");
    expect(failed.undoUrl).toBeUndefined();
  });

  it("names the count and the first three items on the limit card", () => {
    const texts = ["Change the excerpt of: A", "Change the excerpt of: B", "Change the excerpt of: C", "Change the excerpt of: D", "Change the excerpt of: E"];
    expect(limitText("Auto makes at most 5 changes in one step.", texts)).toBe(
      'Auto makes at most 5 changes in one step.\nApprove these 5 changes: "A", "B", "C" and 2 more?',
    );
    expect(limitText("Auto makes at most 20 changes for one question.", ["Change the tag: News"])).toBe(
      'Auto makes at most 20 changes for one question.\nApprove these 1 changes: "News"?',
    );
  });

  it("sends the question and step to bot/run, and reads Auto's line and the limit", async () => {
    const at: RunAt = { turn: "t1", step: 2 };
    const fetchMock = vi.fn(async () => json({ ok: true, result: { id: 7 }, auto: { text: "Changed the excerpt of: Hello", change_id: 3, url: USAGE } }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await runAgentTool(AGENT, edit(7), false, at)).toEqual({ result: { id: 7 }, auto: { text: "Changed the excerpt of: Hello", url: USAGE } });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ ability: REST.name, input: edit(7).input, approved: false, turn: "t1", step: 2 });

    const limited = { code: "needs_approval", message: "The admin must approve this action first.", data: { status: 409, text: "Change the excerpt of: Hello", limit: "Auto makes at most 5 changes in one step." } };
    vi.stubGlobal("fetch", vi.fn(async () => json(limited, 409)));
    expect(await runAgentTool(AGENT, edit(7), false, at)).toMatchObject({ approval: "Change the excerpt of: Hello", limit: "Auto makes at most 5 changes in one step." });

    // A check runs nothing: it only says what would happen.
    const checkMock = vi.fn(async () => json({ ok: true, check: "auto" }));
    vi.stubGlobal("fetch", checkMock);
    expect(await runAgentTool(AGENT, edit(7), false, at, true)).toEqual({ result: null, check: "auto" });
    expect(JSON.parse(String((checkMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).check).toBe(true);
  });

  /**
   * A fake AI Agent in Auto: excerpt edits are routine, a delete is risky, and Auto stops after `room` changes in a step.
   * Returns the loop's run function and what actually ran.
   */
  function fakeAgent(room: number) {
    const ran: string[] = [];
    let count = 0;
    const run = vi.fn(async (call: AgentToolCall, approved: boolean, _at?: RunAt, check?: boolean): Promise<ToolOutcome> => {
      const input = call.input as { route: string; method: string };
      const risky = input.method === "DELETE";
      const text = `${risky ? "Delete" : "Change the excerpt of"}: ${input.route}`;
      if (!approved) {
        if (risky) return { result: null, error: "Approve first.", approval: text };
        if (count >= room) return { result: null, error: "Approve first.", approval: text, limit: "Auto makes at most 5 changes in one step." };
        if (check) return { result: null, check: "auto" };
        count += 1;
      }
      ran.push(`${approved ? "approved" : "auto"} ${input.method} ${input.route}`);
      return { result: { ok: true }, ...(!approved && { auto: { text: text.replace("Change", "Changed"), url: USAGE } }) };
    });
    return { run, ran };
  }

  function oneStep(calls: AgentToolCall[]) {
    let n = 0;
    return vi.fn(async () => (n++ === 0 ? { tool_calls: calls } : { answer: "Done." }));
  }

  it("runs routine changes without a card, then groups the rest of the step on one limit card", async () => {
    const calls = [1, 2, 3, 4, 5, 6, 7].map((id) => edit(id));
    const { run, ran } = fakeAgent(5);
    const approve = vi.fn(async () => true);
    const outcome = await runAgentLoop({ tools: [REST], ask: oneStep(calls), run, approve, onProgress: () => undefined });
    expect(approve).toHaveBeenCalledTimes(1);
    const card = (approve.mock.calls[0] as unknown as [AgentToolCall, AgentTool, string])[2];
    expect(card).toBe('Auto makes at most 5 changes in one step.\nApprove these 2 changes: "/wp/v2/posts/6", "/wp/v2/posts/7"?');
    expect(ran).toEqual([
      "auto POST /wp/v2/posts/1",
      "auto POST /wp/v2/posts/2",
      "auto POST /wp/v2/posts/3",
      "auto POST /wp/v2/posts/4",
      "auto POST /wp/v2/posts/5",
      "approved POST /wp/v2/posts/6",
      "approved POST /wp/v2/posts/7",
    ]);
    expect(outcome.steps.slice(0, 5).every((step) => step.auto?.url === USAGE)).toBe(true);
    expect(outcome.steps[0].auto?.text).toBe("Changed the excerpt of: /wp/v2/posts/1");
    expect(outcome.steps.slice(5).every((step) => !step.auto)).toBe(true);
  });

  it("keeps a risky change on its own card, never on the limit card", async () => {
    const calls = [edit(1), edit(2), { id: "d3", name: REST.name, input: { route: "/wp/v2/posts/3", method: "DELETE" } }, edit(4)];
    const { run, ran } = fakeAgent(1);
    const approve = vi.fn(async () => true);
    await runAgentLoop({ tools: [REST], ask: oneStep(calls), run, approve, onProgress: () => undefined });
    const cards = approve.mock.calls.map((args) => (args as unknown as [AgentToolCall, AgentTool, string])[2]);
    expect(cards).toEqual([
      'Auto makes at most 5 changes in one step.\nApprove these 2 changes: "/wp/v2/posts/2", "/wp/v2/posts/4"?',
      "Delete: /wp/v2/posts/3",
    ]);
    expect(ran).toEqual(["auto POST /wp/v2/posts/1", "approved POST /wp/v2/posts/2", "approved DELETE /wp/v2/posts/3", "approved POST /wp/v2/posts/4"]);
  });

  it("declines every change on the limit card with one Not now", async () => {
    const calls = [edit(1), edit(2), edit(3)];
    const { run, ran } = fakeAgent(1);
    const approve = vi.fn(async () => false);
    const outcome = await runAgentLoop({ tools: [REST], ask: oneStep(calls), run, approve, onProgress: () => undefined });
    expect(approve).toHaveBeenCalledTimes(1);
    expect(ran).toEqual(["auto POST /wp/v2/posts/1"]);
    expect(outcome.steps.map((step) => step.declined === true)).toEqual([false, true, true]);
  });

  it("sends one question id and counts steps from 0", async () => {
    let n = 0;
    const ask = vi.fn(async () => (n++ < 2 ? { tool_calls: [edit(n)] } : { answer: "Done." }));
    const { run } = fakeAgent(5);
    await runAgentLoop({ tools: [REST], ask, run, approve: vi.fn(), onProgress: () => undefined });
    const ats = run.mock.calls.map((args) => args[2] as RunAt);
    expect(ats.map((at) => at.step)).toEqual([0, 1]);
    expect(ats[0].turn).toBe(ats[1].turn);
    expect(ats[0].turn).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("Step lines with counts (WordPress' own tool labels)", () => {
  const line = (label: string, count: number, name = "wordpress/x") =>
    stepLine({ id: "s", name, input: {}, result: { items: Array.from({ length: count }, (_, i) => i) } }, { ...REST, name, label, readonly: true }).text;

  it("reads every read tool's label as a sentence", () => {
    expect(line("List SEO fields of many posts", 11)).toBe("Read the SEO fields of 11 posts");
    expect(line("List SEO fields of many posts", 1)).toBe("Read the SEO fields of 1 post");
    expect(line("Search Posts", 11)).toBe("Found 11 posts");
    expect(line("Search Posts", 1)).toBe("Found 1 post");
    expect(line("Search Media", 4)).toBe("Found 4 media");
    expect(line("List Categories", 1)).toBe("Listed 1 category");
    expect(line("List API Functions", 30)).toBe("Listed 30 API functions");
    expect(line("List WooCommerce Product Tags", 5)).toBe("Listed 5 WooCommerce product tags");
    expect(line("Read Database Rows", 20)).toBe("Read 20 database rows");
    expect(line("Read a page as a visitor gets it", 3)).toBe("Read a page as a visitor gets it");
    // "Get …" stays a check with no count.
    expect(line("Get SEO fields of a post", 3)).toBe("Checked SEO fields of a post");
  });

  it("leaves the Reinvent plugins' own lines as they were", () => {
    expect(line("List unused files", 12, "reinvent-media-cleanup/list-unused")).toBe("Listed 12 unused files");
    expect(line("Move to trash", 12, "reinvent-media-cleanup/move-to-trash")).toBe("Moved 12 files to trash");
  });
});
