import { afterEach, describe, expect, it, vi } from "vitest";
import type { HubApp } from "../types";
import {
  APP_PICKER,
  appPicker,
  approvalText,
  askRequest,
  callsThatFit,
  compactSteps,
  STEP_RESULT_MAX,
  fetchAgentTools,
  historyContent,
  firstTools,
  inputSummary,
  MAX_STEPS,
  MAX_TOOLS,
  pickedTools,
  parseTools,
  questionBody,
  runAgentLoop,
  runAgentTool,
  STEP_RESULTS_BUDGET,
  stepLine,
  toolCalls,
  type AssistantReply,
} from "./agent";
import type { AgentStep, AgentTool, AgentToolCall } from "./types";

const tool = (name: string, label: string, readonly: boolean, destructive = false): AgentTool => ({
  name: `reinvent-media-cleanup/${name}`,
  label,
  description: "",
  input_schema: null,
  readonly,
  destructive,
});

const TOOLS = [
  tool("get-status", "Check Media Cleanup status", true),
  tool("scan", "Scan media", true),
  tool("list-unused", "List unused files", true),
  tool("move-to-trash", "Move files to the Media Cleanup trash", false, true),
  tool("restore", "Restore files from the Media Cleanup trash", false),
];
const byName = (name: string) => TOOLS.find((item) => item.name === `reinvent-media-cleanup/${name}`) as AgentTool;
const step = (name: string, result: unknown, extra: Partial<AgentStep> = {}, input: AgentStep["input"] = {}): AgentStep => ({
  id: `call_${name}`,
  name: `reinvent-media-cleanup/${name}`,
  input,
  result,
  ...extra,
});
const AGENT = { tools: "/wp-json/ai-agent/v1/bot/tools", run: "/wp-json/ai-agent/v1/bot/run", nonce: "abc123" };
const ids = (count: number) => Array.from({ length: count }, (_value, index) => index + 1);

afterEach(() => vi.unstubAllGlobals());

describe("site tools", () => {
  it("keeps well-formed tools and labels the ones without a label", () => {
    expect(parseTools({ tools: [{ name: "reinvent-x/list-all", description: "d", readonly: true }, { label: "no name" }, "junk"] })).toEqual([
      { name: "reinvent-x/list-all", label: "List all", description: "d", input_schema: null, readonly: true, destructive: false },
    ]);
    expect(parseTools(null)).toEqual([]);
  });

  it("reads tool calls and treats anything else as a normal answer", () => {
    expect(toolCalls({ tool_calls: [{ id: "c1", name: "a/b", input: { limit: 5 } }, { id: 2 }] })).toEqual([{ id: "c1", name: "a/b", input: { limit: 5 } }]);
    expect(toolCalls({ answer: "Hi" })).toBeNull();
    expect(toolCalls({ tool_calls: [] })).toBeNull();
  });

  it("stops at the step limit", () => {
    const calls = ids(5).map((n) => ({ id: `c${n}`, name: "a/b", input: null }));
    expect(callsThatFit(calls, 0)).toHaveLength(5);
    expect(callsThatFit(calls, MAX_STEPS - 2)).toHaveLength(2);
    expect(callsThatFit(calls, MAX_STEPS)).toHaveLength(0);
  });
});

describe("input summary and approval text", () => {
  it("counts ids as files for media tools", () => {
    expect(inputSummary({ ids: ids(12) }, "reinvent-media-cleanup/restore")).toBe("12 files");
    expect(inputSummary({ ids: [7] }, "reinvent-media-cleanup/restore")).toBe("1 file");
    expect(inputSummary({ ids: [7, 8] }, "reinvent-seo/fix")).toBe("2 items");
    expect(inputSummary({ limit: 20, offset: 0 }, "reinvent-media-cleanup/list-unused")).toBe("limit 20, offset 0");
    expect(inputSummary(null, "a/b")).toBe("");
  });

  it("says what moving to trash will do", () => {
    const call = { id: "c", name: "reinvent-media-cleanup/move-to-trash", input: { ids: ids(12) } };
    expect(approvalText(byName("move-to-trash"), call, "Media Cleanup")).toBe("Move 12 files to the Media Cleanup trash (you can restore them)");
    expect(approvalText(byName("move-to-trash"), call)).toBe("Move 12 files to the trash (you can restore them)");
    expect(approvalText(byName("restore"), { id: "c", name: "reinvent-media-cleanup/restore", input: { ids: [1, 2, 3] } }, "Media Cleanup")).toBe("Restore 3 files from the Media Cleanup trash");
  });

  it("falls back to the label and its input", () => {
    const fix = { ...byName("restore"), name: "reinvent-seo/fix-titles", label: "Fix titles" };
    expect(approvalText(fix, { id: "c", name: "reinvent-seo/fix-titles", input: { ids: [1, 2, 3] } })).toBe("Fix titles — 3 items");
    expect(approvalText(fix, { id: "c", name: "reinvent-seo/fix-titles", input: {} })).toBe("Fix titles");
  });
});

describe("step lines", () => {
  it("a tool switched off on the MCP page says so plainly and marks the line for its link", () => {
    const line = stepLine(step("scan", null, { error: "This tool is switched off on the MCP page. The admin can turn it on first.", toolOff: true }), byName("scan"));
    expect(line).toMatchObject({ status: "failed", toolOff: true });
    expect(line.text).toContain("This tool is switched off.");
    expect(line.text).not.toContain("The admin can turn it on first");
  });

  it("puts the label in the past tense with the result's count", () => {
    expect(stepLine(step("get-status", { state: "done", progress: 100, total: 300 }), byName("get-status")).text).toBe("Checked Media Cleanup status");
    expect(stepLine(step("scan", { state: "running", percent: 45.4, finished: false, unused: 3 }), byName("scan")).text).toBe("Scanned media (45%)");
    expect(stepLine(step("scan", { state: "running", done: 30, total: 120, finished: false }), byName("scan")).text).toBe("Scanned media (25%)");
    expect(stepLine(step("scan", { state: "done", finished: true }), byName("scan")).text).toBe("Scanned media (100%)");
    expect(stepLine(step("list-unused", { total: 12, items: [] }), byName("list-unused")).text).toBe("Listed 12 unused files");
    expect(stepLine(step("list-unused", { total: 1, items: [] }), byName("list-unused")).text).toBe("Listed 1 unused file");
    expect(stepLine(step("move-to-trash", { moved: 12, freed_kb: 900, failed: [] }), byName("move-to-trash")).text).toBe("Moved 12 files to the Media Cleanup trash");
    expect(stepLine(step("restore", { restored: 1, failed: [] }), byName("restore")).text).toBe("Restored 1 file from the Media Cleanup trash");
    // A label without a noun gets one.
    expect(stepLine(step("move-to-trash", { moved: 2 }), { ...byName("move-to-trash"), label: "Move to trash" }).text).toBe("Moved 2 files to trash");
  });

  it("falls back to the label", () => {
    const line = stepLine(step("x", { ok: true }), { ...byName("scan"), name: "reinvent-media-cleanup/x", label: "Media health report" });
    expect(line).toEqual({ id: "call_x", name: "reinvent-media-cleanup/x", text: "Media health report", status: "done" });
    expect(stepLine(step("list-unused", null)).text).toBe("Listed unused");
  });

  it("marks declined and failed steps", () => {
    expect(stepLine(step("move-to-trash", null, { declined: true }), byName("move-to-trash"))).toMatchObject({ text: "Declined: Move files to the Media Cleanup trash", status: "declined" });
    expect(stepLine(step("scan", null, { error: "A scan is already running." }), byName("scan"))).toMatchObject({ text: "Scan media failed: A scan is already running.", status: "failed" });
  });

  it("tells the next question what was done", () => {
    const steps = [stepLine(step("move-to-trash", { moved: 2 }), byName("move-to-trash")), stepLine(step("restore", null, { declined: true }), byName("restore"))];
    // A Not now goes along too, marked as that question's only (#41: it must not stop the next question).
    expect(historyContent("Done.", steps)).toBe(
      `Done on this site: Moved 2 files to the Media Cleanup trash.\nThe admin said Not now to: ${byName("restore")?.label}. That was for that question only; a new question that needs it asks again.\nDone.`,
    );
    expect(historyContent("Hi", undefined)).toBe("Hi");
  });
});

describe("question body", () => {
  const base = { question: "clean up", history: [], surface: "wp-admin" as const, page: "apps", apps: [{ slug: "reinvent-media-cleanup", state: "active", version: "1.0.8", name: "Media Cleanup" }] as HubApp[] };

  it("is today's body without site tools", () => {
    expect(questionBody(base)).toEqual({ question: "clean up", history: [], surface: "wp-admin", page: "apps", site: { apps: [{ slug: "reinvent-media-cleanup", state: "active", version: "1.0.8" }] } });
    expect(questionBody({ ...base, agent: { tools: [], steps: [] } })).not.toHaveProperty("agent");
  });

  it("sends the tools as AI Agent gave them, and the steps", () => {
    const steps = [step("get-status", { state: "idle" })];
    const body = questionBody({ ...base, agent: { tools: [byName("get-status")], steps } });
    expect(body.agent).toEqual({ tools: [byName("get-status")], steps });
  });

  it("asks for image tools from wp-admin only, with the retouch pictures as data (CHATBOT:IMAGE_TOOLS)", () => {
    const retouch = [
      { id: 812, url: "http://localhost:8000/wp-content/uploads/bread.jpg", title: "Bread", data: "data:image/jpeg;base64,/9j/" },
      { id: 0, url: "https://cdn.test/x.png", title: "x.png", data: "data:image/webp;base64,UklG" },
    ];
    const body = questionBody({ ...base, imageTools: true, retouch });
    expect(body).toMatchObject({ image_tools: true });
    expect(body.retouch_images).toEqual([retouch[0], { url: "https://cdn.test/x.png", title: "x.png", data: "data:image/webp;base64,UklG" }]);
    expect(questionBody({ ...base, imageTools: true })).not.toHaveProperty("retouch_images");
    expect(questionBody({ ...base, retouch })).not.toHaveProperty("image_tools");
    expect(questionBody({ ...base, surface: "website", page: "/", imageTools: true, retouch })).not.toHaveProperty("image_tools");
    expect(questionBody({ ...base, surface: "website", page: "/", imageTools: true, retouch })).not.toHaveProperty("retouch_images");
  });

  it("sends the visitor's session only from reinventwp.com", () => {
    const session = { id: "s_7Hk29xQm4pLz", chat: "c_x81kPq2m", visitor: { lang: "id-ID", firstPage: "/lightbox", referrer: "", utm: {} } };
    expect(questionBody({ ...base, surface: "website", page: "/lightbox", session })).toMatchObject({ surface: "website", page: "/lightbox", session });
    expect(questionBody({ ...base, session })).not.toHaveProperty("session");
    expect(questionBody({ ...base, surface: "website", page: "/" })).not.toHaveProperty("session");
  });

  it("sends the open page's context from wp-admin only", () => {
    const context = { url: "http://localhost:8000/wp-admin/post.php?post=760&action=edit", screen: "post", title: "Edit Post", text: "", controls: [] };
    expect(questionBody({ ...base, context })).toMatchObject({ context });
    expect(questionBody({ ...base, surface: "website", page: "/", context })).not.toHaveProperty("context");
    expect(questionBody({ ...base, context: null })).not.toHaveProperty("context");
  });

  it("never sends tools or the site from the website", () => {
    const body = questionBody({ ...base, surface: "website", page: "/", agent: { tools: TOOLS, steps: [] } });
    expect(body).not.toHaveProperty("agent");
    expect(body).not.toHaveProperty("site");
  });
});

describe("where a question goes", () => {
  const SERVICES = "https://services.example/api/reinvent/plugins/assistant";
  const body = JSON.stringify({ question: "Hi", history: [] });

  it("goes through AI Agent's bot/ask with the nonce and the same body when the config has ask", () => {
    const agent = { ...AGENT, ask: "/wp-json/ai-agent/v1/bot/ask" };
    expect(askRequest(SERVICES, agent, body)).toEqual([
      agent.ask,
      { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json", "X-WP-Nonce": "abc123" }, body },
    ]);
  });

  it("goes straight to Services without an agent config or without ask", () => {
    const direct = [SERVICES, { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json" }, body }];
    expect(askRequest(SERVICES, undefined, body)).toEqual(direct);
    expect(askRequest(SERVICES, AGENT, body)).toEqual(direct);
  });
});

describe("AI Agent requests", () => {
  it("fetches the tools with the nonce", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tools: [{ name: "a/b", label: "B", readonly: true }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchAgentTools(AGENT)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(AGENT.tools, { credentials: "include", headers: { "X-WP-Nonce": "abc123" } });
  });

  it("runs a tool and returns its result or error", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, result: { moved: 2 } }) })
      .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ code: "needs_approval", message: "Needs approval." }) })
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    const call = { id: "c", name: "reinvent-media-cleanup/move-to-trash", input: { ids: [1, 2] } };
    expect(await runAgentTool(AGENT, call, true)).toEqual({ result: { moved: 2 } });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ ability: call.name, input: { ids: [1, 2] }, approved: true });
    expect(fetchMock.mock.calls[0][1].headers["X-WP-Nonce"]).toBe("abc123");
    expect(await runAgentTool(AGENT, call, false)).toEqual({ result: null, error: "Needs approval.", approval: "" });
    expect(await runAgentTool(AGENT, call, true)).toEqual({ result: null, error: "The tool couldn't run. Please try again." });
  });
});

describe("agent loop", () => {
  const call = (id: string, name: string, input: AgentToolCall["input"] = {}) => ({ id, name: `reinvent-media-cleanup/${name}`, input });

  it("runs read-only tools at once, asks before changes, and asks again until an answer", async () => {
    const replies: AssistantReply[] = [
      { tool_calls: [call("c1", "get-status"), call("c2", "list-unused", { limit: 20 })], message: "Checking." },
      { tool_calls: [call("c3", "move-to-trash", { ids: [1, 2] })] },
      { answer: "Moved 2 files to trash." },
    ];
    const asked: AgentStep[][] = [];
    const ask = vi.fn(async (steps: AgentStep[]) => {
      asked.push(steps);
      return replies[asked.length - 1];
    });
    const run = vi.fn(async (item: AgentToolCall, _approved: boolean) => ({ result: { ok: item.id } }));
    const approve = vi.fn(async () => true);
    const outcome = await runAgentLoop({ tools: TOOLS, ask, run, approve, onProgress: () => undefined });

    expect(outcome).toMatchObject({ reply: { answer: "Moved 2 files to trash." }, message: "Checking.", stopped: false });
    expect(asked.map((steps) => steps.length)).toEqual([0, 2, 3]);
    expect(approve).toHaveBeenCalledTimes(1);
    expect(run.mock.calls.map(([item, approved]) => [item.id, approved])).toEqual([["c1", false], ["c2", false], ["c3", true]]);
  });

  it("asks once per question for a change that isn't destructive, every time for a destructive one", async () => {
    const ask = vi
      .fn()
      .mockResolvedValueOnce({ tool_calls: [call("c1", "restore", { ids: [1] }), call("c2", "restore", { ids: [2] })] })
      .mockResolvedValueOnce({ tool_calls: [call("c3", "restore", { ids: [3] }), call("c4", "move-to-trash", { ids: [1] }), call("c5", "move-to-trash", { ids: [2] })] })
      .mockResolvedValueOnce({ answer: "Done." });
    const approve = vi.fn(async (_item: AgentToolCall, _tool: AgentTool) => true);
    const run = vi.fn(async (_item: AgentToolCall, _approved: boolean) => ({ result: {} }));
    await runAgentLoop({ tools: TOOLS, ask, run, approve, onProgress: () => undefined });
    expect(approve.mock.calls.map(([item]) => item.id)).toEqual(["c1", "c4", "c5"]);
    expect(run.mock.calls.every(([, approved]) => approved)).toBe(true);
  });

  it("approves a destructive batch once when it is called again with the same input", async () => {
    const ask = vi
      .fn()
      .mockResolvedValueOnce({ tool_calls: [call("c1", "move-to-trash", { all: true })] })
      .mockResolvedValueOnce({ tool_calls: [call("c2", "move-to-trash", { all: true })] })
      .mockResolvedValueOnce({ tool_calls: [call("c3", "move-to-trash", { ids: [4] })] })
      .mockResolvedValueOnce({ answer: "Done." });
    const approve = vi.fn(async (_item: AgentToolCall, _tool: AgentTool) => true);
    const run = vi.fn(async (_item: AgentToolCall, _approved: boolean) => ({ result: {} }));
    await runAgentLoop({ tools: TOOLS, ask, run, approve, onProgress: () => undefined });
    expect(approve.mock.calls.map(([item]) => item.id)).toEqual(["c1", "c3"]);
    expect(run.mock.calls.map(([item, approved]) => [item.id, approved])).toEqual([["c1", true], ["c2", true], ["c3", true]]);
  });

  it("records a decline and an unknown tool without running them", async () => {
    const ask = vi
      .fn()
      .mockResolvedValueOnce({ tool_calls: [call("c1", "move-to-trash", { ids: [1] }), call("c2", "drop-tables")] })
      .mockResolvedValueOnce({ answer: "Okay, nothing was moved." });
    const run = vi.fn();
    const outcome = await runAgentLoop({ tools: TOOLS, ask, run, approve: async () => false, onProgress: () => undefined });
    expect(run).not.toHaveBeenCalled();
    expect(outcome.steps).toEqual([
      { ...call("c1", "move-to-trash", { ids: [1] }), result: null, declined: true },
      { ...call("c2", "drop-tables"), result: null, error: "This tool isn't available on this site." },
    ]);
    expect(ask.mock.calls[1][0]).toHaveLength(2);
  });

  it("stops after the step limit", async () => {
    let n = 0;
    const ask = vi.fn(async (_steps: AgentStep[]) => ({ tool_calls: [call(`c${++n}`, "scan"), call(`c${++n}`, "scan"), call(`c${++n}`, "scan"), call(`c${++n}`, "scan"), call(`c${++n}`, "scan")] }));
    const outcome = await runAgentLoop({ tools: TOOLS, ask, run: async () => ({ result: { finished: false } }), approve: async () => true, onProgress: () => undefined });
    expect(outcome.stopped).toBe(true);
    expect(outcome.reply).toBeNull();
    expect(outcome.steps).toHaveLength(MAX_STEPS);
    // 5 + 5 + 2 steps, then one more ask with 12 steps that still wants tools.
    expect(ask.mock.calls.map(([steps]) => steps.length)).toEqual([0, 5, 10, 12]);
  });

  it("passes errors from Services up", async () => {
    const ask = vi.fn().mockRejectedValue(new Error("Too many questions"));
    await expect(runAgentLoop({ tools: TOOLS, ask, run: vi.fn(), approve: vi.fn(), onProgress: () => undefined })).rejects.toThrow("Too many questions");
  });
});

describe("compactSteps", () => {
  it("never sends one step result over Services' limit, even a single huge text with quotes", () => {
    const huge = { content: 'He said "hi" \\ '.repeat(2000), slug: "test" };
    const [out] = compactSteps([{ id: "1", name: "wordpress/run-api-function", input: null, result: huge }]);
    expect(JSON.stringify(out.result).length).toBeLessThanOrEqual(STEP_RESULT_MAX);
    expect(out.result).toMatchObject({ truncated: true });
  });

  const big = (fill: string, size: number) => ({ settings: fill.repeat(size) });
  const step = (id: string, name: string, result: unknown) => ({ id, name, input: null, result });

  it("keeps only the newest result of a tool in full", () => {
    const out = compactSteps([step("1", "natural-text-to-speech/get-settings", big("a", 500)), step("2", "natural-text-to-speech/get-settings", big("b", 500))]);
    expect(out[0].result).toEqual({ compacted: "Replaced by a newer call of this tool below." });
    expect(out[1].result).toEqual(big("b", 500));
  });

  it("compacts the oldest results when they're over the budget, never the newest", () => {
    const steps = [step("1", "a/one", big("x", 7_500)), step("2", "a/two", big("y", 7_500)), step("3", "a/three", big("z", 7_500))];
    const out = compactSteps(steps);
    expect((out[0].result as { compacted?: string }).compacted).toMatch(/save space/);
    expect(out[2].result).toEqual(big("z", 7_500));
    expect(JSON.stringify(out.map((item) => item.result)).length).toBeLessThan(STEP_RESULTS_BUDGET + 1_000);
    // The steps shown in the chat are left alone.
    expect(steps[0].result).toEqual(big("x", 7_500));
  });

  it("leaves small results, errors and declines as they are", () => {
    const steps = [{ id: "1", name: "a/one", input: null, result: null, error: "Failed" }, step("2", "a/one", { ok: true })];
    expect(compactSteps(steps)).toEqual(steps);
  });
});

describe("app picker (more tools than fit in one request)", () => {
  const many = (app: string, count: number) => Array.from({ length: count }, (_, i): AgentTool => ({ name: `${app}/tool-${i}`, label: `${app} ${i}`, description: "", input_schema: null, readonly: true, destructive: false }));
  const ALL = [...many("reinvent-database-cleaner", 20), ...many("reinvent-retina-images", 16), ...many("reinvent-watermark", 6)];
  const apps = [{ slug: "reinvent-database-cleaner", name: "Database Cleaner", description: "Clean and speed up your database." }] as HubApp[];

  it("sends every tool when they fit, else the page's own tools and the picker", () => {
    expect(firstTools(TOOLS)).toBe(TOOLS);
    const first = firstTools(ALL, ["reinvent-watermark/tool-0"], apps);
    expect(first.map((item) => item.name)).toEqual(["reinvent-watermark/tool-0", APP_PICKER]);
  });

  it("lists the apps with names and descriptions, under 1,000 characters", () => {
    const picker = appPicker(ALL, apps);
    expect(picker.readonly).toBe(true);
    expect(picker.description).toContain("Database Cleaner (reinvent-database-cleaner): Clean and speed up your database.");
    expect(picker.description).toContain("reinvent-watermark");
    expect(picker.description.length).toBeLessThanOrEqual(1000);
    expect((picker.input_schema?.properties as { app: { enum: string[] } }).app.enum).toEqual(["reinvent-database-cleaner", "reinvent-retina-images", "reinvent-watermark"]);
  });

  it("keeps the tools already used first, then the app's own, up to the limit", () => {
    const picked = pickedTools(ALL, "reinvent-database-cleaner", [{ id: "w0", name: "reinvent-watermark/tool-0", input: {}, result: {} }]) ?? [];
    expect(picked).toHaveLength(MAX_TOOLS);
    expect(picked[0].name).toBe("reinvent-watermark/tool-0");
    expect(pickedTools(ALL, "nope", [])).toBeNull();
  });

  it("asks with the picker first, then with the picked app's tools; the pick isn't a step", async () => {
    const sent: string[][] = [];
    const ask = vi.fn(async (_steps: AgentStep[], tools: AgentTool[]) => {
      sent.push(tools.map((item) => item.name));
      if (sent.length === 1) return { tool_calls: [{ id: "p1", name: APP_PICKER, input: { app: "reinvent-retina-images" } }] };
      if (sent.length === 2) return { tool_calls: [{ id: "c1", name: "reinvent-retina-images/tool-3", input: {} }] };
      return { answer: "Done." };
    });
    const run = vi.fn(async () => ({ result: { ok: true } }));
    const outcome = await runAgentLoop({ tools: ALL, apps, ask, run, approve: async () => true, onProgress: () => undefined });
    expect(sent[0]).toEqual([APP_PICKER]);
    expect(sent[1]).toHaveLength(16);
    expect(sent[1].every((name) => name.startsWith("reinvent-retina-images/"))).toBe(true);
    expect(outcome.steps.map((item) => item.name)).toEqual(["reinvent-retina-images/tool-3"]);
    expect(outcome.reply).toEqual({ answer: "Done." });
  });
});
