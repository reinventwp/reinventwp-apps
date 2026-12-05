import { describe, expect, it, vi } from "vitest";
import strings from "../strings";
import type { PageContext, PageControl } from "./pageContext";
import {
  cardText,
  checkField,
  clickClass,
  fillField,
  finishedLine,
  liveTarget,
  needsCard,
  openCheck,
  pageDiff,
  PAGE_ACTION_TOOLS,
  PAGE_QUESTION_MAX,
  PENDING_KEY,
  putBack,
  rememberReading,
  runPageAction,
  takePending,
  type ClickClass,
  type PageEnv,
  type PageRunDeps,
  type Target,
} from "./pageActions";
import type { AgentMode } from "./useAgentMode";
import { runAgentLoop, type RunAt } from "./agent";
import type { AgentTool, AgentToolCall } from "./types";

const HERE = new URL("http://site.test/wp-admin/options-general.php");
const AT = { turn: "t1", step: 0 };

interface Fake {
  tag: string;
  attrs?: Record<string, string>;
  classes?: string[];
  /** Classes of the elements around it (a row action's span). */
  around?: string[];
  value?: string;
  checked?: boolean;
  options?: Array<{ text: string; value: string }>;
  form?: boolean;
  label?: string;
}

/** A small stand-in for a DOM element: what the runner reads and does. */
function fake({ tag, attrs = {}, classes = [], around = [], value = "", checked = false, options, form = false, label = "" }: Fake) {
  const events: string[] = [];
  const element = {
    tagName: tag.toUpperCase(),
    isConnected: true,
    label,
    value,
    checked,
    disabled: false,
    events,
    clicks: 0,
    form: form ? {} : null,
    type: attrs.type ?? "",
    options: options?.map((option) => ({ ...option })),
    classList: { contains: (name: string) => classes.includes(name) },
    getAttribute: (name: string) => (name in attrs ? attrs[name] : name === "class" ? classes.join(" ") || null : null),
    closest: (selector: string) => (selector.split(",").some((part) => [...classes, ...around].includes(part.trim().replace(/^\./, ""))) ? element : null),
    dispatchEvent: (event: Event) => (events.push(event.type), true),
    click() {
      element.clicks += 1;
      if (element.type === "checkbox") element.checked = !element.checked;
      if (element.type === "radio") element.checked = true;
    },
  };
  return element;
}
type FakeElement = ReturnType<typeof fake>;
const asElement = (element: FakeElement) => element as unknown as Element;

const env: PageEnv = {
  labelOf: (element) => (element as unknown as FakeElement).label,
  visible: () => true,
  here: HERE,
  pageName: () => "Settings › General",
};

/** Remembers a reading with these controls, ids c1, c2… */
function read(...items: Array<[PageControl["kind"], FakeElement, string?]>): { context: PageContext; targets: Target[] } {
  const controls: PageControl[] = items.map(([kind, element, type], index) => ({ id: `c${index + 1}`, kind, label: element.label, ...(type && { type, value: kind === "field" ? element.value : undefined }) }));
  const context: PageContext = { url: HERE.href, screen: "options-general", title: "General Settings", text: "", controls };
  rememberReading(context, new Map(items.map(([, element], index) => [`c${index + 1}`, asElement(element)])));
  return { context, targets: items.map(([, element], index) => ({ element: asElement(element), control: controls[index] })) };
}

describe("the control behind an id", () => {
  it("names the element of the reading that was sent, and refuses anything that changed", () => {
    const tagline = fake({ tag: "input", attrs: { type: "text", name: "blogdescription" }, label: "Tagline" });
    read(["field", tagline, "text"]);
    expect(liveTarget("c1", env)).toMatchObject({ element: tagline });
    expect(liveTarget("c2", env)).toEqual({ error: strings.page_changed });
    expect(liveTarget("#blogdescription", env)).toEqual({ error: strings.page_bad_id });
    tagline.label = "Site Title";
    expect(liveTarget("c1", env)).toEqual({ error: strings.page_changed });
    tagline.label = "Tagline";
    expect(liveTarget("c1", { ...env, visible: () => false })).toEqual({ error: strings.page_changed });
    tagline.disabled = true;
    expect(liveTarget("c1", env)).toEqual({ error: strings.page_not_enabled });
    tagline.disabled = false;
    tagline.isConnected = false;
    expect(liveTarget("c1", env)).toEqual({ error: strings.page_changed });
  });

  it("never a secret, file, hidden field or the assistant's own control", () => {
    const key = fake({ tag: "input", attrs: { type: "text", name: "openai_api_key" }, label: "OpenAI" });
    const file = fake({ tag: "input", attrs: { type: "file" }, label: "Upload" });
    const own = fake({ tag: "button", label: "Send" });
    read(["field", key, "text"], ["field", file, "file"], ["button", own]);
    expect(liveTarget("c1", env)).toEqual({ error: strings.page_refused });
    expect(liveTarget("c2", env)).toEqual({ error: strings.page_refused });
    expect(liveTarget("c3", { ...env, skip: { contains: (element: unknown) => element === own } as unknown as Element })).toEqual({ error: strings.page_refused });
  });
});

describe("fill and check", () => {
  it("fill sets the value and fires input and change; clear; long text is cut", () => {
    const tagline = fake({ tag: "input", attrs: { type: "text" }, value: "Old", label: "Tagline" });
    const { targets } = read(["field", tagline, "text"]);
    expect(fillField(targets[0], "Fresh bread")).toEqual({ before: "Old", after: "Fresh bread" });
    expect(tagline.value).toBe("Fresh bread");
    expect(tagline.events).toEqual(["input", "change"]);
    expect(fillField(targets[0], "")).toEqual({ before: "Fresh bread", after: "" });
    expect((fillField(targets[0], "x".repeat(3000)) as { after: string }).after).toHaveLength(2000);
    const area = fake({ tag: "textarea", label: "Excerpt" });
    expect((fillField({ ...targets[0], element: asElement(area) }, "y".repeat(12000)) as { after: string }).after).toHaveLength(10000);
  });

  it("a select takes an option's text or value, else names its choices", () => {
    const week = fake({ tag: "select", label: "Week Starts On", value: "0", options: [{ text: "Sunday", value: "0" }, { text: "Monday", value: "1" }] });
    const { targets } = read(["field", week, "select"]);
    expect(fillField(targets[0], "monday")).toEqual({ before: "0", after: "Monday" });
    expect(week.value).toBe("1");
    expect(fillField(targets[0], "0")).toMatchObject({ after: "Sunday" });
    expect(fillField(targets[0], "Friday")).toEqual({ error: strings.page_fill_no_option.replace("%1", '"Sunday", "Monday"') });
  });

  it("a checkbox is ticked with check, not filled; a radio can only be picked", () => {
    const register = fake({ tag: "input", attrs: { type: "checkbox" }, label: "Anyone can register" });
    const radio = fake({ tag: "input", attrs: { type: "radio" }, label: "Your latest posts" });
    const { targets } = read(["field", register, "checkbox"], ["field", radio, "radio"]);
    expect(fillField(targets[0], "yes")).toEqual({ error: strings.page_fill_use_check });
    expect(checkField(targets[0], true)).toEqual({ before: false, after: true });
    expect(checkField(targets[0], true)).toEqual({ before: true, after: true });
    expect(register.clicks).toBe(1);
    expect(checkField(targets[0], false)).toEqual({ before: true, after: false });
    expect(checkField(targets[1], true)).toEqual({ before: false, after: true });
    expect(checkField(targets[1], false)).toEqual({ error: strings.page_check_radio });
    expect(checkField(targets[0], "yes")).toEqual({ error: strings.page_check_bad });
  });
});

describe("what a click means (from the element, never the label making it safer)", () => {
  const cls = (element: FakeElement) => clickClass(asElement(element), element.label, HERE);

  it("opens something here: tabs, disclosures, meta box toggles, Screen Options, #-links", () => {
    expect(cls(fake({ tag: "button", attrs: { role: "tab", type: "button" }, label: "Text" }))).toBe("here");
    expect(cls(fake({ tag: "button", attrs: { "aria-expanded": "false", type: "button" }, label: "Excerpt" }))).toBe("here");
    expect(cls(fake({ tag: "button", classes: ["handlediv"], label: "Toggle panel" }))).toBe("here");
    expect(cls(fake({ tag: "button", attrs: { id: "show-settings-link" }, label: "Screen Options" }))).toBe("here");
    expect(cls(fake({ tag: "a", attrs: { href: "#tab-2" }, label: "Advanced" }))).toBe("here");
  });

  it("leaves the page: a plain wp-admin link; a link with a nonce or an action acts", () => {
    expect(cls(fake({ tag: "a", attrs: { href: "options-reading.php" }, label: "Reading" }))).toBe("leave");
    expect(cls(fake({ tag: "a", attrs: { href: "post.php?post=1&action=edit" }, label: "Edit" }))).toBe("leave");
    expect(cls(fake({ tag: "a", attrs: { href: "plugins.php?action=activate&plugin=x&_wpnonce=abc" }, label: "Activate" }))).toBe("save");
    expect(cls(fake({ tag: "a", attrs: { href: "post.php?post=1&action=trash&_wpnonce=abc" }, around: ["trash"], label: "Trash" }))).toBe("final");
    expect(cls(fake({ tag: "a", attrs: { href: "https://wordpress.org/support/" }, label: "Support" }))).toBe("save");
    expect(cls(fake({ tag: "a", attrs: { href: "javascript:void(0)" }, label: "Quick Edit" }))).toBe("save");
  });

  it("saves or acts: submits, the form attribute, editor buttons, anything unknown; a submit labelled 'Show' stays", () => {
    expect(cls(fake({ tag: "input", attrs: { type: "submit", name: "submit" }, label: "Save Changes" }))).toBe("save");
    expect(cls(fake({ tag: "button", form: true, label: "Show details" }))).toBe("save");
    expect(cls(fake({ tag: "button", attrs: { form: "posts-filter" }, label: "Filter" }))).toBe("save");
    expect(cls(fake({ tag: "button", attrs: { type: "button" }, classes: ["editor-post-publish-button"], label: "Publish" }))).toBe("save");
    expect(cls(fake({ tag: "button", attrs: { type: "button" }, label: "Something" }))).toBe("save");
  });

  it("can't be undone: delete words, row action classes, attributes", () => {
    expect(cls(fake({ tag: "button", attrs: { type: "button" }, label: "Delete Permanently" }))).toBe("final");
    expect(cls(fake({ tag: "a", attrs: { href: "#" }, classes: ["submitdelete"], label: "Move to Trash" }))).toBe("final");
    expect(cls(fake({ tag: "input", attrs: { type: "submit", name: "delete_all" }, label: "Kosongkan Tempat Sampah" }))).toBe("final");
    expect(cls(fake({ tag: "button", attrs: { type: "button", "aria-expanded": "false" }, label: "Remove block" }))).toBe("final");
    expect(cls(fake({ tag: "button", form: true, label: "Hapus" }))).toBe("save");
  });
});

describe("page/open: the parsed URL, this site's wp-admin only", () => {
  const ok = (raw: string) => "url" in openCheck(raw, HERE);
  const error = (raw: unknown) => (openCheck(raw, HERE) as { error?: string }).error;

  it("opens wp-admin pages, relative or absolute, edit included", () => {
    expect(ok("/wp-admin/options-reading.php")).toBe(true);
    expect(ok("options-reading.php")).toBe(true);
    expect(ok("http://site.test/wp-admin/edit.php?post_type=page&post_status=draft")).toBe(true);
    expect(ok("post.php?post=12&action=edit")).toBe(true);
  });

  it("refuses other sites, outside wp-admin, admin-post/ajax, nonces, actions, fragments, unclean queries", () => {
    expect(error("https://example.com/wp-admin/")).toBe(strings.page_open_outside);
    expect(error("//example.com/wp-admin/")).toBe(strings.page_open_outside);
    expect(error("http://site.test/wp-login.php?action=logout")).toBe(strings.page_open_outside);
    expect(error("/wp-admin/../wp-login.php")).toBe(strings.page_open_outside);
    expect(error("http://user:pass@site.test/wp-admin/")).toBe(strings.page_open_outside);
    expect(error("/wp-admin/admin-post.php?action=x")).toBe(strings.page_open_action);
    expect(error("/wp-admin/admin-ajax.php")).toBe(strings.page_open_action);
    expect(error("/wp-admin/post.php?post=1&action=trash&_wpnonce=abc")).toBe(strings.page_open_action);
    expect(error("/wp-admin/plugins.php?action=deactivate&plugin=x")).toBe(strings.page_open_action);
    expect(error("/wp-admin/edit.php?action2=delete")).toBe(strings.page_open_action);
    expect(error("/wp-admin/update.php?_ajax_nonce=1")).toBe(strings.page_open_action);
    expect(error("/wp-admin/options-reading.php#x")).toBe(strings.page_open_bad);
    expect(error("/wp-admin/edit.php?post_type=a&post_type=b")).toBe(strings.page_open_bad);
    expect(error("/wp-admin/edit.php?s=%E0%A4%A")).toBe(strings.page_open_bad);
    expect(error("/wp-admin/edit.php?s=%0Ax")).toBe(strings.page_open_bad);
    expect(error("/wp-admin/%2e%2e/wp-login.php")).toBe(strings.page_open_outside);
    expect(error("/wp-admin/a%2fb.php")).toBe(strings.page_open_bad);
    expect(error("javascript:alert(1)")).toBe(strings.page_open_outside);
    expect(error("/wp-admin\\..\\x")).toBe(strings.page_open_bad);
    expect(error(42)).toBe(strings.page_open_bad);
  });
});

describe("when it asks (spec table)", () => {
  const rows: Array<[Parameters<typeof needsCard>[0], ClickClass | null, Record<AgentMode, boolean>]> = [
    ["page/show", null, { manual: false, auto: false, bypass: false }],
    ["page/fill", null, { manual: true, auto: false, bypass: false }],
    ["page/check", null, { manual: true, auto: false, bypass: false }],
    ["page/click", "here", { manual: true, auto: false, bypass: false }],
    ["page/click", "leave", { manual: true, auto: true, bypass: false }],
    ["page/open", null, { manual: true, auto: true, bypass: false }],
    ["page/click", "save", { manual: true, auto: true, bypass: true }],
    ["page/click", "final", { manual: true, auto: true, bypass: true }],
  ];

  it.each(rows)("%s %s", (name, kind, modes) => {
    for (const mode of ["manual", "auto", "bypass"] as AgentMode[]) expect(needsCard(name, kind, mode, false)).toBe(modes[mode]);
  });

  it("leaving with unsaved changes asks in every mode", () => {
    expect(needsCard("page/open", null, "bypass", true)).toBe(true);
    expect(needsCard("page/click", "leave", "bypass", true)).toBe(true);
    expect(needsCard("page/fill", null, "bypass", true)).toBe(false);
  });
});

describe("the card's words", () => {
  it("names the control, the page and what can't be undone", () => {
    const save = { element: asElement(fake({ tag: "input", attrs: { type: "submit" } })), control: { kind: "button" as const, label: "Save Changes" } };
    const tagline = { element: asElement(fake({ tag: "input", attrs: { type: "text" } })), control: { kind: "field" as const, label: "Tagline" } };
    const week = { element: asElement(fake({ tag: "select" })), control: { kind: "field" as const, label: "Week Starts On" } };
    const register = { element: asElement(fake({ tag: "input", attrs: { type: "checkbox" } })), control: { kind: "field" as const, label: "Anyone can register" } };
    const page = "Settings › General";
    expect(cardText("page/click", {}, save, "save", page)).toBe(`Click "Save Changes" on Settings › General? ${strings.page_card_save}`);
    expect(cardText("page/click", {}, save, "final", page)).toContain(strings.page_card_final);
    expect(cardText("page/fill", { value: "Fresh bread every morning" }, tagline, null, page)).toBe('Set "Tagline" to "Fresh bread every morning" on Settings › General?');
    expect(cardText("page/fill", { value: "" }, tagline, null, page)).toBe('Clear "Tagline" on Settings › General?');
    expect(cardText("page/fill", { value: "Monday" }, week, null, page)).toBe('Choose "Monday" for "Week Starts On" on Settings › General?');
    expect(cardText("page/check", { checked: true }, register, null, page)).toBe('Tick "Anyone can register" on Settings › General?');
    expect(cardText("page/check", { checked: false }, register, null, page)).toBe('Untick "Anyone can register" on Settings › General?');
    expect(cardText("page/open", { url: "x" }, null, null, page, { openName: "Settings › Reading", unsaved: true, first: true })).toBe(`Open Settings › Reading? ${strings.page_card_unsaved} ${strings.page_card_first}`);
    expect(cardText("page/fill", { value: "x".repeat(100) }, tagline, null, page)).toContain(`${"x".repeat(79)}…`);
  });
});

describe("after an action", () => {
  it("tells what changed: values, controls that came or went, new notices, where the page is", () => {
    const before: PageContext = { url: "u1", screen: "", title: "General Settings", text: "", controls: [{ kind: "field", label: "Tagline", value: "Old" }, { kind: "button", label: "Save Changes" }] };
    const after: PageContext = { url: "u2", screen: "", title: "General Settings", text: "", controls: [{ kind: "field", label: "Tagline", value: "New" }, { kind: "button", label: "Undo" }] };
    expect(pageDiff(before, after, ["Old notice"], ["Old notice", "Settings saved."])).toEqual({
      changed: [{ label: "Tagline", from: "Old", to: "New" }],
      controls_added: 1,
      controls_gone: 1,
      notices: ["Settings saved."],
      page: { url: "u2", title: "General Settings" },
    });
  });

  it("the pending note: read once, too old or unreadable ignored; the finished line", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) } as unknown as Storage;
    const pending = { stepId: "call_1", kind: "click" as const, label: "Save Changes", save: true, at: 1_000 };
    store.set(PENDING_KEY, JSON.stringify(pending));
    expect(takePending(storage, 5_000)).toEqual(pending);
    expect(takePending(storage, 5_000)).toBeNull();
    store.set(PENDING_KEY, JSON.stringify(pending));
    expect(takePending(storage, 70_000)).toBeNull();
    store.set(PENDING_KEY, "{oops");
    expect(takePending(storage, 2_000)).toBeNull();
    expect(finishedLine(pending, "Settings › General", ["Settings saved."])).toBe(`Clicked "Save Changes". The page says: "Settings saved." ${strings.page_no_undo}`);
    expect(finishedLine({ ...pending, kind: "open", save: false }, "Settings › Reading", [])).toBe("Opened Settings › Reading");
  });
});

describe("runPageAction", () => {
  function deps(mode: AgentMode, over: Partial<PageRunDeps> = {}): PageRunDeps & { log: string[] } {
    const log: string[] = [];
    return {
      log,
      env,
      mode: async () => mode,
      unsaved: () => false,
      counts: { question: 0, steps: new Map() },
      firstCard: () => false,
      reread: () => (log.push("reread"), null),
      latest: () => null,
      notices: () => [],
      leaving: (line) => void log.push(`leaving: ${line}`),
      stayed: () => void log.push("stayed"),
      waitStay: async () => "stayed",
      settle: async () => undefined,
      navigate: (url) => void log.push(`navigate: ${url.pathname}`),
      menuName: () => "Settings › Reading",
      ...over,
    };
  }
  const call = (name: string, input: Record<string, unknown>) => ({ id: `call_${name}`, name, input });

  it("show never asks, even in Manual", async () => {
    const tagline = fake({ tag: "input", attrs: { type: "text" }, label: "Tagline" });
    read(["field", tagline, "text"]);
    const outcome = await runPageAction(call("page/show", { id: "c1" }), false, AT, false, deps("manual"));
    expect(outcome.approval).toBeUndefined();
    expect(outcome.auto?.text).toBe('Showed "Tagline" on the page');
  });

  it("Manual: fill asks with its card; approved, it fills, reads the page again and offers Put back", async () => {
    const tagline = fake({ tag: "input", attrs: { type: "text" }, value: "Old", label: "Tagline" });
    read(["field", tagline, "text"]);
    const run = deps("manual", { firstCard: () => true });
    const first = await runPageAction(call("page/fill", { id: "c1", value: "QA tagline" }), false, AT, false, run);
    expect(first.approval).toBe(`Set "Tagline" to "QA tagline" on Settings › General? ${strings.page_card_first}`);
    expect(tagline.value).toBe("Old");
    const done = await runPageAction(call("page/fill", { id: "c1", value: "QA tagline" }), true, AT, false, run);
    expect(tagline.value).toBe("QA tagline");
    expect(done.auto?.text).toBe(`Set "Tagline" to "QA tagline" ${strings.page_not_saved}`);
    expect(done.result).toMatchObject({ done: true, field: "Tagline", from: "Old", to: "QA tagline", note: strings.page_fresh_ids });
    expect(run.log).toEqual(["reread"]);
    expect(putBack(done.auto?.url ?? "")).toEqual(["call_page/fill"]);
    expect(tagline.value).toBe("Old");
    expect(putBack(done.auto?.url ?? "")).toEqual([]);
  });

  it("Auto: a fill runs at once; a save click asks; Bypass asks for the save too", async () => {
    const tagline = fake({ tag: "input", attrs: { type: "text" }, label: "Tagline" });
    const save = fake({ tag: "input", attrs: { type: "submit" }, label: "Save Changes" });
    read(["field", tagline, "text"], ["button", save]);
    expect((await runPageAction(call("page/fill", { id: "c1", value: "x" }), false, AT, false, deps("auto"))).approval).toBeUndefined();
    expect((await runPageAction(call("page/click", { id: "c2" }), false, AT, false, deps("auto"))).approval).toContain('Click "Save Changes"');
    expect((await runPageAction(call("page/click", { id: "c2" }), false, AT, false, deps("bypass"))).approval).toContain(strings.page_card_save);
    expect(save.clicks).toBe(0);
  });

  it("an approved save click: the chat is saved with the loading line first, then the page stayed", async () => {
    const save = fake({ tag: "input", attrs: { type: "submit" }, label: "Save Changes" });
    read(["button", save]);
    const run = deps("manual");
    const done = await runPageAction(call("page/click", { id: "c1" }), true, AT, false, run);
    expect(save.clicks).toBe(1);
    expect(run.log).toEqual([`leaving: ${strings.page_clicking.replace("%1", "Save Changes")}`, "stayed", "reread"]);
    expect(done.auto?.text).toBe(`Clicked "Save Changes". ${strings.page_no_undo}`);
  });

  it("open: Bypass runs it; unsaved changes make it ask in Bypass; a refused URL never asks", async () => {
    const run = deps("bypass");
    await runPageAction(call("page/open", { url: "/wp-admin/options-reading.php" }), false, AT, false, run);
    expect(run.log).toEqual([`leaving: ${strings.page_opening.replace("%1", "Settings › Reading")}`, "navigate: /wp-admin/options-reading.php", "stayed"]);
    const dirty = await runPageAction(call("page/open", { url: "/wp-admin/options-reading.php" }), false, AT, false, deps("bypass", { unsaved: () => true }));
    expect(dirty.approval).toBe(`Open Settings › Reading? ${strings.page_card_unsaved}`);
    const refused = await runPageAction(call("page/open", { url: "/wp-admin/post.php?post=1&action=trash&_wpnonce=abc" }), false, AT, false, deps("bypass"));
    expect(refused).toEqual({ result: null, error: strings.page_open_action });
  });

  it("a changed page: nothing is clicked, the page is read again, and the call isn't retried", async () => {
    const save = fake({ tag: "input", attrs: { type: "submit" }, label: "Save Changes" });
    read(["button", save]);
    save.label = "Delete";
    const run = deps("bypass");
    const outcome = await runPageAction(call("page/click", { id: "c1" }), true, AT, false, run);
    expect(outcome).toEqual({ result: null, error: strings.page_changed });
    expect(save.clicks).toBe(0);
    expect(run.log).toEqual(["reread"]);
  });

  it("past the question's cap even a fill asks; check calls change nothing", async () => {
    const tagline = fake({ tag: "input", attrs: { type: "text" }, label: "Tagline" });
    read(["field", tagline, "text"]);
    const run = deps("auto");
    run.counts.question = PAGE_QUESTION_MAX;
    expect((await runPageAction(call("page/fill", { id: "c1", value: "x" }), false, AT, false, run)).approval).toContain(strings.page_card_over);
    const mode = vi.fn(async () => "bypass" as AgentMode);
    expect(await runPageAction(call("page/click", { id: "c1" }), false, AT, true, deps("bypass", { mode }))).toEqual({ result: null });
    expect(mode).not.toHaveBeenCalled();
  });
});

describe("several fills on one card (agent.ts loop + runPageAction)", () => {
  const tools = PAGE_ACTION_TOOLS;
  function setup(mode: AgentMode) {
    const title = fake({ tag: "input", attrs: { type: "text" }, value: "Demo", label: "Site Title" });
    const tagline = fake({ tag: "input", attrs: { type: "text" }, value: "Old", label: "Tagline" });
    const register = fake({ tag: "input", attrs: { type: "checkbox" }, label: "Anyone can register" });
    const save = fake({ tag: "input", attrs: { type: "submit" }, label: "Save Changes" });
    read(["field", title, "text"], ["field", tagline, "text"], ["field", register, "checkbox"], ["button", save]);
    const deps: PageRunDeps = {
      env,
      mode: async () => mode,
      unsaved: () => false,
      counts: { question: 0, steps: new Map() },
      firstCard: () => false,
      reread: () => null,
      latest: () => null,
      notices: () => [],
      leaving: () => undefined,
      stayed: () => undefined,
      waitStay: async () => "stayed",
      settle: async () => undefined,
      navigate: () => undefined,
      menuName: () => "",
    };
    const run = (call: AgentToolCall, approved: boolean, at?: RunAt, check?: boolean) => runPageAction(call, approved, at, Boolean(check), deps);
    return { title, tagline, register, save, run };
  }
  const step = (calls: AgentToolCall[]) => {
    let n = 0;
    return async () => (n++ === 0 ? { tool_calls: calls } : { answer: "Done." });
  };
  const fillCall = (id: string, value: string) => ({ id: `f-${id}`, name: "page/fill", input: { id, value } });
  const cards = (approve: ReturnType<typeof vi.fn>) => approve.mock.calls.map((args) => (args as unknown as [AgentToolCall, AgentTool, string])[2]);

  it("Manual: the fills and ticks in a row share one card; the save after them keeps its own", async () => {
    const { title, tagline, register, save, run } = setup("manual");
    const approve = vi.fn(async () => true);
    await runAgentLoop({ tools, ask: step([fillCall("c1", "Bakery"), fillCall("c2", ""), { id: "k3", name: "page/check", input: { id: "c3", checked: true } }, { id: "s4", name: "page/click", input: { id: "c4" } }]), run, approve, onProgress: () => undefined });
    expect(cards(approve)).toEqual([
      'Set 3 fields on Settings › General?\n• "Site Title" → "Bakery"\n• "Tagline" → empty\n• "Anyone can register" → ticked',
      `Click "Save Changes" on Settings › General? ${strings.page_card_save}`,
    ]);
    expect([title.value, tagline.value, register.checked, save.clicks]).toEqual(["Bakery", "", true, 1]);
  });

  it("declining the group card declines every field on it", async () => {
    const { title, tagline, run } = setup("manual");
    const approve = vi.fn(async () => false);
    const outcome = await runAgentLoop({ tools, ask: step([fillCall("c1", "Bakery"), fillCall("c2", "Fresh")]), run, approve, onProgress: () => undefined });
    expect(approve).toHaveBeenCalledOnce();
    expect(outcome.steps.map((item) => item.declined)).toEqual([true, true]);
    expect([title.value, tagline.value]).toEqual(["Demo", "Old"]);
  });

  it("a click between fills ends the group; Auto asks for none of the fills", async () => {
    const manual = setup("manual");
    const approve = vi.fn(async () => true);
    await runAgentLoop({ tools, ask: step([fillCall("c1", "A"), { id: "s4", name: "page/click", input: { id: "c4" } }, fillCall("c2", "B")]), run: manual.run, approve, onProgress: () => undefined });
    expect(cards(approve)).toEqual([`Set "Site Title" to "A" on Settings › General?`, expect.stringContaining('Click "Save Changes"'), `Set "Tagline" to "B" on Settings › General?`]);
    const auto = setup("auto");
    const none = vi.fn(async () => true);
    await runAgentLoop({ tools, ask: step([fillCall("c1", "A"), fillCall("c2", "B")]), run: auto.run, approve: none, onProgress: () => undefined });
    expect(none).not.toHaveBeenCalled();
    expect([auto.title.value, auto.tagline.value]).toEqual(["A", "B"]);
  });

  it("Put back restores the whole group, newest first, and all its links go", async () => {
    const { title, tagline, register, run } = setup("manual");
    const outcome = await runAgentLoop({ tools, ask: step([fillCall("c1", "Bakery"), fillCall("c2", "Fresh"), { id: "k3", name: "page/check", input: { id: "c3", checked: true } }]), run, approve: async () => true, onProgress: () => undefined });
    const links = outcome.steps.map((item) => item.auto?.url ?? "");
    expect(links.every(Boolean)).toBe(true);
    expect(putBack(links[1]).sort()).toEqual(["f-c1", "f-c2", "k3"]);
    expect([title.value, tagline.value, register.checked]).toEqual(["Demo", "Old", false]);
    expect(putBack(links[0])).toEqual([]);
  });

  it("an id names the control of the reading the model was sent, even after a fill read the page again", async () => {
    const { title, tagline, run } = setup("auto");
    const email = fake({ tag: "input", attrs: { type: "text" }, value: "", label: "Admin Email" });
    // useAssistant's reread: the page read again has other controls (c2 is now Admin Email), kept for the next request.
    const next: { context: PageContext | null; elements: Map<string, Element> } = { context: null, elements: new Map() };
    const rereadRun = (call: AgentToolCall, approved: boolean, at?: RunAt, check?: boolean) =>
      runPageAction(call, approved, at, Boolean(check), {
        env,
        mode: async () => "auto",
        unsaved: () => false,
        counts: { question: 0, steps: new Map() },
        firstCard: () => false,
        reread: () => {
          next.context = { url: HERE.href, screen: "", title: "", text: "", controls: [{ id: "c1", kind: "field", label: "Site Title" }, { id: "c2", kind: "field", label: "Admin Email" }] };
          next.elements = new Map([["c1", asElement(title)], ["c2", asElement(email)]]);
          return next.context;
        },
        latest: () => next.context,
        notices: () => [],
        leaving: () => undefined,
        stayed: () => undefined,
        waitStay: async () => "stayed",
        settle: async () => undefined,
        navigate: () => undefined,
        menuName: () => "",
      });
    void run;
    await runAgentLoop({ tools, ask: step([fillCall("c1", "A"), fillCall("c2", "B")]), run: rereadRun, approve: async () => true, onProgress: () => undefined });
    expect([title.value, tagline.value, email.value]).toEqual(["A", "B", ""]);
    // The next request sends the new reading: from then on c2 is Admin Email.
    rememberReading(next.context, next.elements);
    expect(liveTarget("c2", env)).toMatchObject({ element: email });
  });
});
