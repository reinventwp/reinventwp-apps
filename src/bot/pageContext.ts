/**
 * What the admin sees on the open wp-admin page, sent with every question so the assistant knows where it is:
 * the URL, the admin screen, the heading, the post being edited (block or classic editor), the visible text, and
 * the buttons, links and fields with their labels and current values.
 *
 * Read-only: the assistant sees and describes the page; it never clicks or types (page actions come later).
 * Secrets never leave the page: password fields and any field whose name or label says token, key, secret,
 * licence, nonce or password are skipped entirely. Services treats all of it as untrusted data (CHATBOT.md).
 */

export interface PageControl {
  kind: "button" | "link" | "field";
  label: string;
  /** Fields: text, email, checkbox, select, textarea…; buttons and links: none. */
  type?: string;
  /** Fields: the current value ("yes"/"no" for a checkbox or radio, the chosen option for a select). */
  value?: string;
}

export interface PagePost {
  id: number;
  type: string;
  title: string;
  status: string;
  /** The whole content as plain text, up to POST_CONTENT_MAX (apart from the page text's budget). */
  content: string;
  /** Characters of the whole content; more than content's length when it was cut. */
  length: number;
  /** Words, counted the way the editor's own outline counts them (wp.wordcount), so "how many words" matches it. */
  words: number;
  /** The post's slug as the editor has it ("" for a new post). */
  slug: string;
}

export interface PageContext {
  url: string;
  /** The admin screen: "post (page)", "edit (post)", "plugins", "options-general", "settings_page_ai-agent"… */
  screen: string;
  /** The page's heading (h1), or the document title. */
  title: string;
  post?: PagePost;
  /** Visible text of the main area, whitespace collapsed, trimmed to PAGE_TEXT_MAX. */
  text: string;
  controls: PageControl[];
}

export const PAGE_TEXT_MAX = 4000;
export const POST_CONTENT_MAX = 30000;
export const CONTROLS_MAX = 60;
export const LABEL_MAX = 80;
export const VALUE_MAX = 200;

/** Names, ids, labels and autocomplete hints that mark a secret: the field is never sent, not even its label. */
const SECRET = /password|passphrase|token|secret|nonce|credential|(?<![a-z])(pass|passwd|pwd|api[\s_-]?key|key|licen[cs]e|auth|authori[sz]ation|otp|one[\s_-]?time)(?![a-z])/i;

/** Collapses whitespace and cuts at `max` characters with an ellipsis. */
export function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Whether a field holds a secret, from its type and every name it goes by. */
export function isSecretField(field: { type?: string; name?: string; id?: string; autocomplete?: string; label?: string }): boolean {
  if ((field.type ?? "").toLowerCase() === "password") return true;
  if (/password|one-time-code/i.test(field.autocomplete ?? "")) return true;
  // "openaiApiKey" reads as "openai Api Key", so a word inside camelCase counts too.
  return [field.name, field.id, field.label].some((text) => !!text && SECRET.test(text.replace(/([a-z])([A-Z])/g, "$1 $2")));
}

/**
 * The controls to send: buttons and fields first (what the admin can act on), then links; the same kind and label
 * only once; at most CONTROLS_MAX.
 */
export function pickControls(controls: PageControl[]): PageControl[] {
  const seen = new Set<string>();
  const order = { field: 0, button: 1, link: 2 } as const;
  return controls
    .filter((control) => control.label)
    .map((control, index) => ({ control, index }))
    .sort((a, b) => order[a.control.kind] - order[b.control.kind] || a.index - b.index)
    .map(({ control }) => control)
    .filter((control) => {
      const key = `${control.kind}\n${control.label}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, CONTROLS_MAX);
}

/** HTML (post content) as plain text, without running anything in it. */
export function htmlText(html: string): string {
  if (!html) return "";
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]*>/g, " ");
  // DOMParser builds an inert document: no scripts run and no images load.
  return new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
}

type Win = Window & {
  pagenow?: string;
  typenow?: string;
  adminpage?: string;
  wp?: {
    data?: { select?: (store: string) => Record<string, (...args: unknown[]) => unknown> | undefined };
    wordcount?: { count?: (text: string, type: string) => number };
  };
  tinymce?: { get?: (id: string) => { getContent?: (options: { format: string }) => string; isHidden?: () => boolean } | null };
};

/** The admin screen from WordPress' own globals. */
function screenOf(win: Win): string {
  const now = win.pagenow ?? "";
  const type = win.typenow ?? "";
  if (!now) return win.adminpage ?? "";
  return type && !now.includes(type) ? `${now} (${type})` : now;
}

/**
 * A post's content as plain text, cut at POST_CONTENT_MAX, with the whole length so a cut can be told, and its word
 * count: WordPress' own counter when the page has it (the number the editor shows), else words between spaces.
 */
export function postContent(html: string, win?: Win): Pick<PagePost, "content" | "length" | "words"> {
  const whole = htmlText(html).replace(/\s+/g, " ").trim();
  const counter = win?.wp?.wordcount?.count;
  let words = whole ? whole.split(" ").length : 0;
  if (typeof counter === "function") {
    try {
      const counted = counter(html, "words");
      if (typeof counted === "number" && Number.isFinite(counted)) words = counted;
    } catch {
      // The plain count stays.
    }
  }
  return { content: clip(whole, POST_CONTENT_MAX), length: whole.length, words };
}

/** The post open in the block editor, from its data store. */
function blockEditorPost(win: Win): PagePost | undefined {
  const editor = win.wp?.data?.select?.("core/editor");
  const id = editor?.getCurrentPostId?.();
  if (!editor || typeof id !== "number" || !id) return undefined;
  const attr = (name: string) => editor.getEditedPostAttribute?.(name);
  const content = typeof editor.getEditedPostContent === "function" ? String(editor.getEditedPostContent() ?? "") : String(attr("content") ?? "");
  return {
    id,
    type: String(editor.getCurrentPostType?.() ?? ""),
    title: clip(String(attr("title") ?? ""), 300),
    status: String(attr("status") ?? ""),
    slug: clip(String(attr("slug") ?? ""), 200),
    ...postContent(content, win),
  };
}

/** The post open in the classic editor, from its form. */
function classicEditorPost(doc: Document, win: Win): PagePost | undefined {
  const value = (selector: string) => (doc.querySelector<HTMLInputElement>(selector)?.value ?? "").trim();
  const id = Number(value("#post_ID"));
  if (!id) return undefined;
  const editor = win.tinymce?.get?.("content");
  const html = editor && !editor.isHidden?.() ? (editor.getContent?.({ format: "html" }) ?? "") : value("#content");
  return {
    id,
    type: value("#post_type"),
    title: clip(value("#title"), 300),
    status: value("#original_post_status") || value("#hidden_post_status"),
    slug: clip(value("#post_name"), 200),
    ...postContent(html, win),
  };
}

const visible = (element: Element) => (element as HTMLElement).getClientRects().length > 0;

/** A control's name as the admin reads it. */
function labelOf(element: Element, doc: Document): string {
  const aria = element.getAttribute("aria-label") || element.getAttribute("title");
  const id = element.getAttribute("id");
  const forLabel = id ? doc.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : "";
  const wrapping = element.closest("label")?.textContent;
  const own = element instanceof HTMLInputElement && ["submit", "button"].includes(element.type) ? element.value : (element as HTMLElement).innerText;
  const placeholder = element.getAttribute("placeholder");
  return clip(aria || forLabel || wrapping || own || placeholder || element.getAttribute("name") || "", LABEL_MAX);
}

/** A field's current value as text. */
function valueOf(element: Element): string {
  if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) return element.checked ? "yes" : "no";
  if (element instanceof HTMLSelectElement) return clip(Array.from(element.selectedOptions, (option) => option.text).join(", "), VALUE_MAX);
  return clip((element as HTMLInputElement).value ?? "", VALUE_MAX);
}

/** Buttons, links and fields of the main area, visible ones only, never secrets and never the assistant's own. */
function controlsOf(main: Element, doc: Document, skip: Element | null): PageControl[] {
  const controls: PageControl[] = [];
  main.querySelectorAll("button, a[href], input, select, textarea, [role=button]").forEach((element) => {
    if (skip?.contains(element) || !visible(element)) return;
    if (element instanceof HTMLInputElement && ["hidden", "file"].includes(element.type)) return;
    const field = element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;
    const isButton = element instanceof HTMLInputElement && ["submit", "button", "reset", "image"].includes(element.type);
    const label = labelOf(element, doc);
    if (field && !isButton) {
      const type = element instanceof HTMLInputElement ? element.type : element.tagName.toLowerCase();
      const secret = isSecretField({
        type,
        name: element.getAttribute("name") ?? "",
        id: element.id,
        autocomplete: element.getAttribute("autocomplete") ?? "",
        label,
      });
      if (!secret) controls.push({ kind: "field", label, type, value: valueOf(element) });
      return;
    }
    const kind = element.tagName === "A" && !element.classList.contains("button") ? "link" : "button";
    controls.push({ kind, label });
  });
  return pickControls(controls);
}

/**
 * The open page, or null outside wp-admin. `skip` is the assistant's own root, left out of the text and controls.
 */
export function readPageContext(doc: Document = document, win: Win = window as Win, skip: Element | null = doc.getElementById("reinventwp-bot")): PageContext | null {
  const main = doc.querySelector("#wpbody-content") ?? doc.querySelector("#wpbody") ?? doc.body;
  if (!main) return null;
  const heading = doc.querySelector("#wpbody-content h1, .wrap h1, .editor-document-bar__title, .edit-post-header h1");
  let text = (main as HTMLElement).innerText ?? "";
  if (skip && main.contains(skip)) text = text.replace((skip as HTMLElement).innerText ?? "", " ");
  const post = blockEditorPost(win) ?? classicEditorPost(doc, win);
  return {
    url: win.location.href.slice(0, 500),
    screen: screenOf(win),
    title: clip(heading?.textContent || doc.title, 200),
    ...(post && { post }),
    text: clip(text, PAGE_TEXT_MAX),
    controls: controlsOf(main, doc, skip),
  };
}

/** readPageContext that never breaks a question: a page the reader trips on is sent without its context. */
/** The screen in a few words, for telling questions asked on different screens apart: 'the post "Hello" (ID 12)'. */
export function pageLabel(context: PageContext | null): string {
  if (!context) return "";
  if (context.post) return `the ${context.post.type || "post"} "${context.post.title || "(no title)"}" (ID ${context.post.id})`;
  return [context.title, context.screen && `(${context.screen})`].filter(Boolean).join(" ");
}

export function safePageContext(): PageContext | null {
  try {
    return readPageContext();
  } catch {
    return null;
  }
}
