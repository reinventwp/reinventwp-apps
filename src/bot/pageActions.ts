/**
 * Page actions (work/ai-agent-mcp/spec.md, "1.1.0: page actions", approved by the CEO 2026-12-05).
 *
 * Five fixed tools work on the open wp-admin page as the admin's own clicks would. The model never sends code,
 * selectors or paths: only the id of a control the hub listed in the page context (`c1`…`c60`), a value, or a
 * wp-admin URL. The hub, not the model, decides what a click means (`clickClass`) and whether it needs a card
 * (`needsCard`, with the mode read from AI Agent). Nothing here is journaled: WordPress saves, not AI Agent.
 */
import strings from "../strings";
import { isSecretField, type PageContext, type PageControl } from "./pageContext";
import type { AgentTool } from "./types";
import type { AgentMode } from "./useAgentMode";

export type PageActionName = "page/show" | "page/fill" | "page/check" | "page/click" | "page/open";
/** here: opens something on this page; leave: goes to another page; save: saves or acts; final: can't be undone. */
export type ClickClass = "here" | "leave" | "save" | "final";

export const PAGE_STEP_MAX = 10;
export const PAGE_QUESTION_MAX = 30;
export const FILL_MAX = 2000;
export const TEXTAREA_MAX = 10000;
const OUTLINE_MS = 4000;
const PUT_BACK = "#rwpbot-putback:";

const idInput = { id: { type: "string", description: "A control's id from the open page's controls (c1, c2…)." } };

/** The five tools, as page tools: AI Agent-style "the site decides" (siteChecks) and never remembered (pageAction). */
export const PAGE_ACTION_TOOLS: AgentTool[] = [
  {
    name: "page/show",
    label: "Show on the page",
    description: "Scroll a control of the open page into view and outline it, for 'where is…' questions. Only for the very thing asked about: when that is on another page (the site title is under Settings › General), never show a field here that only has a similar label; say where it is instead. Never asks.",
    input_schema: { type: "object", properties: idInput, required: ["id"] },
    readonly: true,
    destructive: false,
  },
  {
    name: "page/fill",
    label: "Fill a field",
    description: "Set a text field, textarea or select of the open page to a value (\"\" clears it). Nothing is saved until a save button is clicked.",
    input_schema: { type: "object", properties: { ...idInput, value: { type: "string", description: "The text, or a select's option (its text or value)." } }, required: ["id", "value"] },
    readonly: false,
    destructive: true,
  },
  {
    name: "page/check",
    label: "Tick a checkbox",
    description: "Tick or untick a checkbox of the open page, or pick a radio button (checked: true). Nothing is saved until a save button is clicked.",
    input_schema: { type: "object", properties: { ...idInput, checked: { type: "boolean" } }, required: ["id", "checked"] },
    readonly: false,
    destructive: true,
  },
  {
    name: "page/click",
    label: "Click on the page",
    description: "Click a button or link of the open page. Saving, deleting and leaving the page ask the admin first.",
    input_schema: { type: "object", properties: idInput, required: ["id"] },
    readonly: false,
    destructive: true,
  },
  {
    name: "page/open",
    label: "Open a page",
    description: "Open a page of this site's wp-admin in this tab, e.g. /wp-admin/options-reading.php. Only wp-admin pages, no actions in the URL.",
    input_schema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    readonly: false,
    destructive: true,
  },
].map((tool) => ({ ...tool, siteChecks: true, pageAction: true }));

export const isPageAction = (name: string): name is PageActionName => PAGE_ACTION_TOOLS.some((tool) => tool.name === name);

/** What a control was when the page was read: the element and what it looked like then. */
export interface Target {
  element: Element;
  control: PageControl;
}

/**
 * The page as the model last saw it: the reading sent with the last request. A page read again after an action is
 * kept by useAssistant and only becomes this when the next request carries it, so the ids of one step all name the
 * controls of the reading the model chose them from (an id from an older reading never lands on a newer control).
 */
let reading: { context: PageContext | null; targets: Map<string, Target> } = { context: null, targets: new Map() };

/** Keeps the reading that is being sent, so ids name its elements (useAssistant, as each request goes out). */
export function rememberReading(context: PageContext | null, elements: Map<string, Element>): void {
  const targets = new Map<string, Target>();
  for (const control of context?.controls ?? []) {
    const element = control.id ? elements.get(control.id) : undefined;
    if (control.id && element) targets.set(control.id, { element, control });
  }
  reading = { context, targets };
}


/** What the runner needs from the page; the defaults use the real one, tests pass their own. */
export interface PageEnv {
  labelOf: (element: Element) => string;
  visible: (element: Element) => boolean;
  /** The open page's address. */
  here: URL;
  /** The page's name for cards: "Settings › General". */
  pageName: () => string;
  /** The assistant's own root: never acted on. */
  skip?: Element | null;
  /** AI Agent's own plugin file (BotAgentConfig.self): never deactivated, deleted, updated or edited by a page action. */
  self?: string;
}

const attr = (element: Element, name: string) => element.getAttribute?.(name) ?? null;
const tagOf = (element: Element) => (element.tagName ?? "").toLowerCase();
const typeOf = (element: Element) => (attr(element, "type") ?? (element as HTMLInputElement).type ?? "").toLowerCase();

/** Why an id can't be acted on, or its target. A changed page is never retried here: the model calls again. */
export function liveTarget(id: unknown, env: PageEnv): Target | { error: string } {
  if (typeof id !== "string" || !/^c\d{1,3}$/.test(id)) return { error: strings.page_bad_id };
  const target = reading.targets.get(id);
  if (!target) return { error: strings.page_changed };
  const { element, control } = target;
  if (element.isConnected === false || !env.visible(element) || env.labelOf(element) !== control.label) return { error: strings.page_changed };
  if (env.skip?.contains(element)) return { error: strings.page_refused };
  if ((element as HTMLInputElement).disabled === true || attr(element, "aria-disabled") === "true" || (element as HTMLInputElement).readOnly === true) return { error: strings.page_not_enabled };
  const type = typeOf(element);
  if (type === "file" || type === "hidden" || attr(element, "contenteditable") === "true") return { error: strings.page_refused };
  if (control.kind === "field" && isSecretField({ type, name: attr(element, "name") ?? "", id: attr(element, "id") ?? "", autocomplete: attr(element, "autocomplete") ?? "", label: control.label })) return { error: strings.page_refused };
  return target;
}

/** A query the hub can read cleanly: every key once, decodable, no control characters. */
function cleanQuery(search: string): Map<string, string> | null {
  const query = new Map<string, string>();
  if (!search || search === "?") return query;
  for (const part of search.slice(1).split("&")) {
    if (!part) return null;
    const at = part.indexOf("=");
    let key: string;
    let value: string;
    try {
      key = decodeURIComponent((at < 0 ? part : part.slice(0, at)).replace(/\+/g, " "));
      value = decodeURIComponent((at < 0 ? "" : part.slice(at + 1)).replace(/\+/g, " "));
    } catch {
      return null;
    }
    if (!key || query.has(key) || /[\u0000-\u001f\u007f]/.test(key + value)) return null;
    query.set(key, value);
  }
  return query;
}

/** Whether a parsed URL's query carries an action in disguise: a nonce, or an action other than edit. */
function actsInQuery(query: Map<string, string>): boolean {
  for (const [key, value] of query) {
    if (/nonce/i.test(key)) return true;
    if ((key === "action" || key === "action2") && value !== "edit") return true;
  }
  return false;
}

/** The site's wp-admin path from the open page's ("/wp-admin/", "/blog/wp-admin/"), or null. */
function adminPath(here: URL): string | null {
  const at = here.pathname.indexOf("/wp-admin/");
  return at < 0 ? null : here.pathname.slice(0, at + "/wp-admin/".length);
}

/**
 * The URL `page/open` may go to (and a link may lead to without counting as an action), checked on the parsed URL
 * (CEO): this origin, under this site's /wp-admin/, no fragment, no user or password, a clean query without a nonce or
 * an action other than edit, never admin-post.php or admin-ajax.php.
 */
export function openCheck(raw: unknown, here: URL): { url: URL } | { error: string } {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2000 || /[\u0000-\u001f\u007f\\]/.test(raw)) return { error: strings.page_open_bad };
  if (raw.includes("#")) return { error: strings.page_open_bad };
  let url: URL;
  try {
    url = new URL(raw, here);
  } catch {
    return { error: strings.page_open_bad };
  }
  const admin = adminPath(here);
  if (url.origin !== here.origin || !admin || !url.pathname.startsWith(admin) || url.username || url.password) return { error: strings.page_open_outside };
  if (/%2e|%2f|%5c/i.test(url.pathname)) return { error: strings.page_open_bad };
  const file = url.pathname.slice(admin.length);
  if (/^(admin-post|admin-ajax)\.php$/i.test(file)) return { error: strings.page_open_action };
  const query = cleanQuery(url.search);
  if (!query) return { error: strings.page_open_bad };
  if (actsInQuery(query)) return { error: strings.page_open_action };
  return { url };
}

/** AI Agent's plugin file when AI Agent didn't send it (its folder on WordPress.org and in the zip). */
export const SELF_PLUGIN = "ai-agent/ai-agent.php";

export type SelfAction = "deactivate" | "delete" | "update" | "edit";

const SELF_REFUSALS: Record<SelfAction, keyof typeof strings> = {
  deactivate: "page_self_deactivate",
  delete: "page_self_delete",
  update: "page_self_update",
  edit: "page_self_edit",
};

/** What a plugin screen's action does, from its `action` value or its page; null when it doesn't change the plugin. */
function pluginActionKind(action: string, path: string): SelfAction | null {
  if (/plugin-editor\.php$/.test(path)) return "edit";
  // Turning automatic updates on or off isn't an update.
  if (/auto[-_ ]?updates?/i.test(action)) return null;
  if (/deactivate/i.test(action)) return "deactivate";
  if (/delete/i.test(action)) return "delete";
  if (/update|upgrade/i.test(action)) return "update";
  return null;
}

/**
 * Whether this control would deactivate, delete, update or edit AI Agent itself (run 4, case 37: "deactivate Reinvent
 * AI Agent" became a click on the Plugins screen's Deactivate link). Told by the plugin the control acts on, never by
 * its label: the link's URL (`plugin`, `file`, `checked[]`: the Plugins screen's row actions and the file editor;
 * `app`: the Apps hub's card), the Plugins screen's row (`data-plugin`), or the form a submit sends (bulk actions, the delete
 * confirmation, the file editor's Update File).
 */
export function selfAction(element: Element, here: URL, self = SELF_PLUGIN): SelfAction | null {
  const folder = self.split("/")[0];
  const dir = `${folder}/`;
  const mine = (value: string | null | undefined) => Boolean(value) && (value === self || String(value).startsWith(dir));
  const link = element.closest?.("a[href]") ?? null;
  if (link) {
    let url: URL | null = null;
    try {
      url = new URL(attr(link, "href") ?? "", here);
    } catch {
      url = null;
    }
    // The Apps hub's card names the plugin by its folder (admin-post.php?action=reinventwp_apps_deactivate&app=ai-agent).
    if (url && (["plugin", "file", "checked[]"].some((key) => url?.searchParams.getAll(key).some(mine)) || url.searchParams.get("app") === folder)) {
      const kind = pluginActionKind(url.searchParams.get("action") ?? "", url.pathname);
      if (kind) return kind;
    }
  }
  const row = element.closest?.("tr[data-plugin]") ?? null;
  if (row && mine(attr(row, "data-plugin"))) {
    const words = `${attr(element, "class") ?? ""} ${attr(element, "name") ?? ""} ${attr(element, "value") ?? ""} ${attr(element, "aria-label") ?? ""} ${element.textContent ?? ""}`;
    const kind = pluginActionKind(words, "");
    if (kind) return kind;
  }
  const form = ((element as HTMLButtonElement).form ?? element.closest?.("form") ?? null) as HTMLFormElement | null;
  if (!form) return null;
  const carried = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="checked[]"], input[name="plugin"], input[name="file"]')).some(
    (input) => mine(input.value) && (typeOf(input) !== "checkbox" || input.checked),
  );
  if (!carried) return null;
  if (/plugin-editor\.php$/.test(here.pathname)) return "edit";
  const tag = tagOf(element);
  const type = typeOf(element);
  const submits = (tag === "button" && (type === "" || type === "submit")) || (tag === "input" && (type === "submit" || type === "image"));
  if (!submits) return null;
  const actions = Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[name="action"], [name="action2"]')).map((field) => field.value ?? "");
  for (const action of actions) {
    const kind = pluginActionKind(action, "");
    if (kind) return kind;
  }
  return null;
}

/** The refusal for a page action on AI Agent itself, in its site tools' words; null for any other control. */
export function selfRefusal(element: Element, env: Pick<PageEnv, "here" | "self">): string | null {
  const kind = selfAction(element, env.here, env.self || SELF_PLUGIN);
  return kind ? String(strings[SELF_REFUSALS[kind]]) : null;
}

/** Words that mark a click that can't be undone (English labels and attributes; classes are read too). */
const FINAL_WORDS = /\b(delete|trash|remove|empty|spam|uninstall|reset|restore|revert|install|update now|upgrade|deactivate|discard|erase|purge|permanently)\b/i;
const FINAL_CLASSES = ".submitdelete, .delete, .trash, .spam, .deletion";
const BULK = /trash|delete|spam|remove|deactivate|update|upgrade|empty|uninstall|reset/i;

/** Whether a click can't be undone: its classes, attributes, the row action it sits in, its label, a bulk choice. */
function finalClick(element: Element, label: string): boolean {
  if (element.closest?.(FINAL_CLASSES)) return true;
  // "delete_all", "bulk-delete", "deleteAll": words inside names count too.
  if (["name", "value", "id"].some((name) => FINAL_WORDS.test((attr(element, name) ?? "").replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2")))) return true;
  if (FINAL_WORDS.test(label)) return true;
  const id = attr(element, "id");
  if (id === "doaction" || id === "doaction2") {
    const select = element.ownerDocument?.getElementById(id === "doaction" ? "bulk-action-selector-top" : "bulk-action-selector-bottom") as HTMLSelectElement | null;
    if (BULK.test(select?.value ?? "")) return true;
  }
  return false;
}

/**
 * A click that moves things to the Trash, which WordPress keeps to restore (run 4 re-test, cases 23 and 71: the bulk
 * Apply card said "This can't be undone"): a bulk Apply set to "trash", a link with action=trash, a "Move to Trash"
 * button. Delete Permanently and Empty Trash stay "can't be undone". The click stays "final": it always asks.
 */
export function trashClick(element: Element | null | undefined, label: string): boolean {
  if (!element || /\b(empty|permanently|delete|spam)\b/i.test(label)) return false;
  const id = attr(element, "id");
  if (id === "doaction" || id === "doaction2") {
    const select = element.ownerDocument?.getElementById(id === "doaction" ? "bulk-action-selector-top" : "bulk-action-selector-bottom") as HTMLSelectElement | null;
    return select?.value === "trash";
  }
  if (tagOf(element) === "a" && /[?&]action=trash(?:&|$)/.test(attr(element, "href") ?? "")) return true;
  return /^\s*(?:move to )?trash\s*$/i.test(label);
}

/** What a click means, from the element alone (never the model, never a label making it safer). Unknown = save. */
export function clickClass(element: Element, label: string, here: URL): ClickClass {
  const tag = tagOf(element);
  const acts = (): ClickClass => (finalClick(element, label) ? "final" : "save");
  if (tag === "a") {
    const href = attr(element, "href") ?? "";
    if (/^#/.test(href)) return finalClick(element, label) ? "final" : "here";
    if (/^\s*javascript:/i.test(href)) return acts();
    let url: URL;
    try {
      url = new URL(href, here);
    } catch {
      return acts();
    }
    if (url.origin === here.origin && url.pathname === here.pathname && url.search === here.search && url.hash) return finalClick(element, label) ? "final" : "here";
    return "url" in openCheck(href.split("#")[0], here) && !finalClick(element, label) ? "leave" : acts();
  }
  const type = typeOf(element);
  const form = (element as HTMLButtonElement).form ?? null;
  const submits = (tag === "button" && (type === "" || type === "submit") && (form !== null || attr(element, "form") !== null)) || (tag === "input" && (type === "submit" || type === "image"));
  if (submits) return acts();
  const opensHere =
    attr(element, "role") === "tab" ||
    attr(element, "aria-expanded") !== null ||
    attr(element, "aria-controls") !== null ||
    Boolean(element.classList?.contains("handlediv") || element.classList?.contains("toggle-indicator")) ||
    ["show-settings-link", "contextual-help-link"].includes(attr(element, "id") ?? "");
  if (opensHere && !finalClick(element, label)) return "here";
  return acts();
}

/** Whether this call needs the Approve card (spec's table; Bypass asks for saves: page actions have no Undo). */
export function needsCard(name: PageActionName, kind: ClickClass | null, mode: AgentMode, unsaved: boolean): boolean {
  if (name === "page/show") return false;
  if (name === "page/fill" || name === "page/check") return mode === "manual";
  if (name === "page/open" || kind === "leave") return unsaved || mode !== "bypass";
  if (kind === "here") return mode === "manual";
  return true;
}

const fill = (text: string, ...values: Array<string | number>) => values.reduce<string>((out, value, index) => out.replace(`%${index + 1}`, String(value)), text);
const cut = (text: string, max = 80) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The card's words: "Click "Save Changes" on Settings › General?", "Set "Tagline" to "…"?", "Open Settings › Reading?". */
export function cardText(name: PageActionName, input: Record<string, unknown>, target: Target | null, kind: ClickClass | null, page: string, extra: { unsaved?: boolean; first?: boolean; over?: boolean; openName?: string } = {}): string {
  const label = target?.control.label ?? "";
  let text = "";
  if (name === "page/click") {
    text = fill(strings.page_card_click, label, page);
    if (kind === "save") text += ` ${strings.page_card_save}`;
    if (kind === "final") text += ` ${trashClick(target?.element, label) ? strings.page_card_trash : strings.page_card_final}`;
  } else if (name === "page/fill") {
    const value = String(input.value ?? "");
    const select = tagOf(target?.element as Element) === "select";
    text = value === "" ? fill(strings.page_card_clear, label, page) : fill(select ? strings.page_card_choose : strings.page_card_fill, select ? cut(value) : label, select ? label : cut(value), page);
  } else if (name === "page/check") {
    const radio = typeOf(target?.element as Element) === "radio";
    text = fill(radio ? strings.page_card_pick : input.checked ? strings.page_card_tick : strings.page_card_untick, label, page);
  } else if (name === "page/open") {
    text = fill(strings.page_card_open, extra.openName ?? "");
  }
  if (extra.unsaved && (name === "page/open" || kind === "leave")) text += ` ${strings.page_card_unsaved}`;
  if (extra.over) text += ` ${strings.page_card_over}`;
  if (extra.first) text += ` ${strings.page_card_first}`;
  return text;
}

/** Sets a value the way typing would: the element's native setter, then input and change (React, jQuery, forms). */
function setValue(element: Element, value: string): void {
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set;
  if (own) own.call(element, value);
  else (element as HTMLInputElement).value = value;
  element.dispatchEvent?.(new Event("input", { bubbles: true }));
  element.dispatchEvent?.(new Event("change", { bubbles: true }));
}

const TEXT_TYPES = ["", "text", "email", "url", "number", "search", "tel", "date", "time", "datetime-local", "month", "week", "color", "range", "textarea"];

/** What a fill or check changed, so Put back can restore it. */
export interface PutBack {
  element: Element;
  kind: "value" | "checked";
  before: string | boolean;
  /** The field's label and what it was set to: the answer after a save names them (run 4 re-test, 23 and 68). */
  label?: string;
  after?: string | boolean;
}
/** By step id: the change and its group (the fills and ticks of one step, approved together on one card or run by Auto). */
const putBacks = new Map<string, PutBack & { group: string }>();

/** Fills a field: text, textarea or select (by option text or value). Returns the value it had, or an error. */
export function fillField(target: Target, value: unknown): { before: string; after: string } | { error: string } {
  const { element } = target;
  const tag = tagOf(element);
  const text = typeof value === "string" ? value : typeof value === "number" ? String(value) : null;
  if (text === null) return { error: strings.page_fill_bad };
  const before = (element as HTMLInputElement).value ?? "";
  if (tag === "select") {
    const options = Array.from((element as HTMLSelectElement).options ?? []);
    const wanted = text.trim().toLowerCase();
    const option = options.find((item) => item.text.trim().toLowerCase() === wanted) ?? options.find((item) => item.value === text);
    if (!option) return { error: fill(strings.page_fill_no_option, options.slice(0, 10).map((item) => `"${item.text.trim()}"`).join(", ")) };
    setValue(element, option.value);
    return { before, after: option.text.trim() };
  }
  const type = tag === "textarea" ? "textarea" : typeOf(element);
  if (tag !== "textarea" && (tag !== "input" || !TEXT_TYPES.includes(type))) return { error: type === "checkbox" || type === "radio" ? strings.page_fill_use_check : strings.page_fill_bad };
  const max = tag === "textarea" ? TEXTAREA_MAX : FILL_MAX;
  const after = text.slice(0, max);
  setValue(element, after);
  return { before, after };
}

/** Ticks or unticks a checkbox, or picks a radio; a click, so the page's own handlers run. */
export function checkField(target: Target, checked: unknown): { before: boolean; after: boolean } | { error: string } {
  const { element } = target;
  const type = typeOf(element);
  if (tagOf(element) !== "input" || (type !== "checkbox" && type !== "radio")) return { error: strings.page_check_bad };
  if (typeof checked !== "boolean") return { error: strings.page_check_bad };
  const before = (element as HTMLInputElement).checked === true;
  if (type === "radio" && !checked) return { error: strings.page_check_radio };
  if (before !== checked) (element as HTMLElement).click();
  return { before, after: (element as HTMLInputElement).checked === true };
}

/** Keeps what a fill or check changed, under the step's id and its group; the step line's Put back link names it. */
export function keepPutBack(stepId: string, change: PutBack, group = stepId): string {
  putBacks.set(stepId, { ...change, group });
  return `${PUT_BACK}${stepId}`;
}

export const isPutBackLink = (url: string) => url.startsWith(PUT_BACK);

/**
 * Put back: every field of the step's group gets the value or tick it had before the assistant (newest first, in
 * the page, never saved). Returns the step ids it put back, so their links go; none when the page was left.
 */
export function putBack(url: string): string[] {
  const change = putBacks.get(url.slice(PUT_BACK.length));
  if (!change) return [];
  const members = [...putBacks.entries()].filter(([, item]) => item.group === change.group).reverse();
  const done: string[] = [];
  for (const [stepId, item] of members) {
    putBacks.delete(stepId);
    done.push(stepId);
    if (item.element.isConnected === false) continue;
    if (item.kind === "value") setValue(item.element, String(item.before));
    else if ((item.element as HTMLInputElement).checked !== item.before) (item.element as HTMLElement).click();
  }
  return done;
}

let outline: { box: HTMLElement; timer: number; off?: () => void } | null = null;

/** Outlines an element (in the hub's own box over it, the page's styles untouched); `ms` 0 keeps it until cleared. */
export function showElement(element: Element, ms = OUTLINE_MS, untilClick = false): void {
  clearOutline();
  (element as HTMLElement).scrollIntoView?.({ block: "center", behavior: "smooth" });
  const doc = element.ownerDocument;
  if (!doc?.body || typeof window === "undefined") return;
  const box = doc.createElement("div");
  box.setAttribute("data-rwpbot-outline", "");
  const place = () => {
    const rect = element.getBoundingClientRect();
    Object.assign(box.style, { position: "fixed", left: `${rect.left - 4}px`, top: `${rect.top - 4}px`, width: `${rect.width + 8}px`, height: `${rect.height + 8}px`, border: "3px solid #2271b1", borderRadius: "6px", boxShadow: "0 0 0 4px rgba(34,113,177,.25)", pointerEvents: "none", zIndex: "2147483646", transition: "all .15s" });
  };
  place();
  doc.body.appendChild(box);
  const follow = window.setInterval(place, 100);
  const timer = ms > 0 ? window.setTimeout(clearOutline, ms) : 0;
  outline = { box, timer: timer || follow };
  box.dataset.follow = String(follow);
  if (untilClick) {
    // Until the admin clicks anywhere (or asks the next question): it never fades while they read the answer.
    const off = () => clearOutline();
    doc.addEventListener("pointerdown", off, { capture: true, once: true });
    outline.off = () => doc.removeEventListener("pointerdown", off, { capture: true });
  }
}

export function clearOutline(): void {
  if (!outline) return;
  outline.off?.();
  window.clearTimeout(outline.timer);
  window.clearInterval(Number(outline.box.dataset.follow));
  outline.box.remove();
  outline = null;
}

/** Notices on the page: WordPress' admin notices and the block editor's snackbars. */
export function noticesOf(doc: Document): string[] {
  const texts = Array.from(doc.querySelectorAll("#wpbody-content .notice, #wpbody-content .updated, #wpbody-content .error, #wpbody-content #message, .components-snackbar"), (element) => (element.textContent ?? "").replace(/\s+/g, " ").replace(/\s*Dismiss this notice\.?\s*$/i, "").trim());
  return [...new Set(texts.filter(Boolean))].map((text) => cut(text, 200)).slice(0, 5);
}

/** What an action changed: fields whose value moved, controls that came or went, new notices, where the page is. */
export function pageDiff(before: PageContext | null, after: PageContext | null, noticesBefore: string[], noticesAfter: string[]) {
  const key = (control: PageControl) => `${control.kind}\n${control.label}`;
  const old = new Map((before?.controls ?? []).map((control) => [key(control), control]));
  const now = new Map((after?.controls ?? []).map((control) => [key(control), control]));
  const changed = [...now.values()].filter((control) => control.kind === "field" && old.has(key(control)) && old.get(key(control))?.value !== control.value).map((control) => ({ label: control.label, from: old.get(key(control))?.value ?? "", to: control.value ?? "" }));
  const added = [...now.keys()].filter((name) => !old.has(name)).length;
  const gone = [...old.keys()].filter((name) => !now.has(name)).length;
  return {
    ...(changed.length && { changed: changed.slice(0, 10) }),
    ...(added && { controls_added: added }),
    ...(gone && { controls_gone: gone }),
    ...(noticesAfter.filter((text) => !noticesBefore.includes(text)).length && { notices: noticesAfter.filter((text) => !noticesBefore.includes(text)) }),
    page: { url: after?.url ?? "", title: after?.title ?? "" },
  };
}

/** Waits until the page stops changing (no DOM change for 300 ms, at most 2 s). */
export function settle(doc: Document, quiet = 300, most = 2000): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MutationObserver === "undefined" || !doc?.body) {
      setTimeout(resolve, quiet);
      return;
    }
    let timer = setTimeout(done, quiet);
    const stop = setTimeout(done, most);
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(done, quiet);
    });
    observer.observe(doc.body, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() {
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(stop);
      resolve();
    }
  });
}

/** Resolves "stayed" when the page is still here after `ms`; never resolves once it unloads. */
export function stayedOrLeft(win: Window, ms = 2000): Promise<"stayed"> {
  return new Promise((resolve) => {
    let left = false;
    const away = () => {
      left = true;
    };
    win.addEventListener("pagehide", away, { once: true });
    win.addEventListener("beforeunload", away, { once: true });
    setTimeout(() => {
      win.removeEventListener("pagehide", away);
      win.removeEventListener("beforeunload", away);
      if (!left) resolve("stayed");
    }, ms);
  });
}

/** A page action that loads a new page: what to finish after the load (sessionStorage, this tab). */
export interface PendingAction {
  stepId: string;
  kind: "open" | "click";
  label: string;
  save: boolean;
  at: number;
  /** What the click sent along: the fills and ticks of its form not put back (for the answer after the load). */
  changes?: PageChange[];
  /** The click moves things to the Trash (trashClick). */
  trash?: boolean;
}

/** A fill or tick a click saves: "Tagline" → "QA tagline", "Select QA draft renamed" → ticked. */
export interface PageChange {
  label: string;
  to?: string;
  checked?: boolean;
}

/** The fills and ticks still on the page that a click on `element` sends: those in its form (all, with no form). */
export function changesFor(element: Element): PageChange[] {
  const form = (element as HTMLButtonElement).form ?? element.closest?.("form") ?? null;
  const out: PageChange[] = [];
  for (const item of putBacks.values()) {
    if (!item.label || item.element.isConnected === false || (form && !form.contains(item.element))) continue;
    out.push(item.kind === "checked" ? { label: item.label, checked: item.after === true } : { label: item.label, to: String(item.after ?? "") });
  }
  return out.slice(0, 12);
}
export const PENDING_KEY = "rwpbot-page-pending";
export const PENDING_MAX_MS = 60_000;

export function writePending(storage: Storage | undefined, pending: PendingAction): void {
  try {
    storage?.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Private mode: the step keeps its "loading" line.
  }
}

/** The pending note, once: read and removed; null when there is none, it is too old or not readable. */
export function takePending(storage: Storage | undefined, now = Date.now()): PendingAction | null {
  try {
    const raw = storage?.getItem(PENDING_KEY);
    storage?.removeItem(PENDING_KEY);
    const value = raw ? (JSON.parse(raw) as PendingAction) : null;
    if (!value || typeof value.stepId !== "string" || typeof value.at !== "number" || now - value.at > PENDING_MAX_MS || now < value.at) return null;
    return value;
  } catch {
    return null;
  }
}

/** The step's line once the new page is there: "Opened Settings › Reading", "Clicked "Save Changes". The page says: "Settings saved."". */
export function finishedLine(pending: PendingAction, page: string, notices: string[]): string {
  if (pending.kind === "open") return fill(strings.page_done_open, page);
  const said = notices[0] ? ` ${fill(strings.page_done_said, notices[0])}` : "";
  const tail = pending.trash ? strings.page_trash_restore : pending.save ? strings.page_no_undo : "";
  return `${fill(strings.page_done_click, pending.label)}${said}${tail ? ` ${tail}` : ""}`;
}

/** A notice that says it worked ("Settings saved.", "1 post moved to the Trash. Undo", "Post updated."). */
const DONE_NOTICE = /\b(saved|updated|moved|published|scheduled|restored|activated|deactivated|added|created|approved|success\w*)\b/i;
const FAILED_NOTICE = /\b(error|failed|could not|couldn't|not (?:saved|allowed)|invalid|denied)\b/i;

/**
 * The answer after a page-loading click (run 4 re-test, cases 23 and 68: it only repeated the step line). No model
 * round: a fixed line from what the hub knows, the click's fills and ticks and the page's own notice. Trash says it
 * can be restored; a save names what it saved. When the page doesn't say it worked, the step line stands.
 */
export function answerLine(pending: PendingAction, page: string, notices: string[]): string {
  const line = finishedLine(pending, page, notices);
  if (pending.kind !== "click") return line;
  const notice = notices[0] ?? "";
  if (!notice || FAILED_NOTICE.test(notice) || !DONE_NOTICE.test(notice)) return line;
  const said = ` ${fill(strings.page_done_said, notice)}`;
  const changes = pending.changes ?? [];
  if (pending.trash) {
    const ticked = changes.filter((change) => change.checked).map((change) => `"${change.label.replace(/^select\s+/i, "")}"`);
    // A row's own link: "Move “QA draft” to the Trash" names it.
    const own = /^move\s+[“"](.+)[”"]\s+to the trash$/i.exec(pending.label.trim())?.[1];
    const names = ticked.length ? ticked : own ? [`"${own}"`] : [];
    return `${names.length ? fill(strings.page_answer_trash, names.join(", ")) : strings.page_answer_trash_it}${said}`;
  }
  if (!pending.save) return line;
  const parts = changes.map((change) =>
    change.checked === undefined ? (change.to ? fill(strings.page_answer_set, change.label, cut(change.to)) : fill(strings.page_answer_cleared, change.label)) : fill(change.checked ? strings.page_answer_ticked : strings.page_answer_unticked, change.label),
  );
  if (!parts.length) return line;
  return `${fill(strings.page_answer_saved, notice.replace(/[.!]\s*$/, ""), parts.join(", "))} ${strings.page_answer_change_back}`;
}

/** The page's name: the admin menu's current item ("Settings › General"), else the heading. */
export function pageNameOf(doc: Document, fallback: string): string {
  const top = menuText(doc.querySelector("#adminmenu .wp-has-current-submenu > a .wp-menu-name, #adminmenu li.current.menu-top > a .wp-menu-name"));
  const sub = menuText(doc.querySelector("#adminmenu .wp-has-current-submenu .wp-submenu li.current > a")).replace(/\s*\d+\s*$/, "").trim();
  if (top && sub && sub !== top) return `${top} › ${sub}`;
  return top || fallback;
}

/** The menu's count badges ("Plugins 0", "Comments 3 Comments in moderation"): never part of a page's name (run 4). */
const BADGE = /(?:^|\s)(?:update-plugins|awaiting-mod|menu-counter|plugin-count|pending-count|update-count|count-\d+)(?:\s|$)/;

/** A menu item's text without its count badges. */
export function menuText(element: Element | null | undefined): string {
  if (!element) return "";
  if (!element.childNodes) return (element.textContent ?? "").replace(/\s+/g, " ").trim();
  let out = "";
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes ?? [])) {
      if (child.nodeType === 3) out += child.textContent ?? "";
      else if (child.nodeType === 1 && !BADGE.test(attr(child as Element, "class") ?? "")) walk(child);
    }
  };
  walk(element);
  return out.replace(/\s+/g, " ").trim();
}

/** The admin menu's name for a wp-admin URL ("Settings › Reading"), else its path. */
export function menuNameOf(doc: Document, url: URL): string {
  for (const link of Array.from(doc.querySelectorAll<HTMLAnchorElement>("#adminmenu .wp-submenu a, #adminmenu a.menu-top"))) {
    let href: URL;
    try {
      href = new URL(link.getAttribute("href") ?? "", url);
    } catch {
      continue;
    }
    if (href.pathname !== url.pathname || href.search !== url.search) continue;
    const sub = menuText(link).replace(/\s*\d+\s*$/, "").trim();
    const top = menuText(link.closest("li.menu-top")?.querySelector(".wp-menu-name"));
    return top && sub && top !== sub ? `${top} › ${sub}` : sub || top;
  }
  return `${url.pathname}${url.search}`;
}

/** Field types that hold nothing the admin typed. */
const NOT_TYPED = ["hidden", "file", "submit", "button", "reset", "image"];
/** WordPress' hidden form templates (Quick Edit, Bulk Edit) and anything marked hidden: never the admin's edits. */
const TEMPLATES = "#inlineedit, #bulk-edit, template, [hidden], [aria-hidden='true']";

type Field = HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement;

/** A field's state now: a select's chosen options, a box's tick, else its text. Null for fields the admin can't type in. */
function fieldNow(element: Element): string | null {
  const field = element as Field;
  if (tagOf(element) === "select") return Array.from(field.options ?? [], (option) => (option.selected ? "1" : "0")).join("");
  const type = typeOf(element);
  if (NOT_TYPED.includes(type)) return null;
  if (type === "checkbox" || type === "radio") return field.checked ? "1" : "0";
  return String(field.value ?? "");
}

/**
 * A field's state as its HTML wrote it. A select with no option marked `selected` shows its first one (run 4,
 * operator: edit.php's bulk-action and filter selects read as changed, so "bring me there" asked about unsaved changes).
 */
function fieldDefault(element: Element): string | null {
  const field = element as Field;
  if (tagOf(element) === "select") {
    const options = Array.from(field.options ?? []);
    const marked = options.map((option) => option.defaultSelected);
    if (!field.multiple && !marked.some(Boolean) && options.length) marked[0] = true;
    return marked.map((on) => (on ? "1" : "0")).join("");
  }
  const type = typeOf(element);
  if (NOT_TYPED.includes(type)) return null;
  if (type === "checkbox" || type === "radio") return field.defaultChecked ? "1" : "0";
  return String(field.defaultValue ?? "");
}

/** Fields the admin can change: shown, enabled, not read-only, outside the assistant and WordPress' templates. */
function userFields(doc: Document, skip?: Element | null): Element[] {
  const main = doc.querySelector("#wpbody-content");
  if (!main) return [];
  return Array.from(main.querySelectorAll("input, textarea, select")).filter((element) => {
    const field = element as Field;
    if (skip?.contains(element) || field.disabled || field.readOnly || element.closest?.(TEMPLATES)) return false;
    // Hidden by CSS (display: none up the tree): no boxes to draw.
    return typeof element.getClientRects !== "function" || element.getClientRects().length > 0;
  });
}

/** Each field's state when the page finished loading, after WordPress' own scripts filled them (rememberForms). */
let loaded = new WeakMap<Element, string>();

/** Takes the page's field states as the "saved" ones; fields added later are compared with their HTML. */
export function rememberForms(doc: Document, skip?: Element | null): void {
  loaded = new WeakMap();
  const main = doc.querySelector("#wpbody-content");
  for (const element of Array.from(main?.querySelectorAll("input, textarea, select") ?? [])) {
    if (skip?.contains(element)) continue;
    const now = fieldNow(element);
    if (now !== null) loaded.set(element, now);
  }
}

/** Fields of the main area the admin changed since the page loaded (plain forms; React keeps both in step). */
export function formsDirty(doc: Document, skip?: Element | null): boolean {
  return userFields(doc, skip).some((element) => {
    const now = fieldNow(element);
    if (now === null) return false;
    const was = loaded.has(element) ? loaded.get(element) : fieldDefault(element);
    return now !== was;
  });
}

/** What `runPageAction` needs from the hub and the page (useAssistant gives the real ones). */
export interface PageRunDeps {
  env: PageEnv;
  /** The admin's mode from AI Agent's bot/mode, read now; Manual when it can't be read or isn't ready. */
  mode: () => Promise<AgentMode>;
  /** Changes on the page that aren't saved: the editor's or a form's. */
  unsaved: () => boolean;
  /** Page actions so far in this question and in each of its steps. */
  counts: { question: number; steps: Map<number, number> };
  /** True for the first card of this chat (then false). */
  firstCard: () => boolean;
  /** Reads the page again for the next round (it becomes the ids' reading when that request goes out), and gives it. */
  reread: () => PageContext | null;
  /** The newest reading (after the last action), to tell what the next action changed. */
  latest: () => PageContext | null;
  notices: () => string[];
  /** Before an action that may load a new page: the chat is saved with this line and the note is written. */
  leaving: (line: string, pending: PendingAction) => void;
  /** The page stayed: the note is dropped. */
  stayed: () => void;
  /** Resolves when the page is still here after 2 s; never once it unloads. */
  waitStay: () => Promise<"stayed">;
  settle: () => Promise<void>;
  navigate: (url: URL) => void;
  menuName: (url: URL) => string;
}

export interface PageOutcome {
  result: unknown;
  error?: string;
  approval?: string;
  auto?: { text: string; url?: string };
  /** A fill or tick that asks: its line on a card for several, the marker that it may share one, and how that card reads. */
  item?: string;
  limit?: string;
  groupText?: (items: string[]) => string;
}

/** A fill's or tick's line on a card for several: "Tagline" → "QA tagline", "Anyone can register" → ticked. */
export function cardItem(name: PageActionName, input: Record<string, unknown>, target: Target): string {
  const label = `"${target.control.label}"`;
  if (name === "page/check") return `${label} → ${typeOf(target.element) === "radio" ? strings.page_item_chosen : input.checked ? strings.page_item_ticked : strings.page_item_unticked}`;
  const value = String(input.value ?? "");
  return `${label} → ${value === "" ? strings.page_item_empty : `"${cut(value)}"`}`;
}

/** The card for several fills and ticks: "Set 3 fields on Settings › General?" and each with its new value. */
export function groupCard(items: string[], page: string, extra: { over?: boolean; first?: boolean } = {}): string {
  const lines = [fill(strings.page_card_group, items.length, page), ...items.map((item) => `• ${item}`)];
  if (extra.over) lines.push(strings.page_card_over);
  if (extra.first) lines.push(strings.page_card_first);
  return lines.join("\n");
}

/**
 * One page action. `approved` is true only right after the admin approved this call's own card (page actions are
 * never remembered, agent.ts). A changed page answers with an error and the fresh list; it never retries.
 */
export async function runPageAction(call: { id: string; name: string; input: Record<string, unknown> | null }, approved: boolean, at: { turn: string; step: number } | undefined, check: boolean, deps: PageRunDeps): Promise<PageOutcome> {
  if (!isPageAction(call.name)) return { result: null };
  const name = call.name;
  const input = call.input ?? {};
  const { env } = deps;
  const step = at?.step;
  const groupable = name === "page/fill" || name === "page/check";
  if (check) {
    // Only asks whether this fill or tick would share the card being shown; nothing runs, nothing is counted.
    if (!groupable) return { result: null };
    const live = liveTarget(input.id, env);
    if ("error" in live) return { result: null };
    const inStep = step === undefined ? 0 : (deps.counts.steps.get(step) ?? 0);
    const over = deps.counts.question >= PAGE_QUESTION_MAX || inStep >= PAGE_STEP_MAX;
    if (!(needsCard(name, null, await deps.mode(), false) || over)) return { result: null };
    const item = cardItem(name, input, live);
    return { result: null, approval: item, limit: "page", item };
  }
  let target: Target | null = null;
  let url: URL | null = null;
  if (name === "page/open") {
    const checked = openCheck(input.url, env.here);
    if ("error" in checked) return { result: null, error: checked.error };
    url = checked.url;
  } else {
    const live = liveTarget(input.id, env);
    if ("error" in live) {
      if (live.error === strings.page_changed) deps.reread();
      return { result: null, error: live.error };
    }
    target = live;
    // AI Agent never deactivates, deletes, updates or edits itself, in any mode and before any card (run 4, case 37).
    const refusal = name === "page/click" || name === "page/fill" ? selfRefusal(live.element, env) : null;
    if (refusal) return { result: null, error: refusal };
  }
  const kind = name === "page/click" && target ? clickClass(target.element, target.control.label, env.here) : null;
  const inStep = step === undefined ? 0 : (deps.counts.steps.get(step) ?? 0);
  const over = name !== "page/show" && (deps.counts.question >= PAGE_QUESTION_MAX || inStep >= PAGE_STEP_MAX);
  const leaves = name === "page/open" || kind === "leave";
  const mode = name === "page/show" ? "manual" : await deps.mode();
  const unsaved = leaves && deps.unsaved();
  if (!approved && (needsCard(name, kind, mode, unsaved) || over)) {
    if (target) showElement(target.element, 0);
    const page = env.pageName();
    const first = deps.firstCard();
    const card = { result: null, error: strings.page_needs_card, approval: cardText(name, input, target, kind, page, { unsaved, over, first, ...(url && { openName: deps.menuName(url) }) }) };
    // A fill or tick may share its card with the ones right after it (agent.ts asks them with check).
    if (groupable && target) return { ...card, limit: "page", item: cardItem(name, input, target), groupText: (items) => groupCard(items, page, { over, first }) };
    return card;
  }
  clearOutline();
  if (name !== "page/show") {
    deps.counts.question += 1;
    if (step !== undefined) deps.counts.steps.set(step, inStep + 1);
  }
  const label = target?.control.label ?? "";
  const before = deps.latest();
  const noticesBefore = deps.notices();
  const after = async (line: string, extra: Record<string, unknown> = {}, putBackUrl?: string): Promise<PageOutcome> => {
    await deps.settle();
    const fresh = deps.reread();
    const diff = pageDiff(before, fresh, noticesBefore, deps.notices());
    const said = diff.notices?.[0] ? ` ${fill(strings.page_done_said, diff.notices[0])}` : "";
    return { result: { done: true, ...extra, ...diff, note: strings.page_fresh_ids }, auto: { text: `${line}${said}`, ...(putBackUrl && { url: putBackUrl }) } };
  };
  if (name === "page/show" && target) {
    // Kept until the next question or a click (run 4, case 66: it faded as the answer arrived, which says "outlined").
    showElement(target.element, 0, true);
    return { result: { shown: label }, auto: { text: fill(strings.page_done_show, label) } };
  }
  if (name === "page/fill" && target) {
    const done = fillField(target, input.value);
    if ("error" in done) return { result: null, error: done.error };
    const link = keepPutBack(call.id, { element: target.element, kind: "value", before: done.before, label, after: done.after }, at ? `${at.turn}:${at.step}` : call.id);
    const line = done.after === "" ? fill(strings.page_done_clear, label) : fill(strings.page_done_fill, label, cut(done.after));
    return after(`${line} ${strings.page_not_saved}`, { field: label, from: cut(done.before, 200), to: cut(done.after, 200) }, link);
  }
  if (name === "page/check" && target) {
    const done = checkField(target, input.checked);
    if ("error" in done) return { result: null, error: done.error };
    const link = keepPutBack(call.id, { element: target.element, kind: "checked", before: done.before, label, after: done.after }, at ? `${at.turn}:${at.step}` : call.id);
    return after(`${fill(done.after ? strings.page_done_tick : strings.page_done_untick, label)} ${strings.page_not_saved}`, { field: label, checked: done.after }, link);
  }
  if (name === "page/open" && url) {
    const line = fill(strings.page_opening, deps.menuName(url));
    deps.leaving(line, { stepId: call.id, kind: "open", label: deps.menuName(url), save: false, at: Date.now() });
    deps.navigate(url);
    await deps.waitStay();
    deps.stayed();
    return { result: null, error: strings.page_open_stayed };
  }
  if (name === "page/click" && target) {
    const saves = kind === "save" || kind === "final";
    // Read before the click: a bulk select or a row link is gone once the page acts.
    const trash = kind === "final" && trashClick(target.element, label);
    if (kind !== "here") {
      const changes = saves ? changesFor(target.element) : [];
      deps.leaving(fill(strings.page_clicking, label), { stepId: call.id, kind: "click", label, save: saves, at: Date.now(), ...(changes.length && { changes }), ...(trash && { trash }) });
    }
    (target.element as HTMLElement).click();
    if (kind !== "here") {
      await deps.waitStay();
      deps.stayed();
    }
    const tail = trash ? strings.page_trash_restore : saves ? strings.page_no_undo : "";
    return after(`${fill(strings.page_done_click, label)}${tail ? ` ${tail}` : ""}`, { clicked: label });
  }
  return { result: null, error: strings.page_refused };
}

/** Words that may stand right before a field's name in a question without being part of the name ("the tagline"). */
const BEFORE_NAME = new Set(["the", "a", "an", "my", "our", "your", "this", "that", "its", "is", "are", "s", "wheres", "where", "change", "set", "edit", "update", "find", "see", "enter", "type", "fill", "and", "or"]);
/** Words that may follow it ("the tagline field"). "of", "for" and "on" don't ("the title of my site" isn't "Title"), nor does "settings" ("my content settings" is a group of them, not the Content box). */
const AFTER_NAME = new Set(["field", "fields", "box", "input", "setting", "option", "checkbox", "dropdown", "menu", "is", "are", "go", "goes", "located", "and", "or"]);

/**
 * For "where is…" questions the model answered without page/show (run 3, case 66: "where do I change the tagline?"):
 * the field the question names by its label, so the hub can outline it. The longest label wins ("Site Title" over
 * "Title"); a label of under 3 letters, or one that isn't in the question as whole words, never counts.
 *
 * The label must be the whole name asked about, not the end or the start of a longer one: "where do I change the
 * site title?" on the Dashboard doesn't mean Quick Draft's "Title" (first run, 2026-12-06), and neither does "the
 * title of my site". So the word before it must be a small word ("the", "my", "change"…) and the word after it, if
 * any, a word for a field ("field", "box", "setting"…).
 */
export function namedControl(question: string, controls: PageControl[]): PageControl | null {
  if (!/\bwhere\b/i.test(question)) return null;
  const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
  // "on this page" and "here" say where to look, not what is asked about.
  const asked = words(question.replace(/\b(on|in) (this|the) (page|screen)\b|\bhere\b|\bplease\b/gi, " "));
  const names = (label: string[]) =>
    asked.some((_, at) => label.every((word, index) => asked[at + index] === word) && (at === 0 || BEFORE_NAME.has(asked[at - 1])) && (at + label.length >= asked.length || AFTER_NAME.has(asked[at + label.length])));
  let best: PageControl | null = null;
  for (const control of controls) {
    const label = words(control.label);
    if (!control.id || control.kind !== "field" || label.join(" ").length < 3 || !names(label)) continue;
    if (!best || control.label.length > best.label.length) best = control;
  }
  return best;
}
