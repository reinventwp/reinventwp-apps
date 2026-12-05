import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import strings from "../strings";
import { StepLines } from "./AgentSteps";
import { runAgentLoop, stepLine } from "./agent";
import { guardOpenPost, withNote, type OpenPostWin } from "./openPost";
import { namedControl } from "./pageActions";
import type { PageControl } from "./pageContext";
import { fieldValue, holdStaleSave, savedSettings, staleFields, staleSaveStore } from "./staleFields";
import type { AgentTool } from "./types";
import { failedContent } from "./useAssistant";
import { quietTransition, quietViewTransitions, SKIP_KEY, skipNextViewTransition } from "./viewTransitions";

afterEach(() => vi.unstubAllGlobals());

/** A form field as staleFields reads it, in a fake form that records its submit listeners and resubmits. */
function fakeForm() {
  const listeners: Array<(event: unknown) => void> = [];
  const form = {
    submitted: [] as unknown[],
    addEventListener: (_type: string, listener: (event: unknown) => void) => void listeners.push(listener),
    removeEventListener: (_type: string, listener: (event: unknown) => void) => void listeners.splice(listeners.indexOf(listener), 1),
    requestSubmit: (submitter?: unknown) => void form.submitted.push(submitter ?? null),
    querySelectorAll: () => [],
    /** The admin presses Save: true when the browser would submit (no listener held it). */
    submit(submitter: unknown = { name: "submit" }) {
      let held = false;
      const event = { currentTarget: form, submitter, preventDefault: () => void (held = true), stopPropagation: () => undefined };
      [...listeners].forEach((listener) => listener(event));
      return !held;
    },
    listeners,
  };
  return form;
}
function field(name: string, value: string, form: ReturnType<typeof fakeForm>, type = "text") {
  return { tagName: "INPUT", type, name, value, checked: value === "1", form, isConnected: true };
}
const docWith = (fields: Array<ReturnType<typeof field>>) =>
  ({ querySelectorAll: (selector: string) => fields.filter((item) => selector === `form [name="${item.name}"]`) }) as unknown as Document;

describe("item 1: a saved setting the open page shows as a field (cases 68, 69)", () => {
  const tagline = { name: "wordpress/run-api-function", input: { route: "/wp/v2/settings", method: "POST", data: { description: "QA tagline", users_can_register: true } } };

  it("reads what a settings call saves, by the field names of the Settings screens; nothing for reads or other routes", () => {
    expect(savedSettings(tagline)).toEqual([
      { name: "blogdescription", value: "QA tagline" },
      { name: "users_can_register", value: true },
    ]);
    expect(savedSettings({ ...tagline, input: { ...tagline.input, method: "GET" } })).toEqual([]);
    expect(savedSettings({ ...tagline, input: { ...tagline.input, route: "/wp/v2/posts/5" } })).toEqual([]);
    expect(savedSettings({ name: "wordpress/wp-update-post", input: { id: 5 } })).toEqual([]);
  });

  it("finds the fields that still show the old value, with their labels", () => {
    const form = fakeForm();
    const doc = docWith([field("blogdescription", "", form), field("users_can_register", "", form, "checkbox"), field("blogname", "Demo", form)]);
    const stale = staleFields(doc, savedSettings(tagline), (element) => ((element as unknown as { name: string }).name === "blogdescription" ? "Tagline" : "Membership"));
    expect(stale.map((item) => [item.label, item.shown, item.saved])).toEqual([
      ["Tagline", "", "QA tagline"],
      ["Membership", "", "1"],
    ]);
    // Already showing the saved value: nothing stale.
    expect(staleFields(docWith([field("blogdescription", "QA tagline", form)]), [{ name: "blogdescription", value: "QA tagline" }], () => "Tagline")).toEqual([]);
    // A name that isn't a plain word never goes into a selector.
    expect(staleFields(doc, [{ name: 'x"],script', value: 1 }], () => "")).toEqual([]);
  });

  it("holds the page's Save while a field shows the old value: reload or save anyway; a field typed into since isn't held", () => {
    const form = fakeForm();
    const input = field("blogdescription", "", form);
    const stale = staleFields(docWith([input]), [{ name: "blogdescription", value: "QA tagline" }], () => "Tagline");
    holdStaleSave(stale);
    expect(form.submit()).toBe(false);
    const request = staleSaveStore.get();
    expect(request?.what).toBe('Tagline as "QA tagline"');
    request?.saveAnyway();
    expect(staleSaveStore.get()).toBeNull();
    expect(form.submitted).toEqual([{ name: "submit" }]);
    expect(form.listeners).toHaveLength(0);

    const typed = fakeForm();
    const other = field("blogdescription", "", typed);
    holdStaleSave(staleFields(docWith([other]), [{ name: "blogdescription", value: "QA tagline" }], () => "Tagline"));
    other.value = "My own tagline";
    expect(fieldValue(other as unknown as HTMLInputElement)).toBe("My own tagline");
    expect(typed.submit()).toBe(true);
  });

  it("the step says the page is stale; the dialog's text names the field and the value", () => {
    const view = stepLine({ id: "s", name: tagline.name, input: tagline.input, result: { change_id: 40 }, auto: { text: "Changed the site settings: Tagline", url: "/undo" }, stale: ["Tagline"] });
    expect(view.note).toBe(strings.ask_agent_page_stale.replace("%s", "Tagline"));
    expect(renderToStaticMarkup(<StepLines steps={[view]} />)).toContain("This page still shows the old Tagline. Reload it before you save here.");
    expect(withNote({ change_id: 40 }, "page", "x")).toEqual({ change_id: 40, page: "x" });
    expect(withNote(null, "page", "x")).toEqual({ result: null, page: "x" });
  });
});

describe("item 2: wp-admin's page transition after the hub's navigation (cases 72, 76)", () => {
  /** A transition whose promises reject the way Chrome's aborted one did. */
  const aborted = () => {
    const error = Object.assign(new Error("Transition was aborted because of invalid state. Page already revealed"), { name: "InvalidStateError" });
    return { ready: Promise.reject(error), finished: Promise.reject(error), updateCallbackDone: Promise.reject(error), skipTransition: vi.fn() };
  };

  it("an aborted transition's promises are handled (no unhandled rejection) and it is skipped when asked", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const transition = aborted();
    quietTransition(transition, true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(transition.skipTransition).toHaveBeenCalledOnce();
  });

  it("the hub's navigation skips the old page's transition, and the new page skips one it still gets", () => {
    const store = new Map<string, string>();
    const handlers = new Map<string, Array<(event: unknown) => void>>();
    const win = {
      sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
      addEventListener: (type: string, handler: (event: unknown) => void) => handlers.set(type, [...(handlers.get(type) ?? []), handler]),
    } as unknown as Window;
    skipNextViewTransition(win);
    expect(store.has(SKIP_KEY)).toBe(true);
    const outgoing = aborted();
    handlers.get("pageswap")?.forEach((handler) => handler({ viewTransition: outgoing }));
    expect(outgoing.skipTransition).toHaveBeenCalledOnce();

    quietViewTransitions(win);
    const incoming = aborted();
    handlers.get("pagereveal")?.forEach((handler) => handler({ viewTransition: incoming }));
    expect(incoming.skipTransition).toHaveBeenCalledOnce();
    expect(store.has(SKIP_KEY)).toBe(false);
    // A normal navigation (not the hub's) keeps wp-admin's transition.
    const normal = aborted();
    handlers.get("pagereveal")?.forEach((handler) => handler({ viewTransition: normal }));
    expect(normal.skipTransition).not.toHaveBeenCalled();
  });

  it("the page-open answer keeps its timing line (leaving() writes timings)", () => {
    const source = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(source).toMatch(/content: line, timings: timed\(\)/);
  });
});

/** A block editor with post 12 open and the reload's result chosen. */
function editor({ dirty = false, reloads = true } = {}): OpenPostWin {
  return {
    wp: {
      data: {
        select: (store) =>
          store === "core/editor"
            ? { getCurrentPostId: () => 12, getCurrentPostType: () => "post", isEditedPostDirty: () => dirty }
            : store === "core"
              ? { getEntityRecord: () => (reloads ? { content: { raw: "<p>x</p>" } } : null) }
              : undefined,
        dispatch: () => ({ invalidateResolution: () => undefined, resetEditorBlocks: () => undefined }),
        resolveSelect: () => ({ getEntityRecord: () => Promise.resolve({}) }),
      },
      blocks: { parse: () => [] },
    },
  };
}
const rename = { name: "wordpress/run-api-function", input: { route: "/wp/v2/posts/12", method: "POST", data: { title: "QA guard title" } } };

describe("item 3: the model is told whether the open editor shows the change (cases 63-65)", () => {
  it("updated live: the result says so; not updated: the result says to reload", async () => {
    const run = async () => ({ result: { id: 12, change_id: 30 } });
    expect((await guardOpenPost(editor(), rename, run, async () => null)).result).toEqual({ id: 12, change_id: 30, editor: strings.ask_open_post_editor_updated });
    expect((await guardOpenPost(editor({ reloads: false }), rename, run, async () => null)).result).toEqual({ id: 12, change_id: 30, editor: strings.ask_open_post_editor_stale });
  });
});

describe("item 4: unsaved edits in the editor are a wait, answered by the hub at once (case 64)", () => {
  const update: AgentTool = { name: "wordpress/run-api-function", label: "Run API Function", description: "", input_schema: null, readonly: false, destructive: false, siteChecks: true };

  it("one round only: the step waits (grey), and the hub's own answer ends the turn", async () => {
    const ask = vi.fn(async () => ({ tool_calls: [{ id: "c1", name: update.name, input: rename.input }] }));
    const win = editor({ dirty: true });
    const run = vi.fn(async () => ({ result: { change_id: 1 } }));
    const outcome = await runAgentLoop({
      tools: [update],
      ask,
      run: (call) => guardOpenPost(win, call, run, async () => null),
      approve: vi.fn(),
      onProgress: () => undefined,
    });
    expect(ask).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
    expect(outcome.reply?.answer).toBe(strings.ask_open_post_wait_answer);
    const view = stepLine(outcome.steps[0], update);
    expect(view).toMatchObject({ text: "Waiting: this post has unsaved changes", status: "waiting" });
    const markup = renderToStaticMarkup(<StepLines steps={[view]} />);
    expect(markup).toContain("HourglassEmptyRoundedIcon");
    expect(markup).not.toContain("failed");
  });
});

describe("item 5", () => {
  const control = (id: string, label: string, kind: PageControl["kind"] = "field"): PageControl => ({ id, label, kind, type: "text" });
  const controls = [control("c1", "Site Title"), control("c2", "Tagline"), control("c3", "Save Changes", "button"), control("c4", "Title")];

  it("66: a 'where' question outlines the field it names (longest label; never a button; never without 'where')", () => {
    expect(namedControl("where do I change the tagline?", controls)?.id).toBe("c2");
    expect(namedControl("Where is the site title field?", controls)?.id).toBe("c1");
    expect(namedControl("where do I save changes?", controls)).toBeNull();
    expect(namedControl("change the tagline", controls)).toBeNull();
    expect(namedControl("where is the taglines list?", controls)).toBeNull();
  });

  it("the mode menu's rows reach the menu's edges (a click on the left edge of Auto picks it)", () => {
    const source = readFileSync(new URL("./ModeControl.tsx", import.meta.url), "utf8");
    expect(source).toContain('sx={{ alignItems: "flex-start", gap: 1, py: 1, borderRadius: "10px", whiteSpace: "normal" }}');
    expect(source).toContain('sx: { py: 0.75, px: 0.75 }');
  });

  it("Put back and the in-chat Undo are real buttons", () => {
    const markup = renderToStaticMarkup(
      <StepLines
        steps={[
          { id: "p", name: "page/fill", text: 'Set "Tagline" (not saved yet)', status: "done", undoUrl: "#rwpbot-putback:p" },
          { id: "u", name: "wordpress/run-api-function", text: "Published: QA", status: "done", undoUrl: "/undo", changeId: 7 },
        ]}
        onUndo={async () => ""}
      />,
    );
    expect(markup).toMatch(/<button[^>]*type="button"[^>]*>Put back<\/button>/);
    expect(markup).toMatch(/<button[^>]*data-rwpbot-undo="7"[^>]*>Undo<\/button>/);
  });

  it("69: after tools that did something, a lost answer says the steps are done", () => {
    const working = { role: "assistant" as const, content: "", at: 1, working: true, steps: [{ id: "u", name: "wordpress/wp-undo-last", text: "Undid Change", status: "done" as const }] };
    expect(failedContent(working, strings.ask_error, strings.ask_error)).toBe(strings.ask_error_after_steps);
    expect(failedContent({ ...working, steps: [] }, strings.ask_error, strings.ask_error)).toBe(strings.ask_error);
    expect(failedContent(working, "You've used this hour's questions.", strings.ask_error)).toBe("You've used this hour's questions.");
  });
});
