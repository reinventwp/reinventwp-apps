import strings from "../strings";
import type { QuestionSession } from "./visitor";
import type { PageContext } from "./pageContext";
import type { HubApp } from "../types";
import type { AgentStep, AgentTool, AgentToolCall, BotAgentConfig, BotConfig, OffKind } from "./types";

/**
 * The assistant acting on the site (wp-admin only): Services answers with `tool_calls`, bot.js
 * runs them through AI Agent (`bot/run`), read-only ones at once and the rest after the admin's
 * Approve, then asks Services again with the steps until a normal answer comes back.
 */

/** Steps per question; Services refuses more (`too_many_steps`). */
export const MAX_STEPS = 12;

/** A step as kept in the chat (and sessionStorage): the line shown, not the tool's result. */
export interface StepView {
  id: string;
  name: string;
  text: string;
  /** skipped: a read that failed while the answer came anyway (shown grey, not as an error). */
  status: "done" | "failed" | "declined" | "skipped" | "waiting";
  /** A line under the step: the open page still shows the old value of a field this change saved. */
  note?: string;
  /** A change Auto made without asking: where it can be undone (AI Agent's Usage list). */
  undoUrl?: string;
  /** The journal's id for this change: the chat's Undo undoes it in place (wp_undo_change). */
  changeId?: number;
  /** Undone from the chat: the line says so and its Undo is gone. */
  undone?: boolean;
  /** Failed because the tool is switched off on the MCP page (REST `tool_off`): the line links there. */
  toolOff?: true;
}

/** AI Agent's undo tool, by the assistant's name (wp_undo_change). */
export const UNDO_TOOL = "wordpress/wp-undo-change";
/** AI Agent's "undo the last changes" tool (wp_undo_last). */
export const UNDO_LAST_TOOL = "wordpress/wp-undo-last";

/** The journal id a change answered (`change_id`), when it's one the journal can undo. */
export function changeIdOf(result: unknown): number | undefined {
  if (!isObject(result) || result.undoable !== undefined) return undefined;
  const id = result.change_id;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : undefined;
}

/** A done step's line turned into what undoing it does: "Published: QA bypass" → `Publish "QA bypass"`. */
export function undoName(text: string): string {
  const at = text.indexOf(": ");
  const done = (at > 0 ? text.slice(0, at) : text).trim();
  const what = at > 0 ? text.slice(at + 2).trim() : "";
  const [first = "", ...rest] = done.split(" ");
  const present = Object.entries(PAST).find(([, past]) => past === first)?.[0];
  const verb = present ? present.charAt(0).toUpperCase() + present.slice(1) : /^[A-Z][a-z]+(sh|ch|ss|x)ed$/.test(first) ? first.slice(0, -2) : first;
  const action = [verb, ...rest].join(" ");
  return what ? `${action} "${what}"` : action;
}

/**
 * The Approve card for AI Agent's undo tools in plain words: "Undo: Publish "QA bypass"" when the chat shows the change
 * it undoes (`known`: change id → its line), else which change by number. "" for other tools.
 */
export function undoCardText(call: AgentToolCall, known: Map<number, string>): string {
  if (call.name === UNDO_TOOL) {
    const id = Number(call.input?.change_id);
    const line = Number.isInteger(id) ? known.get(id) : undefined;
    return line ? fill(strings.ask_agent_undo_card, undoName(line)) : fill(strings.ask_agent_undo_card_unknown, Number.isInteger(id) && id > 0 ? id : "?");
  }
  if (call.name === UNDO_LAST_TOOL) {
    const count = Math.max(1, Math.min(20, Number(call.input?.count) || 1));
    return count === 1 ? strings.ask_agent_undo_last_one : fill(strings.ask_agent_undo_last_many, count);
  }
  return "";
}

/** Every change the chat shows with its journal id: id → its line ("Published: QA bypass"). */
export function knownChanges(messages: Array<{ steps?: StepView[] }>): Map<number, string> {
  const known = new Map<number, string>();
  for (const message of messages) for (const step of message.steps ?? []) if (step.changeId) known.set(step.changeId, step.text);
  return known;
}

/** What Services answers: a normal answer, or tool calls (with an optional short message). */
export interface AssistantReply {
  answer?: string;
  tool_calls?: unknown;
  message?: string;
  [key: string]: unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Fills "%s" and "%d" in turn. */
function fill(template: string, ...values: Array<string | number>): string {
  let at = 0;
  return template.replace(/%[sd]/g, () => String(values[at++] ?? ""));
}

/** All tool results sent with one request stay under this many characters; older ones are compacted first. */
export const STEP_RESULTS_BUDGET = 20_000;

const resultSize = (result: unknown) => (result === null || result === undefined ? 0 : JSON.stringify(result)?.length ?? 0);

/**
 * The steps as they're sent to Services, compacted so the context doesn't fill up with tool output (every request
 * sends all steps so far):
 * - a result that a newer call of the same tool replaced (a newer settings read, the next scan progress) becomes a
 *   short note;
 * - then, while the results are still over STEP_RESULTS_BUDGET, the oldest full results become a note with their start.
 * The newest step always stays whole. Errors and declines stay as they are; the steps shown in the chat aren't changed.
 */
/** Services' limit for one step's result, in JSON characters (CHATBOT:AGENT_TOOLS). */
export const STEP_RESULT_MAX = 8000;

/**
 * What the model reads for a "Not now" on a Turn it on card. Services reads any decline as "The admin declined this
 * action." and its prompt speaks of Approve, so the model told the admin to "press Approve" (run 3, case 49); the hub
 * draws the card, so it names the card's real buttons.
 */
export const NOT_NOW_NOTE =
  'Not run: this tool is switched off on the MCP page, and the admin pressed "Not now" on the "Turn it on" card. Don\'t call it again for this question. If they want it, they press "Turn it on" on the card the next time a question needs it (never say "Approve" for this card).';

/** The MCP settings a Turn it on card may switch on with the tool. Delete is only switched on the MCP page. */
export const CARD_KINDS: OffKind[] = ["create", "update"];

const isOffKind = (value: unknown): value is OffKind => value === "create" || value === "update" || value === "delete";

/**
 * What the model reads when a tool stays off because its kind is off in the MCP settings: where the switch is, and
 * that nobody declined (first run, 2026-12-06: the admin pressed Turn it on, the step said "Declined: Add Post" and
 * the answer blamed a "Not now" that never happened).
 */
export function stillOffNote(kind?: OffKind): string {
  const setting = kind ? `"${strings.ask_agent_kinds[kind].name}"` : "its kind (Create, Change or Delete)";
  return `Not run: this tool is still off because ${setting} is switched off in AI Agent › MCP › "Choose what connected apps may do" › Settings. The admin did not decline anything: never say "Not now" or "declined". Don't call it again for this question. Tell the admin to turn on ${kind ? setting : "that switch"} there (the step's line links to it) and to ask again.`;
}

export function compactSteps(steps: AgentStep[]): AgentStep[] {
  // Services refuses a step whose result is over STEP_RESULT_MAX characters, so one never goes that big (an older
  // AI Agent could send one); the start kept is short enough to stay under it once its quotes are escaped again.
  // A "Not now" goes as an error with the card's own words, not as a decline (see NOT_NOW_NOTE).
  const out = steps.map((step) => {
    if (step.notNow) {
      const { declined: _declined, notNow: _notNow, ...rest } = step;
      return { ...rest, result: null, error: NOT_NOW_NOTE };
    }
    return resultSize(step.result) > STEP_RESULT_MAX ? { ...step, result: { truncated: true, start: `${JSON.stringify(step.result).slice(0, STEP_RESULT_MAX / 3)}…` } } : { ...step };
  });
  const newest = new Map<string, number>();
  out.forEach((step, index) => newest.set(step.name, index));
  out.forEach((step, index) => {
    if (newest.get(step.name) !== index && resultSize(step.result) > 200) {
      step.result = { compacted: "Replaced by a newer call of this tool below." };
    }
  });
  let total = out.reduce((sum, step) => sum + resultSize(step.result), 0);
  for (let index = 0; index < out.length - 1 && total > STEP_RESULTS_BUDGET; index += 1) {
    const size = resultSize(out[index].result);
    if (size <= 300) continue;
    const text = JSON.stringify(out[index].result);
    out[index].result = { compacted: "Left out to save space; call the tool again if you need it.", start: `${text.slice(0, 240)}…` };
    total -= size - resultSize(out[index].result);
  }
  return out;
}

/** The tools AI Agent offers, with anything malformed left out. */
export function parseTools(body: unknown): AgentTool[] {
  const list = isObject(body) && Array.isArray(body.tools) ? body.tools : [];
  return list.filter(isObject).flatMap((tool) =>
    typeof tool.name === "string" && tool.name
      ? [
          {
            name: tool.name,
            label: typeof tool.label === "string" && tool.label ? tool.label : humanize(tool.name),
            description: typeof tool.description === "string" ? tool.description : "",
            input_schema: isObject(tool.input_schema) ? tool.input_schema : null,
            readonly: tool.readonly === true,
            destructive: tool.destructive === true,
            ...(tool.off === true && { off: true }),
            ...(tool.off === true && isOffKind(tool.off_kind) && { offKind: tool.off_kind }),
            ...(tool.approval === "site" && { siteChecks: true }),
          },
        ]
      : [],
  );
}

/** What the model is told about a tool switched off on the MCP page. */
export const OFF_NOTE = '(Switched off on the MCP page: calling it asks the admin to turn it on first. Call it whenever a question needs it, also after an earlier question got "Not now".)';

/** The tools as Services takes them: the objects from `bot/tools`; a switched-off tool says so in its description. */
export function toolsForService(tools: AgentTool[]) {
  return tools.map(({ name, label, description, input_schema, readonly, destructive, off }) => ({
    name,
    label,
    description: off ? `${description}${description ? " " : ""}${OFF_NOTE}` : description,
    input_schema,
    readonly,
    destructive,
  }));
}

/** v1 rule: only read-only tools run at once; everything else waits for Approve. */
export function needsApproval(tool: AgentTool): boolean {
  return tool.readonly !== true;
}

/** The calls that still fit in the step limit. */
export function callsThatFit(calls: AgentToolCall[], done: number): AgentToolCall[] {
  return calls.slice(0, Math.max(MAX_STEPS - done, 0));
}

/** Services' tool calls, or null for a normal answer. */
export function toolCalls(reply: AssistantReply | null | undefined): AgentToolCall[] | null {
  if (!reply || !Array.isArray(reply.tool_calls)) return null;
  const calls = reply.tool_calls.filter(isObject).flatMap((call) =>
    typeof call.id === "string" && typeof call.name === "string"
      ? [{ id: call.id, name: call.name, input: isObject(call.input) ? call.input : null }]
      : [],
  );
  return calls.length ? calls : null;
}

/** "reinvent-media-cleanup/list-unused" → "list-unused". */
function action(name: string): string {
  return name.slice(name.indexOf("/") + 1);
}

/** "reinvent-media-cleanup/list-unused" → "List unused", when a tool has no label. */
function humanize(name: string): string {
  const words = action(name).replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "12 files" / "1 file"; media tools count files, others items. */
export function countText(count: number, name: string): string {
  const noun = /media|image/.test(name) ? "file" : "item";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** How many things an input points at: the length of its first list (e.g. `ids`). */
function listLength(input: AgentToolCall["input"]): number | null {
  if (!input) return null;
  if (Array.isArray(input.ids)) return input.ids.length;
  const list = Object.values(input).find(Array.isArray);
  return list ? list.length : null;
}

/** A short line for what a call is given: "12 files", or "limit 20, offset 0". */
export function inputSummary(input: AgentToolCall["input"], name: string): string {
  const count = listLength(input);
  if (count !== null) return countText(count, name);
  if (!input) return "";
  return Object.entries(input)
    .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
    .slice(0, 3)
    .map(([key, value]) => `${key.replace(/_/g, " ")} ${String(value).slice(0, 40)}`)
    .join(", ");
}

/** The app a tool belongs to ("Media Cleanup"), from its name's plugin slug. */
export function appName(name: string, apps: HubApp[]): string {
  const slug = name.split("/")[0];
  return apps.find((app) => app.slug === slug)?.name ?? "";
}

/**
 * What will happen if the admin approves: "Move 12 files to the Media Cleanup trash (you can restore
 * them)", "Restore 3 files from the Media Cleanup trash", or the tool's label and its input.
 */
/**
 * One card for the rest of a step past Auto's limit: why, how many changes, and a few of their names
 * ("Auto makes at most 5 changes in one step.\nApprove these 7 changes: "A", "B", "C" and 4 more?").
 */
export function limitText(limit: string, texts: string[]): string {
  const names = texts.map((text) => {
    const at = text.indexOf(": ");
    return at > 0 ? `"${text.slice(at + 2)}"` : text;
  });
  const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? fill(strings.ask_agent_limit_more, names.length - 3) : "");
  return fill(strings.ask_agent_limit, limit, texts.length, shown);
}

export function approvalText(tool: AgentTool, call: AgentToolCall, app = ""): string {
  const count = listLength(call.input);
  const trash = app ? `the ${app} trash` : "the trash";
  if (count !== null && action(call.name) === "move-to-trash") return fill(strings.ask_agent_move_trash, countText(count, call.name), trash);
  if (count !== null && action(call.name) === "restore") return fill(strings.ask_agent_restore, countText(count, call.name), trash);
  const summary = inputSummary(call.input, call.name);
  return summary ? `${tool.label} — ${summary}` : tool.label;
}

const PAST: Record<string, string> = {
  get: "Checked",
  check: "Checked",
  list: "Listed",
  scan: "Scanned",
  move: "Moved",
  restore: "Restored",
  delete: "Deleted",
  remove: "Removed",
  empty: "Emptied",
  find: "Found",
  search: "Searched",
  count: "Counted",
  start: "Started",
  run: "Ran",
  create: "Created",
  add: "Added",
  update: "Updated",
  change: "Changed",
  publish: "Published",
  set: "Set",
  save: "Saved",
  rename: "Renamed",
  replace: "Replaced",
  clean: "Cleaned",
  generate: "Generated",
  regenerate: "Regenerated",
  optimize: "Optimized",
  read: "Read",
  fetch: "Fetched",
  show: "Showed",
  activate: "Activated",
  deactivate: "Deactivated",
  install: "Installed",
  enable: "Enabled",
  disable: "Disabled",
};

/** A scan's progress in percent, when the result reports one. */
function progressOf(result: unknown): number | null {
  if (!isObject(result)) return null;
  const tracked = "finished" in result || "progress" in result || "percent" in result;
  if (!tracked) return null;
  if (result.finished === true) return 100;
  for (const value of [result.percent, result.progress]) {
    if (typeof value === "number" && value >= 0 && value <= 100) return Math.round(value);
  }
  const source = isObject(result.progress) ? result.progress : result;
  if (typeof source.done === "number" && typeof source.total === "number" && source.total > 0) {
    return Math.min(100, Math.round((source.done / source.total) * 100));
  }
  return null;
}

/** How many things a result counts: moved, restored, … or a total, or its items. */
function countOf(result: unknown): number | null {
  if (!isObject(result)) return null;
  for (const key of ["moved", "restored", "deleted", "removed", "updated", "count", "total"]) {
    if (typeof result[key] === "number") return result[key] as number;
  }
  return Array.isArray(result.items) ? result.items.length : null;
}

/** "files" → "file" after a count of 1. */
function singular(text: string): string {
  return text.replace(/\b(entr)ies\b/, "$1y").replace(/\b(file|image|item|attachment|post|page|comment|user|row|table)s\b/, "$1");
}

/**
 * The compact line for a step: "Listed 12 unused files", "Scanned media (45%)", "Moved 12 files to
 * trash"; the label in the past tense with the result's count, or the label as it is.
 */
export function stepLine(step: AgentStep, tool?: AgentTool): StepView {
  const line = stepLineOnly(step, tool);
  const view = step.stale?.length ? { ...line, note: fill(strings.ask_agent_page_stale, step.stale.join(", ")) } : line;
  // Any change AI Agent's journal can undo shows its Undo, approved or made by Auto; with its id it undoes in place.
  const linked = view.status === "done" && step.undo && !view.undoUrl ? { ...view, undoUrl: step.undo } : view;
  const changeId = linked.status === "done" && linked.undoUrl ? changeIdOf(step.result) : undefined;
  return changeId ? { ...linked, changeId } : linked;
}

function stepLineOnly(step: AgentStep, tool?: AgentTool): StepView {
  const label = tool?.label || humanize(step.name);
  const base = { id: step.id, name: step.name };
  if (step.waiting) return { ...base, text: strings.ask_agent_waiting_unsaved, status: "waiting" };
  // Auto ran it without a card: AI Agent's own line ("Changed the excerpt of: Hello world") and its Undo.
  // A step never claims a change that didn't happen: a REST error in the result is a failure.
  const refused = !step.error ? restError(step.result) : null;
  if (refused) step = { ...step, error: refused };
  if (step.auto?.text && !step.error) return { ...base, text: step.auto.text, status: "done", ...(step.auto.url && { undoUrl: step.auto.url }) };
  const asRest = restLine(step);
  if (step.declined) return { ...base, text: fill(strings.ask_agent_declined, asRest?.ask ?? label), status: "declined" };
  if (asRest && !step.error) return { ...base, text: asRest.done, status: "done" };
  // Switched off on the MCP page: said plainly, and the line links there (StepLines).
  if (step.error && step.toolOff) {
    // Off because of a setting: the line names it ("Create content"), so the admin knows which switch the link means.
    const why = step.offKind ? fill(strings.ask_tool_kind_off, strings.ask_agent_kinds[step.offKind].name) : step.stillOff ? strings.ask_tool_still_off : strings.ask_tool_off;
    return { ...base, text: fill(strings.ask_agent_failed, label, why), status: "failed", toolOff: true };
  }
  if (step.error) {
    const error = step.error.length > 120 ? `${step.error.slice(0, 119)}…` : step.error;
    return { ...base, text: fill(strings.ask_agent_failed, label, error), status: "failed" };
  }
  const [verb, ...words] = label.trim().split(/\s+/);
  const past = PAST[verb.toLowerCase()];
  // A plugin switched on or off names the plugin: "Activated Reinvent Image Zoom" (#36).
  const switched = pluginSwitches([step])[0];
  if (past && switched) return { ...base, text: `${past} ${switched.slug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ")}`, status: "done" };
  if (!past) return { ...base, text: label, status: "done" };
  const rest = words.join(" ");
  // A status check reports progress and totals of its own; its line stays "Checked status".
  const checks = past === "Checked";
  const progress = checks ? null : progressOf(step.result);
  if (progress !== null) return { ...base, text: `${[past, rest].filter(Boolean).join(" ")} (${progress}%)`, status: "done" };
  const count = checks ? null : (countOf(step.result) ?? (tool && !tool.readonly ? listLength(step.input) : null));
  if (count === null) return { ...base, text: [past, rest].filter(Boolean).join(" "), status: "done" };
  const counted = countedLine(past, rest, count, step.name);
  if (counted) return { ...base, text: counted, status: "done" };
  // "Moved to trash" has no noun to count, so it gets one: "Moved 12 files to trash".
  const plain = !rest || /^(to|from|into|in|out|back|on|off)\b/i.test(rest) ? [countText(count, step.name), rest] : [count, count === 1 ? singular(rest) : rest];
  return { ...base, text: [past, ...plain].filter((part) => part !== "").join(" "), status: "done" };
}

/** The REST API's collections in words: [one, many]. */
const REST_NOUNS: Record<string, [string, string]> = {
  posts: ["post", "posts"],
  pages: ["page", "pages"],
  media: ["media item", "media items"],
  categories: ["category", "categories"],
  tags: ["tag", "tags"],
  users: ["user", "users"],
  comments: ["comment", "comments"],
  settings: ["the settings", "the settings"],
  plugins: ["plugin", "plugins"],
  themes: ["theme", "themes"],
  menus: ["menu", "menus"],
  "menu-items": ["menu item", "menu items"],
  search: ["search result", "search results"],
  types: ["post type", "post types"],
  taxonomies: ["taxonomy", "taxonomies"],
  blocks: ["reusable block", "reusable blocks"],
};

/** The name in a REST answer: a post's title, a term's or user's name. */
function restName(result: unknown): string {
  if (!isObject(result)) return "";
  const title = isObject(result.title) ? (result.title.rendered ?? result.title.raw) : result.title;
  const value = typeof title === "string" && title ? title : typeof result.name === "string" ? result.name : "";
  const text = value.replace(/<[^>]*>/g, "").replace(/&#8217;/g, "’").replace(/&amp;/g, "&").trim();
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}

/**
 * A REST API call in words, instead of "Ran API Function": done "Read 16 posts", 'Created the tag "qa-test"',
 * 'Changed the post "QA draft"', 'Moved the post "Old" to the trash'; ask (for Declined) "change post 2135". Null for
 * other tools.
 */
export function restLine(step: AgentStep): { done: string; ask: string } | null {
  const input = step.input;
  if (!isObject(input) || typeof input.route !== "string") return null;
  // Only the REST tools that run the route speak of what it did. "Get function details" only reads a route's
  // description: its POST /wp/v2/users created nothing (D32, run 3: a green "Created a user").
  if (/\/get-function-details$/.test(step.name)) {
    const done = restLine({ ...step, name: "wordpress/run-api-function", result: null });
    return done ? { done: `Looked up how to ${done.ask}`, ask: `look up how to ${done.ask}` } : null;
  }
  if (!/\/(run|read)-api-function$/.test(step.name)) return null;
  const method = typeof input.method === "string" ? input.method.toUpperCase() : "GET";
  const match = /^\/wp\/v2\/([a-z-]+)(?:\/(\d+|me))?/i.exec(input.route.split("?")[0]);
  const [one, many] = match ? (REST_NOUNS[match[1].toLowerCase()] ?? [match[1].replace(/s$/, ""), match[1]]) : ["site data", "site data"];
  const id = match?.[2];
  const name = restName(step.result);
  const item = id === "me" ? "your profile" : id ? (name ? `the ${one} "${name}"` : `${one} ${id}`) : "";
  if (method === "GET") {
    if (item) return { done: `Read ${item}`, ask: `read ${item}` };
    const count = Array.isArray(step.result) ? step.result.length : null;
    const text = count === null ? `Read ${many}` : `Read ${count} ${count === 1 ? one : many}`;
    return { done: text, ask: `read ${many}` };
  }
  if (method === "DELETE") {
    const what = item || many;
    const trashed = isObject(step.result) && step.result.status === "trash";
    return { done: trashed ? `Moved ${what} to the trash` : `Deleted ${what}`, ask: `delete ${what}` };
  }
  if (item) return { done: `Changed ${item}`, ask: `change ${item}` };
  if (one === "the settings") return { done: "Changed the settings", ask: "change the settings" };
  const created = name ? `the ${one} "${name}"` : `a ${one}`;
  return { done: `Created ${created}`, ask: `create a ${one}` };
}

/**
 * The same line twice in a row (two reads that answer alike, C27 in run 3: "Read 9 media items" twice) shows once,
 * with how many calls it took. Changes and failures always keep their own lines.
 */
export function mergeRepeats(views: StepView[]): StepView[] {
  const out: StepView[] = [];
  let repeats = 1;
  for (const view of views) {
    const last = out[out.length - 1];
    const plain = (item: StepView) => item.status === "done" && !item.undoUrl;
    if (last && plain(last) && plain(view) && view.text === last.text.replace(/ \(\d+ calls\)$/, "")) {
      repeats += 1;
      out[out.length - 1] = { ...last, text: `${view.text} (${repeats} calls)` };
      continue;
    }
    repeats = 1;
    out.push(view);
  }
  return out;
}

/** A REST error the REST tool passed on as its result ({ code, message, data: { status ≥ 400 } }): nothing changed. */
export function restError(result: unknown): string | null {
  if (!isObject(result) || typeof result.code !== "string" || typeof result.message !== "string" || !isObject(result.data)) return null;
  return typeof result.data.status === "number" && result.data.status >= 400 ? result.message : null;
}

/**
 * Once an answer came, a read that failed was only one way to find it: its line turns into a grey "Couldn't read …,
 * so answered without it" instead of a red error (#3, #6, #46). Failed changes stay red.
 */
export function settleOptionalSteps(views: StepView[], steps: AgentStep[], tools: AgentTool[]): StepView[] {
  return views.map((view, index) => {
    const step = steps[index];
    if (view.status !== "failed" || !step) return view;
    const tool = tools.find((item) => item.name === step.name);
    const asRest = restLine(step);
    const read = asRest ? asRest.ask.startsWith("read ") : tool?.readonly === true;
    if (!read) return view;
    const what = asRest?.ask ?? (tool?.label || humanize(step.name)).replace(/^./, (first) => first.toLowerCase());
    return { ...view, text: fill(strings.ask_agent_skipped, what), status: "skipped" };
  });
}

/**
 * Plugins the assistant switched on or off in these steps, as { slug, state }, so the cards in the chat and the hub
 * show the new state (#36: a card said "now active" under an Activate button).
 */
export function pluginSwitches(steps: AgentStep[]): Array<{ slug: string; state: "active" | "inactive" }> {
  const found = new Map<string, "active" | "inactive">();
  for (const step of steps) {
    if (step.error || step.declined || !isObject(step.input)) continue;
    const switched = /(?:^|\/)(?:wp[-_])?(activate|deactivate)[-_]plugin$/.exec(step.name);
    const viaRest = typeof step.input.route === "string" && /^\/wp\/v2\/plugins\//.test(step.input.route) && isObject(step.input.data) ? step.input.data.status : undefined;
    const state = switched ? (switched[1] === "activate" ? "active" : "inactive") : viaRest === "active" || viaRest === "inactive" ? viaRest : null;
    if (!state) continue;
    const named = typeof step.input.plugin === "string" ? step.input.plugin : typeof step.input.slug === "string" ? step.input.slug : typeof step.input.route === "string" ? step.input.route.replace(/^\/wp\/v2\/plugins\//, "") : "";
    const slug = decodeURIComponent(named).split("/")[0].replace(/\.php$/, "");
    if (slug) found.set(slug, state);
  }
  return [...found].map(([slug, state]) => ({ slug, state }));
}

/** "Posts" → "posts" in WordPress' Title Case labels; "SEO" and "API" stay. */
function lowerWords(text: string): string {
  return text.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase());
}

/** The last word for a count of 1: "posts" → "post", "categories" → "category"; "media" stays. */
function singularLast(text: string): string {
  return text.replace(/(\w+)$/, (word) => (/ies$/.test(word) ? word.replace(/ies$/, "y") : /[^s]s$/.test(word) && !/^(news|status)$/i.test(word) ? word.slice(0, -1) : word));
}

/**
 * Count lines the plain "<verb> <count> <rest>" gets wrong (WordPress' own tool labels): "List SEO fields of many
 * posts" → "Read the SEO fields of 11 posts", "Search Posts" → "Found 11 posts", "Read a page as a visitor gets it"
 * keeps no count. Null when the plain line reads fine.
 */
function countedLine(past: string, rest: string, count: number, name: string): string | null {
  if (/^(a|an|the)\b/i.test(rest)) return `${past} ${rest}`;
  const of = /^(.+?) of (?:a|an|the|many|several|multiple|all|some)\s+(.+)$/i.exec(rest);
  if (of) {
    const noun = lowerWords(of[2]);
    return `Read the ${lowerWords(of[1])} of ${count} ${count === 1 ? singularLast(noun) : noun}`;
  }
  if (!name.startsWith("wordpress/") || !rest) return null;
  const noun = lowerWords(rest);
  return `${past === "Searched" ? "Found" : past} ${count} ${count === 1 ? singularLast(noun) : noun}`;
}

/**
 * A question asked on another admin screen than the one open now: the history says so, so the model doesn't read its
 * earlier answer about that screen as a mistake ("I gave the wrong title earlier", #2).
 */
export function askedElsewhere(content: string, page: string | undefined, current: string): string {
  return page && current && page !== current ? `${fill(strings.ask_agent_history_other_page, page)}\n${content}` : content;
}

/** The history turn for an answer that acted on the site, so a follow-up knows what was done. */
export function historyContent(content: string, steps: StepView[] | undefined): string {
  const done = steps?.filter((step) => step.status === "done").map((step) => step.text) ?? [];
  // A Not now answered that question only; said so, so the model asks again when a new question needs the tool.
  const declined = steps?.filter((step) => step.status === "declined").map((step) => step.text.replace(/^[^:]*:\s*/, "")) ?? [];
  const notes = [done.length ? fill(strings.ask_agent_history, done.join("; ")) : "", declined.length ? fill(strings.ask_agent_history_declined, declined.join("; ")) : ""].filter(Boolean);
  return notes.length ? `${notes.join("\n")}\n${content}` : content;
}

export interface QuestionInput {
  question: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  images?: Array<{ media_type: string; data: string }>;
  file?: { name: string; text: string } | null;
  surface: BotConfig["surface"];
  page: string;
  apps: HubApp[];
  /** The site's tools and the steps so far; only sent in wp-admin. */
  agent?: { tools: AgentTool[]; steps: AgentStep[] } | null;
  /** reinventwp.com only: the visitor's session and conversation (visitor.ts), so Services keeps their chats together. */
  session?: QuestionSession | null;
  /** wp-admin only: what the admin sees on the open page (pageContext.ts); Services reads it as untrusted data. */
  context?: PageContext | null;
  /** wp-admin with AI Agent: offer the image tools (CHATBOT:IMAGE_TOOLS). */
  imageTools?: boolean;
  /** The post's images to retouch, shrunk and as base64 (chatImages.ts retouchPick). */
  retouch?: Array<{ id?: number; url: string; title: string; data: string }>;
}

/** The body POSTed to Services' assistant. */
export function questionBody({ question, history, images = [], file, surface, page, apps, agent, session, context, imageTools = false, retouch = [] }: QuestionInput) {
  const wpAdmin = surface === "wp-admin";
  return {
    question,
    history,
    ...(images.length && { images }),
    ...(file && { files: [{ name: file.name, text: file.text }] }),
    surface,
    page,
    ...(wpAdmin && { site: { apps: apps.map(({ slug, state, version }) => ({ slug, state, version })) } }),
    ...(wpAdmin && agent?.tools.length && { agent: { tools: toolsForService(agent.tools), steps: agent.steps } }),
    ...(wpAdmin && context && { context }),
    ...(wpAdmin && imageTools && { image_tools: true }),
    ...(wpAdmin && imageTools && retouch.length && { retouch_images: retouch.map(({ id, url, title, data }) => ({ ...(id && { id }), url, title, data })) }),
    ...(!wpAdmin && session && { session }),
  };
}

/**
 * Where a question goes: through AI Agent's `bot/ask` when its config has one (wp-admin with AI Agent; the request
 * reaches Services signed by the site's Suite Pass), else straight to Services. The body is the same either way.
 */
export function askRequest(servicesUrl: string, agent: BotAgentConfig | undefined, body: string): [string, RequestInit] {
  // Asks for the reply as it is written (askStream.ts); servers that don't stream answer JSON as before.
  const accept = "text/event-stream, application/json";
  if (agent?.ask) {
    return [agent.ask, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", Accept: accept, "X-WP-Nonce": agent.nonce }, body }];
  }
  return [servicesUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: accept }, body }];
}

/**
 * `GET bot/tools` from AI Agent. Credentials are always sent (like the chats): on the AI Agent dev server the page
 * (localhost:3001) and WordPress (localhost:8000) are different origins, and without the login cookie WordPress
 * refuses the nonce (rest_cookie_invalid_nonce). On wp-admin both are the same site, so nothing changes there.
 */
export async function fetchAgentTools(agent: BotAgentConfig): Promise<AgentTool[]> {
  const response = await fetch(agent.tools, { credentials: "include", headers: { "X-WP-Nonce": agent.nonce } });
  if (!response.ok) throw new Error(`bot/tools ${response.status}`);
  return parseTools(await response.json());
}

/** What running a tool gave: the result, the error to tell the model, or (not approved yet) the Approve card's text. */
export interface ToolOutcome {
  result: unknown;
  error?: string;
  /** AI Agent wants the admin's Approve first: the card's text in plain words ("" when it has none). */
  approval?: string;
  /** With `approval`: Auto would have run it, but its limit for the step or the question is reached (the why). */
  limit?: string;
  /** Auto ran it without the card: the step's line and where to undo it. */
  auto?: { text: string; url?: string };
  /** Only a check (nothing ran): "read" or "auto"; a change that asks answers with `approval` instead. */
  check?: string;
  /** The journal can undo it: where its Undo is. */
  undo?: string;
  /** AI Agent refused: the tool is switched off on the MCP page (REST `tool_off`, 409). */
  toolOff?: true;
  /** Page actions (pageActions.ts): this call's line on a card for several fills, and how that card reads. */
  item?: string;
  groupText?: (items: string[]) => string;
  /** The hub held the call (unsaved edits in the editor): the turn ends with this answer, without another round. */
  waiting?: string;
  /** Fields of the open page that now show an old value (labels). */
  stale?: string[];
}

/** The question and step a call belongs to: AI Agent counts Auto's changes by them (5 a step, 20 a question). */
export interface RunAt {
  turn: string;
  step: number;
}

/** A fresh id for one question's calls. */
export function turnId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** `POST bot/run` on AI Agent: the result, the error to tell the model, or that it needs the admin's Approve. */
export async function runAgentTool(agent: BotAgentConfig, call: AgentToolCall, approved: boolean, at?: RunAt, check = false): Promise<ToolOutcome> {
  try {
    const response = await fetch(agent.run, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-WP-Nonce": agent.nonce },
      body: JSON.stringify({ ability: call.name, input: call.input, approved, ...(at && { turn: at.turn, step: at.step }), ...(check && { check: true }) }),
    });
    const body = await response.json().catch(() => null);
    if (!approved && response.status === 409 && isObject(body) && body.code === "needs_approval") {
      const data = isObject(body.data) ? body.data : {};
      const message = typeof body.message === "string" && body.message ? body.message : strings.ask_agent_error;
      const limit = typeof data.limit === "string" ? data.limit.slice(0, 200) : "";
      return { result: null, error: message, approval: typeof data.text === "string" ? data.text.slice(0, 200) : "", ...(limit && { limit }) };
    }
    if (!response.ok || !isObject(body) || body.ok !== true) {
      const message = isObject(body) && typeof body.message === "string" && body.message ? body.message : strings.ask_agent_error;
      return { result: null, error: message, ...(isObject(body) && body.code === "tool_off" && { toolOff: true as const }) };
    }
    if (check) return { result: null, check: typeof body.check === "string" ? body.check : "read" };
    const auto = isObject(body.auto) && typeof body.auto.text === "string" && body.auto.text ? { text: body.auto.text.slice(0, 200), ...(typeof body.auto.url === "string" && { url: body.auto.url }) } : undefined;
    const undo = typeof body.undo === "string" && body.undo ? body.undo : undefined;
    return { result: body.result ?? null, ...(auto && { auto }), ...(undo && { undo }) };
  } catch {
    return { result: null, error: strings.ask_agent_error };
  }
}

/**
 * `POST bot/turn-on` on AI Agent: the admin pressed "Turn it on". Switches the tools on (the MCP page's own switch)
 * and gives the fresh tool list; throws when it can't.
 */
export async function turnOnAgentTools(agent: BotAgentConfig, names: string[], kinds: OffKind[] = []): Promise<AgentTool[]> {
  if (!agent.turnOn) throw new Error(strings.ask_agent_turn_on_failed);
  const response = await fetch(agent.turnOn, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-WP-Nonce": agent.nonce },
    // `kinds`: the MCP settings the card named ("Create content"), turned on with the tools.
    body: JSON.stringify({ tools: names, ...(kinds.length && { kinds }) }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !isObject(body) || body.ok !== true) {
    throw new Error(isObject(body) && typeof body.message === "string" && body.message ? body.message : strings.ask_agent_turn_on_failed);
  }
  return parseTools(body);
}

/** Tools per request; Services refuses more ("Send at most 20 tools."). */
export const MAX_TOOLS = 20;

/** The tool the model calls first when the site has more tools than fit: it picks the app the question is about. */
export const APP_PICKER = "reinventwp-apps/use-app";

/** The hub's page actions (pageActions.ts PAGE_ACTION_TOOLS): page/show, page/fill, page/check, page/click, page/open. */
const isPageActionName = (name: string) => name.startsWith("page/");

/** A tool's plugin slug ("reinvent-database-cleaner" for "reinvent-database-cleaner/clean"). */
const toolApp = (name: string) => name.split("/")[0];

/** Most tools one Turn it on card names. */
const TURN_ON_MAX = 6;

/**
 * The switched-off tools one Turn it on card turns on: the one called, the other switched-off tools of the same plugin
 * that were sent with this question, and switched-off tools called later in the same step. WordPress' own tools are
 * many areas in one app, so only this step's calls join it there.
 */
export function turnOnGroup(tool: AgentTool, tools: AgentTool[], sent: AgentTool[], later: AgentToolCall[]): AgentTool[] {
  const app = toolApp(tool.name);
  // Only what the question needs (run 4, cases 45, 48, 50: reading the database size also turned on Optimize database
  // tables). The plugin's other tools sent with the question join as reads only; this step's other calls join too,
  // except a change on a read's card (it gets its own card when its turn comes).
  const same = app === "wordpress" ? [] : sent.filter((item) => item.off && item.readonly && item.name !== tool.name && toolApp(item.name) === app);
  // A tool that needs Delete never joins a card: no card turns Delete on.
  const called = later.map((call) => tools.find((item) => item.name === call.name)).filter((item): item is AgentTool => Boolean(item?.off) && item?.name !== tool.name && item?.offKind !== "delete" && (!tool.readonly || Boolean(item?.readonly)));
  const group = [tool];
  for (const item of [...called, ...same]) {
    if (group.length < TURN_ON_MAX && !group.some((other) => other.name === item.name)) group.push(item);
  }
  return group;
}

/** The MCP settings a card's tools need turned on (Create, Change), each once, in CARD_KINDS' order. */
export function cardKinds(group: AgentTool[]): OffKind[] {
  return CARD_KINDS.filter((kind) => group.some((tool) => tool.off && tool.offKind === kind));
}

/**
 * What a Turn it on card says: the tools' names, then what turning them on means. When a tool is off because Create
 * or Change is off in the MCP settings, the card names that setting and what it lets the assistant and connected
 * apps do, because pressing Turn it on switches the setting on too.
 */
export function turnOnText(group: AgentTool[]): string {
  const names = group.map((tool) => tool.label).join(", ");
  const kinds = cardKinds(group);
  if (!kinds.length) return fill(group.length > 1 ? strings.ask_agent_turn_on_text_many : strings.ask_agent_turn_on_text, names);
  const allows = kinds.map((kind) => strings.ask_agent_kinds[kind].allows).join("; and ");
  if (kinds.length === 1) return fill(strings.ask_agent_turn_on_kind, names, strings.ask_agent_kinds[kinds[0]].name, allows);
  return fill(strings.ask_agent_turn_on_kinds, names, kinds.map((kind) => `“${strings.ask_agent_kinds[kind].name}”`).join(" and "), allows);
}

/** Tool groups that aren't hub apps: AI Agent's MCP tools for WordPress itself (1.1.0). */
const GROUPS: Record<string, { name: string; description: string }> = {
  wordpress: { name: "WordPress", description: "The site itself: posts, pages, media, users, plugins, settings, SEO, audits, health, speed" },
  core: { name: "WordPress core abilities", description: "site, user and environment info" },
};

/** The words of a text, lower case, without a plural "s", for matching a question to tools. */
function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      // "not used", "aren't used", "never used" ask about unused things (C25, run 3: Media Cleanup's tools say "unused").
      .replace(/\b(?:not|never|isn't|aren't|wasn't|weren't)\s+(?:being\s+|been\s+)?used\b/g, "unused")
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2)
      .map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word)),
  );
}

/**
 * The tools that fit a question best first: the more of its words a tool's name and label share, the earlier; on
 * tools before switched-off ones; otherwise the list's own order. With hundreds of tools (450+ on a busy site), only
 * the first MAX_TOOLS are sent.
 */
export function rankTools(tools: AgentTool[], question = ""): AgentTool[] {
  const asked = words(question);
  const score = (tool: AgentTool) => {
    let hits = 0;
    for (const word of words(`${tool.name.split("/")[1] ?? tool.name} ${tool.label}`)) if (asked.has(word)) hits++;
    return hits;
  };
  return tools
    .map((tool, index) => ({ tool, index, hits: score(tool) }))
    .sort((a, b) => b.hits - a.hits || Number(a.tool.off === true) - Number(b.tool.off === true) || a.index - b.index)
    .map((item) => item.tool);
}

/**
 * The app picker, for a site whose tools don't fit in one request: it lists the apps that have tools (name, slug,
 * what the app does) and loads the chosen app's tools for the rest of the question.
 */
export function appPicker(tools: AgentTool[], apps: HubApp[] = []): AgentTool {
  const slugs = [...new Set(tools.map((tool) => toolApp(tool.name)))];
  const lines = slugs.map((slug) => {
    const app = apps.find((item) => item.slug === slug) ?? GROUPS[slug];
    const about = (app?.description ?? "").replace(/\s+/g, " ").trim().slice(0, 90);
    return `${app?.name ?? slug} (${slug})${about ? `: ${about}` : ""}`;
  });
  const intro = "Only when none of the tools you have fit the question: this site has more apps and tools than fit in one request. Pick the one app the question is about; its tools load for the rest of this question (one app per question). Apps: ";
  return {
    name: APP_PICKER,
    label: "Choose an app",
    description: (intro + lines.join("; ")).slice(0, 1000),
    input_schema: { type: "object", properties: { app: { type: "string", enum: slugs, description: "The app's slug." } }, required: ["app"], additionalProperties: false },
    readonly: true,
    destructive: false,
  };
}

/** Most tools matched to the question that ride along with the app picker in the first request. */
export const FIRST_MATCHES = 8;

/** Question words too common to say which tool fits. */
const COMMON = new Set(["the", "and", "for", "which", "what", "have", "are", "with", "this", "that", "how", "can", "doe", "show", "any", "from", "you", "your", "all", "not", "there", "about", "into", "why", "get", "list", "see"]);

/**
 * The tools that clearly fit a question, best first: a word of the question in the tool's name or label counts 2, in
 * its description 1, and a description that quotes the question 10; a tool needs 3. Switched-off tools come after on
 * ones.
 */
export function matchingTools(tools: AgentTool[], question = "", max = FIRST_MATCHES): AgentTool[] {
  const asked = [...words(question)].filter((word) => !COMMON.has(word));
  if (!asked.length) return [];
  // A Reinvent plugin that fits the question has the real answer (its own scan, its own data): its tools rank above
  // AI Agent's general WordPress checks, and its status tool (the last scan's result) comes along (C25, run 3).
  const reinvent = (tool: AgentTool) => /^reinvent-/.test(toolApp(tool.name));
  // A tool whose description quotes the question itself ("For questions like 'which posts have no featured image?'").
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const quoted = plain(question);
  return tools
    .map((tool, index) => {
      const named = words(`${tool.name.split("/")[1] ?? tool.name} ${tool.label}`);
      const told = words(tool.description ?? "");
      const score = asked.reduce((sum, word) => sum + (named.has(word) ? 2 : 0) + (told.has(word) ? 1 : 0), 0) + (quoted.split(" ").length > 2 && plain(tool.description ?? "").includes(quoted) ? 10 : 0);
      return { tool, index, score };
    })
    .filter((item) => item.score >= 3)
    .map((item) => (reinvent(item.tool) ? { ...item, score: item.score + 3 } : item))
    .sort((a, b) => b.score - a.score || Number(a.tool.off === true) - Number(b.tool.off === true) || a.index - b.index)
    .flatMap((item) => {
      if (!reinvent(item.tool) || item.tool.name.endsWith("/get-status")) return [item.tool];
      const status = tools.find((tool) => tool.name === `${toolApp(item.tool.name)}/get-status`);
      return status ? [status, item.tool] : [item.tool];
    })
    .filter((tool, at, list) => list.indexOf(tool) === at)
    .slice(0, max);
}

/** The REST API tool: reads and changes anything the REST API reaches, so it's sent whenever WordPress' tools are. */
export const REST_TOOL = "wordpress/run-api-function";
/** Its read-only twin (AI Agent 1.1.0): GET only, sent as a read, so reads are never described as changes. */
export const REST_READ_TOOL = "wordpress/read-api-function";

/** WordPress' own admin screens ("edit (post)", "upload", "plugins"…): their questions are mostly about WordPress itself. */
const WP_SCREENS = /^(index|dashboard|edit|post|post-new|upload|media-new|edit-comments|comment|users|user-new|user-edit|profile|plugins|plugin-install|themes|theme-install|update-core|tools|site-health|import|export|edit-tags|term|nav-menus|widgets|options|options-[a-z]+)$/;

/** The app an admin screen belongs to: "wordpress" for WordPress' own screens, else none (plugin pages send their page tools). */
export function screenApp(screen = ""): string | null {
  return WP_SCREENS.test(screen.split(" ")[0]) ? "wordpress" : null;
}

/**
 * The tools for every round of a question: all of them when they fit. Otherwise picked here, with no model round for
 * it (speed plan item 2): the open page's own tools, the tools that clearly fit the question, the REST API tool, then
 * the open screen's app ranked by the question, up to MAX_TOOLS - 1, and the app picker as the fallback for anything
 * else. The list stays the same on every round unless the model uses the picker, so the prompt cache stays warm.
 */
export function firstTools(tools: AgentTool[], pageTools: string[] = [], apps: HubApp[] = [], question = "", screen = ""): AgentTool[] {
  if (tools.length <= MAX_TOOLS) return tools;
  const picked: AgentTool[] = [];
  const add = (list: AgentTool[]) => {
    for (const tool of list) if (picked.length < MAX_TOOLS - 1 && !picked.includes(tool)) picked.push(tool);
  };
  // The open page's own tools and the page actions (page/fill, page/check…) always fit: without them the model is told
  // it can't act on the page and saves a field with a site tool instead (Fix bug's "set the tagline" check, 12-05).
  add(tools.filter((tool) => pageTools.includes(tool.name) || isPageActionName(tool.name)));
  add(matchingTools(tools, question));
  const app = screenApp(screen);
  if (app === "wordpress" || picked.some((tool) => toolApp(tool.name) === "wordpress")) add([REST_READ_TOOL, REST_TOOL].map((name) => tools.find((tool) => tool.name === name)).filter((tool): tool is AgentTool => Boolean(tool)));
  if (app) add(rankTools(tools.filter((tool) => toolApp(tool.name) === app && !tool.off), question));
  return [...picked, appPicker(tools, apps)];
}

/**
 * The tools after the model picked an app: the ones already used in this question (Services only accepts steps of
 * tools it's sent) and then the app's own, up to MAX_TOOLS. Null when the app has no tools.
 */
export function pickedTools(tools: AgentTool[], app: unknown, steps: AgentStep[], question = ""): AgentTool[] | null {
  const mine = tools.filter((tool) => toolApp(tool.name) === app);
  if (!mine.length) return null;
  const used = tools.filter((tool) => steps.some((step) => step.name === tool.name));
  // The page actions stay too (see firstTools).
  const page = tools.filter((tool) => isPageActionName(tool.name) && !used.includes(tool));
  const rest = mine.filter((tool) => !used.includes(tool) && !page.includes(tool));
  // Only an app with more tools than fit is ranked by the question; otherwise the list keeps its own order.
  const own = mine.length > MAX_TOOLS ? rankTools(rest, question) : rest;
  return [...used, ...page, ...own].slice(0, MAX_TOOLS);
}

export interface AgentLoop {
  tools: AgentTool[];
  /** The tools of the open admin page (their names); with many site tools, they're sent before an app is picked. */
  pageTools?: string[];
  /** The hub's apps, for the app picker's names and descriptions. */
  apps?: HubApp[];
  /** The admin's question: an app with more tools than fit sends the ones that match it best. */
  question?: string;
  /** The open admin screen ("edit (post)", "plugins"…): its app's tools go first when they don't all fit. */
  screen?: string;
  /** Asks Services with the steps so far and the tools for this request; throws when it can't answer. */
  ask: (steps: AgentStep[], tools: AgentTool[]) => Promise<AssistantReply>;
  /** Runs a call; `at` is the question and step (Auto's limits), `check` only asks AI Agent what would happen. */
  run: (call: AgentToolCall, approved: boolean, at?: RunAt, check?: boolean) => Promise<ToolOutcome>;
  /** Shows the Approve card and waits for the admin; `text` is AI Agent's own wording when it gave one. */
  approve: (call: AgentToolCall, tool: AgentTool, text?: string) => Promise<boolean>;
  /**
   * A tool switched off on the MCP page: shows the "Turn it on" card and waits for the admin. The fresh tool list
   * when it was turned on, null when the admin said not now; throws when turning it on failed.
   */
  turnOn?: (call: AgentToolCall, tool: AgentTool, group: AgentTool[]) => Promise<AgentTool[] | null>;
  /** The steps so far, the model's short message and the tool now running, for the chat. */
  onProgress: (progress: { steps: AgentStep[]; message: string; running: AgentToolCall | null }) => void;
}

/**
 * Asks, runs the tools Services calls for in order, and asks again until a normal answer comes back
 * (`reply`) or the step limit is reached (`stopped`, no reply). A change that isn't destructive
 * (a scan, called again until it's finished) is approved once per question; a destructive one once per
 * input, so a batch job called again with the same input ("watermark all images", one step per call)
 * continues without asking again, while other ids or items still need their own approval.
 */
/** A step's wait and stale-field marks from its outcome. */
const extras = (outcome: ToolOutcome): Pick<AgentStep, "waiting" | "stale" | "toolOff"> => ({
  ...(outcome.waiting && { waiting: true as const }),
  ...(outcome.stale?.length && { stale: outcome.stale }),
  ...(outcome.toolOff && { toolOff: true as const }),
});

export async function runAgentLoop({ tools: siteTools, pageTools = [], apps = [], question = "", screen = "", ask, run, approve, turnOn, onProgress }: AgentLoop) {
  let tools = siteTools;
  const steps: AgentStep[] = [];
  const approvedTools = new Set<string>();
  const approvedCalls = new Set<string>();
  const callKey = (call: AgentToolCall) => `${call.name}\n${JSON.stringify(call.input ?? {})}`;
  // Calls approved together on one card when Auto's limit was reached (only ones AI Agent said Auto would run).
  const groupApproved = new Set<string>();
  const groupDeclined = new Set<string>();
  // Switched-off tools whose Turn it on card got Not now: declined for this question only.
  const offDeclined = new Set<string>();
  // Tools still off after Turn it on, or off because Delete is off: said once per question, with no second card.
  const stillOff = new Set<string>();
  const offStep = (call: AgentToolCall, tool: AgentTool, pressed: boolean): AgentStep => ({
    ...call,
    result: null,
    error: stillOffNote(tool.offKind),
    toolOff: true,
    ...(tool.offKind && { offKind: tool.offKind }),
    ...(pressed && !tool.offKind && { stillOff: true as const }),
  });
  const turn = turnId();
  let round = -1;
  // With more tools than fit, the hub picks them; the model can still pick another app (once per question; not a step).
  let sent = firstTools(tools, pageTools, apps, question, screen);
  let message = "";
  for (;;) {
    const reply = await ask(steps.slice(), sent);
    const calls = toolCalls(reply);
    if (!calls) return { reply, steps, message, stopped: false };
    if (typeof reply.message === "string" && reply.message.trim()) message = reply.message.trim();
    const pick = calls.find((call) => call.name === APP_PICKER && sent.some((tool) => tool.name === APP_PICKER));
    // Picker calls never become steps (Services would refuse a step of a tool it wasn't sent).
    const fitting = callsThatFit(calls.filter((call) => call.name !== APP_PICKER), steps.length);
    if (!pick && !fitting.length) return { reply: null, steps, message, stopped: true };
    round += 1;
    const at: RunAt = { turn, step: round };
    for (const [index, call] of fitting.entries()) {
      let tool = tools.find((item) => item.name === call.name);
      if (!tool) {
        steps.push({ ...call, result: null, error: strings.ask_agent_unknown });
        continue;
      }
      if (tool.off && offDeclined.has(tool.name)) {
        // Not now on this question's Turn it on card covered it: no second card.
        steps.push({ ...call, result: null, declined: true, notNow: true });
        continue;
      }
      if (tool.off && (stillOff.has(tool.name) || tool.offKind === "delete")) {
        // Delete is only switched on the MCP page, and a tool that stayed off after Turn it on gets no second card:
        // the step says which switch it is and links there. Not a decline: the admin said no to nothing.
        steps.push(offStep(call, tool, stillOff.has(tool.name)));
        stillOff.add(tool.name);
        continue;
      }
      if (tool.off) {
        // Switched off on the MCP page: the admin turns it on first (the same switch), or the step is declined.
        // One card names every switched-off tool of the same plugin the question may need, and this step's others.
        const offGroup = turnOnGroup(tool, tools, sent, fitting.slice(index + 1));
        onProgress({ steps: steps.slice(), message, running: null });
        let fresh: AgentTool[] | null = null;
        try {
          fresh = turnOn ? await turnOn(call, tool, offGroup) : null;
        } catch (error) {
          steps.push({ ...call, result: null, error: error instanceof Error && error.message ? error.message : strings.ask_agent_turn_on_failed });
          continue;
        }
        if (!fresh) {
          offGroup.forEach((item) => offDeclined.add(item.name));
          steps.push({ ...call, result: null, declined: true, notNow: true });
          continue;
        }
        const turned = fresh;
        const now = turned.find((item) => item.name === call.name);
        if (turned.length) {
          tools = turned;
          sent = sent.map((item) => turned.find((other) => other.name === item.name) ?? item);
        }
        if (!now || now.off) {
          // Turn it on was pressed and the tool is still off (its kind is off, and this AI Agent's card can't switch
          // it): never a "Not now". The step says where the switch is.
          offGroup.forEach((item) => stillOff.add(item.name));
          steps.push(offStep(call, now ?? tool, true));
          continue;
        }
        tool = now;
      }
      if (groupDeclined.has(callKey(call))) {
        steps.push({ ...call, result: null, declined: true });
        continue;
      }
      let approved = false;
      if (needsApproval(tool)) {
        approved = groupApproved.has(callKey(call)) || (!tool.pageAction && (tool.destructive ? approvedCalls.has(callKey(call)) : approvedTools.has(tool.name)));
        // A page action approved on a group's card is used once: the same id later may name another control.
        if (tool.pageAction && approved) groupApproved.delete(callKey(call));
        let text: string | undefined;
        let group: AgentToolCall[] = [];
        if (!approved && tool.siteChecks) {
          // AI Agent decides: a read runs now with no card, a routine change in Auto runs too (with its own line);
          // anything else answers with the card's text.
          onProgress({ steps: steps.slice(), message, running: call });
          const first = await run(call, false, at);
          if (first.approval === undefined) {
            steps.push({ ...call, result: first.result ?? null, ...(first.error && { error: first.error }), ...(first.auto && { auto: first.auto }), ...(first.undo && { undo: first.undo }), ...extras(first) });
            onProgress({ steps: steps.slice(), message, running: null });
            if (first.waiting) return { reply: { answer: first.waiting }, steps, message, stopped: false };
            continue;
          }
          text = first.approval || undefined;
          if (first.limit) {
            // Auto's limit: the rest of this step that Auto would have run goes on this one card, with the count and
            // a few names. AI Agent checks each first, so a risky call never rides along; it keeps its own card.
            const rest: { call: AgentToolCall; text: string }[] = [];
            for (const later of fitting.slice(index + 1)) {
              const laterTool = tools.find((item) => item.name === later.name);
              if (tool.pageAction) {
                // Fills and ticks that follow at once share the card; a click (save or not), a show or anything
                // else ends the group, so a card never covers a save.
                if (!laterTool?.pageAction) break;
                const seen = await run(later, false, at, true);
                if (!seen.item) break;
                rest.push({ call: later, text: seen.item });
                continue;
              }
              if (!laterTool?.siteChecks || laterTool.off) continue;
              const seen = await run(later, false, at, true);
              if (seen.limit) rest.push({ call: later, text: seen.approval ?? "" });
            }
            if (rest.length) {
              group = rest.map((item) => item.call);
              text =
                tool.pageAction && first.groupText
                  ? first.groupText([first.item ?? text ?? "", ...rest.map((item) => item.text)])
                  : limitText(first.limit, [text ?? approvalText(tool, call), ...rest.map((item) => item.text)]);
            }
          }
        }
        if (!approved) {
          onProgress({ steps: steps.slice(), message, running: null });
          approved = await approve(call, tool, text);
        }
        if (!approved) {
          steps.push({ ...call, result: null, declined: true });
          // Declining the card declines the calls it named.
          group.forEach((later) => groupDeclined.add(callKey(later)));
          continue;
        }
        group.forEach((later) => groupApproved.add(callKey(later)));
        if (tool.pageAction) {
          // Never remembered: each page action is approved on its own card.
        } else if (tool.destructive) approvedCalls.add(callKey(call));
        else approvedTools.add(tool.name);
      }
      onProgress({ steps: steps.slice(), message, running: call });
      const outcome = await run(call, approved, at);
      steps.push({ ...call, result: outcome.result ?? null, ...(outcome.error && { error: outcome.error }), ...(outcome.undo && { undo: outcome.undo }), ...(tool.pageAction && outcome.auto && { auto: outcome.auto }), ...extras(outcome) });
      onProgress({ steps: steps.slice(), message, running: null });
      // A held call (unsaved edits in the editor) ends the turn with the hub's own answer: no second round (run 3, 64).
      if (outcome.waiting) return { reply: { answer: outcome.waiting }, steps, message, stopped: false };
    }
    if (pick) {
      // The picked app's tools from now on; an unknown app leaves only the tools already used, so the model answers.
      const app = isObject(pick.input) ? pick.input.app : undefined;
      sent = pickedTools(tools, app, steps, question) ?? tools.filter((tool) => steps.some((step) => step.name === tool.name));
    }
  }
}
