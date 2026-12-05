/**
 * Fields of the open page left showing an old value (run 3, cases 68-69). A site tool that saves a setting on the
 * server (the REST API's /wp/v2/settings) doesn't change the form the admin has open: Settings › General still shows
 * the old Tagline, and its Save Changes would write that old value back. So, after such a change:
 *
 * - the step says the page still shows the old value (and the model is told, so it says the same);
 * - the form's own submit is held while a field still shows the old value, and the admin picks: reload the page
 *   (the default) or save anyway. A field the admin has typed into since counts as theirs and isn't held.
 */

/** The REST API's settings names and the option (the field `name` on the Settings screens) each one saves. */
const SETTING_OPTIONS: Record<string, string> = {
  title: "blogname",
  description: "blogdescription",
  url: "home",
  email: "admin_email",
  timezone: "timezone_string",
  date_format: "date_format",
  time_format: "time_format",
  start_of_week: "start_of_week",
  language: "WPLANG",
  use_smilies: "use_smilies",
  default_category: "default_category",
  default_post_format: "default_post_format",
  posts_per_page: "posts_per_page",
  show_on_front: "show_on_front",
  page_on_front: "page_on_front",
  page_for_posts: "page_for_posts",
  default_ping_status: "default_ping_status",
  default_comment_status: "default_comment_status",
};

const REST_TOOL = "wordpress/run-api-function";

export interface SavedValue {
  /** The field's `name` on the page. */
  name: string;
  value: unknown;
}

/** The settings a site tool call saves, by their field name on the settings screens; [] for anything else. */
export function savedSettings(call: { name: string; input: Record<string, unknown> | null }): SavedValue[] {
  if (call.name !== REST_TOOL || !call.input) return [];
  const method = String(call.input.method ?? "GET").toUpperCase();
  const route = String(call.input.route ?? "").split("?")[0].replace(/\/+$/, "");
  const data = call.input.data;
  if (!["POST", "PUT", "PATCH"].includes(method) || route !== "/wp/v2/settings" || !data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data as Record<string, unknown>).map(([key, value]) => ({ name: SETTING_OPTIONS[key] ?? key, value }));
}

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export interface StaleField {
  element: Field;
  label: string;
  /** What the field showed when the change was saved: while it still shows this, a save writes the old value back. */
  shown: string;
  /** The value now saved, as the field would show it. */
  saved: string;
}

const asText = (value: unknown) => (typeof value === "boolean" ? (value ? "1" : "") : value === null || value === undefined ? "" : String(value));
const truthy = (value: unknown) => value === true || value === 1 || value === "1" || value === "on" || value === "true";

const isInput = (element: Field, type: string): element is HTMLInputElement => element.tagName === "INPUT" && (element as HTMLInputElement).type === type;

/** What a field shows now: a checkbox "1"/"", a radio group its checked value, anything else its value. */
export function fieldValue(element: Field): string {
  if (isInput(element, "checkbox")) return element.checked ? "1" : "";
  if (isInput(element, "radio")) {
    const group = element.form?.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${element.name}"]`) ?? [];
    return Array.from(group).find((radio) => radio.checked)?.value ?? "";
  }
  return element.value;
}

/** The open page's form fields that show something other than the values just saved. */
export function staleFields(doc: Document, saved: SavedValue[], labelOf: (element: Element) => string, skip?: Element | null): StaleField[] {
  const out: StaleField[] = [];
  for (const { name, value } of saved) {
    // Settings names are plain words; anything else is never put in a selector.
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) continue;
    const element = Array.from(doc.querySelectorAll<Field>(`form [name="${name}"]`)).find((item) => !skip?.contains(item) && item.type !== "hidden");
    if (!element) continue;
    const checkbox = isInput(element, "checkbox");
    const want = checkbox ? (truthy(value) ? "1" : "") : asText(value);
    const shown = fieldValue(element);
    if (shown !== want) out.push({ element, label: labelOf(element) || name, shown, saved: want });
  }
  return out;
}

/** A held save, for the dialog (StaleSaveDialog). */
export interface StaleSaveRequest {
  /** "Tagline as "QA tagline"", the fields and the values the assistant saved. */
  what: string;
  reload: () => void;
  saveAnyway: () => void;
  cancel: () => void;
}

let request: StaleSaveRequest | null = null;
const listeners = new Set<() => void>();
const set = (next: StaleSaveRequest | null) => {
  request = next;
  listeners.forEach((listener) => listener());
};

/** The held save the dialog shows (useSyncExternalStore). */
export const staleSaveStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => request,
};

const held = new WeakMap<HTMLFormElement, StaleField[]>();

const quoted = (field: StaleField) => (isInput(field.element, "checkbox") ? `${field.label} ${field.saved ? "on" : "off"}` : `${field.label} as "${field.saved}"`);

function onSubmit(event: SubmitEvent) {
  const form = event.currentTarget as HTMLFormElement;
  // Only fields still showing the old value: one the admin has changed since is what they want saved.
  const still = (held.get(form) ?? []).filter((field) => field.element.isConnected && fieldValue(field.element) === field.shown);
  if (!still.length) return;
  event.preventDefault();
  event.stopPropagation();
  const submitter = event.submitter ?? null;
  set({
    what: still.map(quoted).join(", "),
    reload: () => {
      set(null);
      window.location.reload();
    },
    saveAnyway: () => {
      set(null);
      held.delete(form);
      form.removeEventListener("submit", onSubmit, true);
      if (typeof form.requestSubmit === "function") form.requestSubmit(submitter);
      else form.submit();
    },
    cancel: () => set(null),
  });
}

/** Holds the forms of these fields: their next submit asks first while a field still shows its old value. */
export function holdStaleSave(fields: StaleField[]): void {
  for (const field of fields) {
    const form = field.element.form;
    if (!form) continue;
    const list = held.get(form);
    if (list) {
      list.push(field);
      continue;
    }
    held.set(form, [field]);
    form.addEventListener("submit", onSubmit, true);
  }
}
