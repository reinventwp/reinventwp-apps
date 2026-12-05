/**
 * The post open in an editor, and the assistant's changes to it (CEO, 2026-12-05).
 *
 * A change AI Agent makes on the server to the post open in the editor would be lost when the editor saves: the
 * editor still holds the old blocks (or the classic form the old content, title and featured image). So, around a
 * site tool that changes that post:
 *
 * - before: the editor has unsaved changes → the tool doesn't run; the model is told to ask the admin to save first
 *   (neither the admin's edits nor the assistant's change is lost);
 * - after it ran: the editor's copy is reloaded from the saved post, so its next save keeps the change. The change
 *   stays in AI Agent's journal, with Undo on Recent changes.
 *
 * The image card's own Replace/Set as featured/Insert in the block editor go through wp.data instead (chatImages.ts).
 */
import strings from "../strings";
import type { AgentToolCall } from "./types";

type Fn = (...args: never[]) => unknown;
type Store = Record<string, Fn | undefined>;

/** The bits of wp-admin this file uses (block editor stores, the classic editor's TinyMCE, autosave). */
export interface OpenPostWin {
  wp?: {
    data?: {
      select?: (store: string) => Store | undefined;
      dispatch?: (store: string) => Store | undefined;
      resolveSelect?: (store: string) => Store | undefined;
    };
    blocks?: { parse?: (content: string) => unknown[]; createBlock?: unknown };
    autosave?: { server?: { postChanged?: () => boolean } };
  };
  tinymce?: { get?: (id: string) => { isHidden?: () => boolean; setContent?: (html: string) => void; isDirty?: () => boolean; setDirty?: (dirty: boolean) => void } | null | undefined };
  switchEditors?: { wpautop?: (text: string) => string };
  document?: Document;
}

export interface OpenPost {
  id: number;
  type: string;
  kind: "block" | "classic";
}

/** Tools that change the one post given by `id` (AI Agent's names, as the hub sees them). */
const POST_TOOLS = /^wordpress\/(wp-(update|delete)-(post|page|cpt)|wc-(update|delete)-product|wp-set-featured-image|wp-replace-post-image)$/;
/** Undo tools: the item they put back isn't in their input, so they may touch the open post. */
const UNDO_TOOLS = /^wordpress\/wp-undo-(change|last)$/;
const REST_TOOL = "wordpress/run-api-function";

const call = <T>(store: Store | undefined, name: string, ...args: unknown[]): T | undefined => {
  const fn = store?.[name] as ((...rest: unknown[]) => T) | undefined;
  return typeof fn === "function" ? fn(...args) : undefined;
};

/** The post open in the block editor or the classic editor, else null. */
export function openPost(win: OpenPostWin): OpenPost | null {
  const editor = win.wp?.data?.select?.("core/editor");
  const id = call<unknown>(editor, "getCurrentPostId");
  const type = call<unknown>(editor, "getCurrentPostType");
  if (typeof id === "number" && id > 0 && typeof type === "string" && type && win.wp?.blocks?.parse) return { id, type, kind: "block" };
  const doc = win.document;
  const field = doc?.getElementById("post_ID") as HTMLInputElement | null | undefined;
  const classicId = Number(field?.value ?? 0);
  const classicType = (doc?.getElementById("post_type") as HTMLInputElement | null | undefined)?.value ?? "";
  return classicId > 0 && doc?.getElementById("content") ? { id: classicId, type: classicType || "post", kind: "classic" } : null;
}

/**
 * Whether a site tool call changes the post with this id: "yes" (it names it), "maybe" (an undo, whose item isn't in
 * its input) or "no". Reads never count.
 */
export function touchesPost(toolCall: Pick<AgentToolCall, "name" | "input">, id: number): "yes" | "maybe" | "no" {
  const input = toolCall.input ?? {};
  if (POST_TOOLS.test(toolCall.name)) return Number(input.id) === id ? "yes" : "no";
  if (UNDO_TOOLS.test(toolCall.name)) return "maybe";
  if (toolCall.name === REST_TOOL) {
    const method = String(input.method ?? "GET").toUpperCase();
    const route = String(input.route ?? "").split("?")[0];
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return "no";
    const match = /^\/(?:wp\/v2\/(?!users\/|comments\/|settings|media\/)[a-z0-9_-]+|wc\/v3\/products)\/(\d+)(?:\/|$)/.exec(route);
    return match && Number(match[1]) === id ? "yes" : "no";
  }
  return "no";
}

/** Whether the open editor holds changes the admin hasn't saved. */
export function editorDirty(win: OpenPostWin, post: OpenPost): boolean {
  if (post.kind === "block") return Boolean(call<boolean>(win.wp?.data?.select?.("core/editor"), "isEditedPostDirty"));
  if (win.wp?.autosave?.server?.postChanged?.()) return true;
  return Boolean(win.tinymce?.get?.("content")?.isDirty?.());
}

/** The saved post, as the REST API gives it to an editor (`context=edit`). */
export interface SavedPost {
  title?: { raw?: string };
  content?: { raw?: string };
  featured_media?: number;
}

/**
 * Reloads the open editor's copy of the post from the saved one. Block editor: the record is fetched again and the
 * blocks reset from its content without an undo level, so the editor isn't left dirty. Classic editor: content (both
 * views), title and the featured image field take the saved values. Returns whether it could.
 */
export async function reloadOpenPost(win: OpenPostWin, post: OpenPost, fetchPost: (post: OpenPost) => Promise<SavedPost | null>): Promise<boolean> {
  if (post.kind === "block") {
    const data = win.wp?.data;
    const args = ["postType", post.type, post.id];
    call(data?.dispatch?.("core"), "invalidateResolution", "getEntityRecord", args);
    await call<Promise<unknown>>(data?.resolveSelect?.("core"), "getEntityRecord", ...args);
    const record = call<SavedPost>(data?.select?.("core"), "getEntityRecord", ...args);
    const raw = record?.content?.raw;
    const blocks = typeof raw === "string" ? win.wp?.blocks?.parse?.(raw) : undefined;
    if (!blocks) return false;
    call(data?.dispatch?.("core/editor"), "resetEditorBlocks", blocks, { __unstableShouldCreateUndoLevel: false });
    return true;
  }
  const saved = await fetchPost(post);
  const doc = win.document;
  if (!saved || !doc) return false;
  const raw = saved.content?.raw;
  if (typeof raw === "string") {
    const area = doc.getElementById("content") as HTMLTextAreaElement | null;
    if (area) area.value = raw;
    const visual = win.tinymce?.get?.("content");
    if (visual && !visual.isHidden?.()) {
      visual.setContent?.(win.switchEditors?.wpautop?.(raw) ?? raw);
      visual.setDirty?.(false);
    }
  }
  const title = doc.getElementById("title") as HTMLInputElement | null;
  if (title && typeof saved.title?.raw === "string") title.value = saved.title.raw;
  const thumb = doc.getElementById("_thumbnail_id") as HTMLInputElement | null;
  if (thumb && typeof saved.featured_media === "number") thumb.value = String(saved.featured_media > 0 ? saved.featured_media : -1);
  return true;
}

/** The outcome shape the guard needs from a site tool run. */
interface Ran {
  result: unknown;
  error?: string;
  approval?: string;
  waiting?: string;
}

/** The result with a note for the model added (an object result keeps its keys, change_id included). */
export function withNote(result: unknown, key: string, note: string): unknown {
  return result && typeof result === "object" && !Array.isArray(result) ? { ...(result as Record<string, unknown>), [key]: note } : { result, [key]: note };
}

/**
 * Runs a site tool call with the open post kept safe (see the top of this file). `check` calls only ask AI Agent
 * whether a call would need a card; they change nothing and pass straight through.
 */
export async function guardOpenPost<T extends Ran>(
  win: OpenPostWin,
  toolCall: Pick<AgentToolCall, "name" | "input">,
  run: () => Promise<T>,
  fetchPost: (post: OpenPost) => Promise<SavedPost | null>,
  check = false,
): Promise<T | Ran> {
  const post = check ? null : openPost(win);
  if (!post || touchesPost(toolCall, post.id) === "no") return run();
  // A wait, not a failure: the turn ends with the hub's answer (run 3, case 64).
  if (editorDirty(win, post)) return { result: null, error: strings.ask_open_post_unsaved, waiting: strings.ask_open_post_wait_answer };
  const outcome = await run();
  if (outcome.approval === undefined && !outcome.error) {
    let updated = false;
    try {
      updated = await reloadOpenPost(win, post, fetchPost);
    } catch {
      // The change is made and journaled; the editor keeps its copy (the admin can reload the page).
    }
    // The model is told whether the editor shows the change, so it never says "reload" when it does (run 3, 63-65).
    return { ...outcome, result: withNote(outcome.result, "editor", updated ? strings.ask_open_post_editor_updated : strings.ask_open_post_editor_stale) };
  }
  return outcome;
}

/**
 * Fetches the saved post through the REST API, with the same cookie and nonce AI Agent's run endpoint uses: the REST
 * root is taken from that endpoint's address (pretty or `?rest_route=` links).
 */
export function savedPostFetcher(agent: { run: string; nonce: string }): (post: OpenPost) => Promise<SavedPost | null> {
  const at = agent.run.indexOf("ai-agent/v1");
  const prefix = at > 0 ? agent.run.slice(0, at) : "";
  const url = (path: string, query: string) => `${prefix}${path}${query ? (prefix.includes("?") ? "&" : "?") + query : ""}`;
  const get = async (path: string, query = ""): Promise<Record<string, unknown> | null> => {
    if (!prefix) return null;
    try {
      const response = await fetch(url(path, query), { credentials: "include", headers: { "X-WP-Nonce": agent.nonce } });
      const body: unknown = response.ok ? await response.json() : null;
      return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  return async (post) => {
    const known: Record<string, string> = { post: "posts", page: "pages" };
    const base = known[post.type] ?? (await get(`wp/v2/types/${encodeURIComponent(post.type)}`))?.rest_base;
    if (typeof base !== "string" || !/^[a-z0-9_-]+$/.test(base)) return null;
    return (await get(`wp/v2/${base}/${post.id}`, "context=edit")) as SavedPost | null;
  };
}
