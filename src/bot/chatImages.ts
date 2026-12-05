/**
 * Images in the assistant (AI Agent 1.1.0, Suite Pass): an image the assistant made or retouched shows in the chat
 * with Save to Media Library, Set as featured image and Insert into post, and can be dragged into the block editor.
 *
 * Everything that changes the site goes through AI Agent's image tools (components/mcp-tools/images.php) with
 * `approved: true`: the admin's click on a button, or the drop, is the approval, and each change is journaled, so it
 * can be undone. In the block editor the featured image and an inserted image go through the editor's own data store
 * instead, so the editor's next save keeps them (a change made behind its back would be overwritten).
 *
 * The image itself comes from ReinventWP Services (CHATBOT:IMAGE_TOOLS): `readImages` reads it from an answer (also
 * from a `tool_calls` round: an image made before a site tool call isn't known to the next round, so the hub keeps
 * it). For a retouch the hub sends the post's images itself, as base64 (`retouchPick`, `retouchBudget`): Services
 * never fetches the site's addresses.
 */

import { changeIdOf, runAgentTool } from "./agent";
import { keepSaved } from "./imageStore";
import type { BotAgentConfig } from "./types";

/** AI Agent's image tools, by the assistant's names. */
export const IMAGE_TOOLS = {
  save: "wordpress/wp-save-image",
  featured: "wordpress/wp-set-featured-image",
  replace: "wordpress/wp-replace-post-image",
} as const;

/** The MIME type of a chat image being dragged: its key in the drag registry, nothing else. */
export const DRAG_TYPE = "application/x-reinventwp-image";

/** Services' limits (CHATBOT:IMAGE_TOOLS): images per answer, images sent to retouch, and their size. */
export const MAX_MADE = 4;
export const MAX_RETOUCH = 4;
export const RETOUCH_EDGE = 2048;
/** Services takes up to 2.8 MB per image, but Vercel stops a whole request at 4.5 MB (base64 adds a third). */
export const RETOUCH_MAX_BYTES = 1_400_000;
/** Everything attached to one question (retouch images and screenshots), decoded. */
export const REQUEST_IMAGE_BYTES = 3_000_000;

/** An image the assistant made or retouched, as the chat shows it. */
export interface ChatImage {
  /** Stable within the chat, for the drag registry and React keys. */
  key: string;
  /** A data: URL (Services always answers base64). */
  src: string;
  /** "made" from a prompt, or "retouched" from one of the post's images (`before`). */
  kind: "made" | "retouched";
  title: string;
  alt: string;
  prompt?: string;
  /** The image it was retouched from: shown side by side with it. */
  before?: { id?: number; src: string; title?: string };
  /** Saved to the Media Library: the attachment (so it's saved once). */
  saved?: SavedImage;
  width?: number;
  height?: number;
  /** The image model and what the picture cost (Show timings). */
  model?: string;
  cost?: number;
  /** The question asked for new alt text: Replace gives the post the new image's alt instead of keeping the old one. */
  newAlt?: boolean;
  /** The post a retouch's picture came from, when the question named it ("in post 2202"): Replace works there. */
  postId?: number;
  /** After a reload: its picture is no longer kept in this browser (imageStore.ts); the chat shows a line instead. */
  lost?: boolean;
}

/** An attachment the save tool answered. */
export interface SavedImage {
  id: number;
  url: string;
  alt: string;
  title: string;
}

/** Why no image came: no Suite Pass, the month's images used up, images switched off, or the image service is down. */
export interface ImageLock {
  code: "suite_pass_required" | "image_quota_used" | "images_off" | "images_unavailable";
  message: string;
}

const LOCK_CODES: ImageLock["code"][] = ["suite_pass_required", "image_quota_used", "images_off", "images_unavailable"];

/** One of the post's images, sent to be retouched (`retouch_images`). */
export interface RetouchSource {
  id?: number;
  url: string;
  title: string;
  /** A data: URL, shrunk to RETOUCH_EDGE and RETOUCH_MAX_BYTES. */
  data: string;
}

/** An image in the open post (pageContext's `post.images`). */
export interface PostImage {
  id?: number;
  url: string;
  alt?: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** Only images: a data: URL of an image type, or (`https`) an https address. */
export function safeImageSrc(value: unknown, https = true): string {
  if (typeof value !== "string") return "";
  const src = value.trim();
  if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i.test(src)) return src;
  if (!https) return "";
  try {
    return new URL(src).protocol === "https:" ? src : "";
  } catch {
    return "";
  }
}

let counter = 0;

/**
 * The images in an answer's `data` (CHATBOT:IMAGE_TOOLS): `images: [{ data, mime, kind, title, alt, prompt, before,
 * width, height, model, cost_usd }]`, base64 only, at most MAX_MADE; and `image_lock: { code, message }`.
 * A retouch's before picture is the one the hub sent (`sent`, by attachment id or address); without it, the
 * site's own address when it's this page's origin.
 */
export function readImages(data: unknown, sent: RetouchSource[] = [], origin = ""): { images: ChatImage[]; lock?: ImageLock } {
  if (!isObject(data)) return { images: [] };
  const images: ChatImage[] = [];
  for (const item of Array.isArray(data.images) ? data.images.slice(0, MAX_MADE) : []) {
    if (!isObject(item) || typeof item.data !== "string") continue;
    const src = safeImageSrc(`data:${text(item.mime, 40)};base64,${item.data}`, false);
    if (!src) continue;
    const before = isObject(item.before) ? item.before : null;
    const beforeId = before && typeof before.id === "number" && before.id > 0 ? before.id : undefined;
    const beforeUrl = before ? text(before.url, 2000) : "";
    const source = before ? sent.find((one) => (beforeId && one.id === beforeId) || (beforeUrl && one.url === beforeUrl)) : undefined;
    const ownSite = beforeUrl && origin && beforeUrl.startsWith(`${origin}/`) ? beforeUrl : "";
    const beforeSrc = source?.data ?? (safeImageSrc(beforeUrl) || ownSite);
    const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);
    images.push({
      key: `image-${Date.now().toString(36)}-${(counter += 1)}`,
      src,
      kind: item.kind === "retouched" && beforeSrc ? "retouched" : "made",
      title: text(item.title, 120) || text(item.prompt, 60) || "Image",
      alt: text(item.alt, 300) || text(item.title, 300),
      ...(text(item.prompt, 2000) && { prompt: text(item.prompt, 2000) }),
      ...(before && beforeSrc && { before: { src: beforeSrc, ...(beforeId && { id: beforeId }), ...((text(before.title, 120) || source?.title) && { title: text(before.title, 120) || source?.title }) } }),
      ...(number(item.width) && { width: number(item.width) }),
      ...(number(item.height) && { height: number(item.height) }),
      ...(text(item.model, 120) && { model: text(item.model, 120) }),
      ...(typeof item.cost_usd === "number" && item.cost_usd >= 0 && { cost: item.cost_usd }),
    });
  }
  const raw = isObject(data.image_lock) ? data.image_lock : null;
  const code = raw && LOCK_CODES.includes(raw.code as ImageLock["code"]) ? (raw.code as ImageLock["code"]) : "suite_pass_required";
  const lock = raw ? { code, message: text(raw.message, 400) } : undefined;
  return { images, ...(lock && { lock }) };
}

/** Words that ask to change how existing pictures look. */
const RETOUCH_WORDS = /\b(retouch\w*|touch(?:ed|ing)? up|bright(?:en|er)\w*|dark(?:en|er)\w*|sharp(?:en|er)\w*|enhanc\w*|improv\w*|edit(?!or)\w*|fix\w*|clean(?:er|ed|ing)? up|stunning|prettier|nicer|better[- ]looking|colou?r\w*|contrast|saturat\w*|warmer|cooler|blur\w*|remove|recolou?r|restyle|make (?:it|them|the \w+) (?:look )?(?:more|less|brighter|darker|warmer|cooler|sharper))\b/i;
const IMAGE_WORDS = /\b(image|images|photo|photos|picture|pictures|pic|pics|header|featured|thumbnail|them|it)\b/i;
/**
 * A retouched copy named, not a retouch asked for (run 4, case 65: "replace the first image with the retouched one"
 * sent the post's image to retouch): "the retouched one", "a retouched copy", a quoted title ("Screenshot retouched").
 */
const NAMED_COPY = /["“”][^"“”]*["“”]|\b(?:the|a|an|that|this|those|these|my|your|its|new)\s+retouched\b|\bretouched\s+(?:ones?|cop(?:y|ies)|versions?|images?|photos?|pictures?|pics?|files?)\b/gi;
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/**
 * The post's images a question asks to retouch: none unless it asks to change how pictures look; those it names by
 * number ("the 2nd photo", "images 1 and 3", "the third one", "#2"), else the first ones, at most MAX_RETOUCH.
 */
/**
 * Whether a question asks to change how pictures look (both a retouch word and an image word). With images `picked`
 * from the Media Library the picture is already named, so "retouch this" is enough (run 4 re-test, case 59).
 */
export function asksRetouch(question: string, picked = false): boolean {
  const asked = question.replace(NAMED_COPY, " ");
  return RETOUCH_WORDS.test(asked) && (picked || IMAGE_WORDS.test(question));
}

export function retouchPick(question: string, images: PostImage[], fromLibrary = false): PostImage[] {
  if (!images.length || !asksRetouch(question, fromLibrary)) return [];
  const picked = new Set<number>();
  const words = question.toLowerCase();
  for (const match of words.matchAll(/(?:#|\b(?:image|photo|picture|pic|number|no\.?)\s*)(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)\b/g)) {
    picked.add(Number(match[1] ?? match[2]));
  }
  for (const match of words.matchAll(/\b(?:images|photos|pictures|pics)\s+((?:\d{1,2}\s*(?:,|and|&)?\s*)+)/g)) {
    for (const number of match[1].match(/\d{1,2}/g) ?? []) picked.add(Number(number));
  }
  ORDINALS.forEach((word, index) => {
    if (new RegExp(`\\b${word}\\b`).test(words)) picked.add(index + 1);
  });
  if (/\blast\b/.test(words)) picked.add(images.length);
  const chosen = [...picked].filter((number) => number >= 1 && number <= images.length).sort((a, b) => a - b).map((number) => images[number - 1]);
  return (chosen.length ? chosen : images).slice(0, MAX_RETOUCH);
}

/**
 * Which shrunk sources fit in one request with the screenshots already attached (`taken` bytes): in order, while the
 * total stays under REQUEST_IMAGE_BYTES. The rest are named, so the chat can say they weren't sent.
 */
export function retouchBudget<T extends { bytes: number; title: string }>(sources: T[], taken = 0): { sent: T[]; skipped: string[] } {
  const sent: T[] = [];
  const skipped: string[] = [];
  let total = taken;
  for (const source of sources) {
    if (source.bytes <= RETOUCH_MAX_BYTES && total + source.bytes <= REQUEST_IMAGE_BYTES) {
      sent.push(source);
      total += source.bytes;
    } else {
      skipped.push(source.title);
    }
  }
  return { sent, skipped };
}

/** The save tool's input for an image: its data (or https address), title and alt, attached to the open post. */
export function saveInput(image: ChatImage, postId?: number): Record<string, unknown> {
  const source = image.src.startsWith("data:") ? { data: image.src } : { url: image.src };
  return { ...source, title: image.title, alt: image.alt || image.title, ...(postId && postId > 0 && { post_id: postId }) };
}

/** The save tool's answer as a saved image, or null when it isn't one. */
export function readSaved(result: unknown): SavedImage | null {
  if (!isObject(result) || typeof result.id !== "number" || result.id <= 0 || typeof result.url !== "string") return null;
  return { id: result.id, url: result.url, alt: text(result.alt, 300), title: text(result.title, 200) };
}

/** What a chat image puts on a drag: the registry key under our own type, and its title as plain text. */
export function dragPayload(image: ChatImage): Record<string, string> {
  return { [DRAG_TYPE]: image.key, "text/plain": image.title };
}

/** Images that can be dragged now, by key (the drop handler looks the dragged one up here). */
const registry = new Map<string, ChatImage>();
export const dragRegistry = {
  /** Never forgets a save: a card drawn again (the panel collapsed and reopened) adds its image without one. */
  add(image: ChatImage) {
    const saved = image.saved ?? registry.get(image.key)?.saved;
    registry.set(image.key, { ...image, ...(saved && { saved }) });
  },
  get(key: string) {
    return registry.get(key);
  },
  /** The image after it was saved, so a second drop doesn't save it again. */
  update(key: string, saved: SavedImage) {
    const image = registry.get(key);
    if (image) registry.set(key, { ...image, saved });
  },
};

/** What an image card did: kept by image key outside the card, so collapsing and reopening the panel keeps it. */
export interface CardMemory {
  saved?: SavedImage;
  done: string[];
  undo: string;
  /** The journal id of the card's last change: its Undo runs in the chat (run 4, case 59). */
  changeId?: number;
  /** That change was undone. */
  undone?: boolean;
}

const cards = new Map<string, CardMemory>();
export const cardMemory = {
  get(key: string): CardMemory {
    const kept = cards.get(key);
    const saved = kept?.saved ?? registry.get(key)?.saved;
    return { done: kept?.done ?? (saved ? ["saved"] : []), undo: kept?.undo ?? "", ...(saved && { saved }), ...(kept?.changeId && { changeId: kept.changeId }), ...(kept?.undone && { undone: true }) };
  },
  set(key: string, memory: CardMemory) {
    const before = cards.get(key)?.saved;
    cards.set(key, memory);
    // Kept for a reload too (imageStore.ts), once per save.
    if (memory.saved && memory.saved.id !== before?.id) void keepSaved(key, memory.saved);
    if (memory.saved) dragRegistry.update(key, memory.saved);
  },
};

/** A question that asks for new alt text (or a new image description). */
export function asksNewAlt(question: string): boolean {
  return /\balt(?:[- ]?text|[- ]?tags?)?\b|\balternative text\b|\bimage descriptions?\b/i.test(question);
}

/** A block as the block editor's store gives it. */
interface EditorBlock {
  clientId: string;
  name: string;
  attributes: Record<string, unknown>;
  innerBlocks?: EditorBlock[];
}

/** The pieces of WordPress' editor stores the image actions use. */
interface EditorStores {
  getBlocks?: () => EditorBlock[];
  updateBlockAttributes?: (clientId: string, attributes: Record<string, unknown>) => void;
  getCurrentPostId?: () => unknown;
  getSelectedBlockClientId?: () => string | null;
  getBlockIndex?: (clientId: string) => number;
  getBlockRootClientId?: (clientId: string) => string | null;
  insertBlocks?: (blocks: unknown, index?: number, rootClientId?: string) => void;
  editPost?: (edits: Record<string, unknown>) => void;
}

/** A block editor page's `wp` pieces the image actions use. */
export interface EditorWin {
  wp?: {
    data?: { select?: (store: string) => EditorStores | undefined; dispatch?: (store: string) => EditorStores | undefined };
    blocks?: { createBlock?: (name: string, attributes: Record<string, unknown>) => unknown };
  };
  tinymce?: { get?: (id: string) => { insertContent?: (html: string) => void } | null };
}

/** The post open in an editor of this page: its id, and whether it's the block editor or the classic one. */
export function openEditor(win: EditorWin): { postId: number; kind: "block" | "classic" } | null {
  const editor = win.wp?.data?.select?.("core/editor");
  const id = editor?.getCurrentPostId?.();
  if (typeof id === "number" && id > 0 && typeof win.wp?.blocks?.createBlock === "function") return { postId: id, kind: "block" };
  const classic = win.tinymce?.get?.("content");
  const field = typeof document !== "undefined" ? (document.getElementById("post_ID") as HTMLInputElement | null) : null;
  const classicId = Number(field?.value ?? 0);
  return classic && classicId > 0 ? { postId: classicId, kind: "classic" } : null;
}

/** The image block's attributes for a saved image. */
export function imageBlock(saved: SavedImage): Record<string, unknown> {
  return { id: saved.id, url: saved.url, alt: saved.alt, sizeSlug: "full", linkDestination: "none" };
}

/** The classic editor's markup for a saved image. */
export function imageHtml(saved: SavedImage): string {
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<img src="${escape(saved.url)}" alt="${escape(saved.alt)}" class="size-full wp-image-${saved.id}" />`;
}

/**
 * Puts a saved image in the open post: in the block editor after the block `afterClientId` (or the selected block, or
 * at the end), in the classic editor at the cursor. Returns whether it went in.
 */
export function insertIntoEditor(win: EditorWin, saved: SavedImage, afterClientId?: string): boolean {
  const open = openEditor(win);
  if (open?.kind === "classic") {
    const classic = win.tinymce?.get?.("content");
    if (!classic?.insertContent) return false;
    classic.insertContent(imageHtml(saved));
    return true;
  }
  const select = win.wp?.data?.select?.("core/block-editor");
  const dispatch = win.wp?.data?.dispatch?.("core/block-editor");
  const block = win.wp?.blocks?.createBlock?.("core/image", imageBlock(saved));
  if (!select || !dispatch?.insertBlocks || !block) return false;
  const after = afterClientId || select.getSelectedBlockClientId?.() || "";
  if (after && select.getBlockIndex) {
    const root = select.getBlockRootClientId?.(after) ?? "";
    dispatch.insertBlocks(block, select.getBlockIndex(after) + 1, root || undefined);
  } else {
    dispatch.insertBlocks(block);
  }
  return true;
}

/** Sets the open block editor post's featured image (saved with the post, as if picked by hand). */
export function setFeaturedInEditor(win: EditorWin, saved: SavedImage): boolean {
  const open = openEditor(win);
  const dispatch = win.wp?.data?.dispatch?.("core/editor");
  if (open?.kind !== "block" || !dispatch?.editPost) return false;
  dispatch.editPost({ featured_media: saved.id });
  return true;
}

/** The block a drop landed on (its client id), from the element under the pointer. */
export function dropTarget(element: Element | null): string {
  const block = element?.closest?.("[data-block]");
  return block?.getAttribute("data-block") ?? "";
}

/** What saving gave: the attachment and where its Undo is, or the error. */
export interface SaveOutcome {
  saved?: SavedImage;
  undo?: string;
  /** The journal id of the change, for the in-chat Undo. */
  changeId?: number;
  error?: string;
  /** With `error`: the tool is switched off on the MCP page (REST `tool_off`); its name, for the link there. */
  toolOff?: string;
}

/** A tool's error as a SaveOutcome: switched off on the MCP page names the tool, so the card can link there. */
const failed = (outcome: { error?: string; toolOff?: true }, tool: string, fallback = ""): SaveOutcome => ({
  error: outcome.error || fallback,
  ...(outcome.toolOff && { toolOff: tool }),
});

/** The undo address and journal id a tool's outcome gave. */
const undoOf = (outcome: { result: unknown; undo?: string }) => {
  const changeId = changeIdOf(outcome.result);
  return { ...(outcome.undo && { undo: outcome.undo }), ...(changeId && { changeId }) };
};

/**
 * The post's images still to retouch: one that came back retouched isn't sent again in a later round of the same
 * question (run 4, case 59: after a failed replace the next round retouched the same photo a second time).
 */
export function notRetouched(sources: RetouchSource[], images: ChatImage[]): RetouchSource[] {
  const done = images.filter((image) => image.kind === "retouched" && image.before).map((image) => image.before!);
  return sources.filter((source) => !done.some((before) => (source.id !== undefined && before.id === source.id) || before.src === source.data || before.src === source.url));
}

/** Saves a chat image to the Media Library through AI Agent's save tool (the admin's click is the approval). */
export async function saveToLibrary(agent: BotAgentConfig, image: ChatImage, postId?: number): Promise<SaveOutcome> {
  // Saved once: by its card, an earlier drop, or before the card was drawn again.
  const already = image.saved ?? registry.get(image.key)?.saved ?? cards.get(image.key)?.saved;
  if (already) return { saved: already };
  const outcome = await runAgentTool(agent, { id: `save-${image.key}`, name: IMAGE_TOOLS.save, input: saveInput(image, postId) }, true);
  const saved = readSaved(outcome.result);
  if (!saved) return failed(outcome, IMAGE_TOOLS.save, "The image wasn't saved.");
  dragRegistry.update(image.key, saved);
  return { saved, ...undoOf(outcome) };
}

/** Sets a post's featured image through AI Agent's tool, for a post that isn't open in the block editor. */
export async function setFeaturedOnSite(agent: BotAgentConfig, postId: number, saved: SavedImage): Promise<SaveOutcome> {
  const outcome = await runAgentTool(agent, { id: `featured-${saved.id}`, name: IMAGE_TOOLS.featured, input: { id: postId, image_id: saved.id } }, true);
  return outcome.error ? failed(outcome, IMAGE_TOOLS.featured) : { saved, ...undoOf(outcome) };
}

/**
 * While a chat image is dragged: a drop on the post (the page, or the block editor's canvas frame) saves it first,
 * then puts the attachment after the block it landed on. Other drops are left to the editor. Returns the disarm.
 */
export function armDrop(win: Window & EditorWin, agent: BotAgentConfig, onDone: (outcome: SaveOutcome & { inserted?: boolean }) => void): () => void {
  const docs: Document[] = [win.document];
  for (const frame of Array.from(win.document.querySelectorAll<HTMLIFrameElement>('iframe[name="editor-canvas"], iframe.edit-site-visual-editor__editor-canvas'))) {
    try {
      if (frame.contentDocument) docs.push(frame.contentDocument);
    } catch {
      // Another origin's frame: not the editor.
    }
  }
  const ours = (event: DragEvent) => Boolean(event.dataTransfer && Array.from(event.dataTransfer.types).includes(DRAG_TYPE));
  const over = (event: DragEvent) => {
    if (!ours(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  };
  const drop = (event: DragEvent) => {
    if (!ours(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const image = dragRegistry.get(event.dataTransfer?.getData(DRAG_TYPE) ?? "");
    // The target may sit in the editor's frame, whose Element isn't this window's: tell an element by closest().
    const element = event.target && typeof (event.target as Element).closest === "function" ? (event.target as Element) : null;
    // A drop on the chat itself does nothing.
    if (!image || element?.closest("[data-rwpbot-panel], [data-rwpbot-answer]")) return;
    const target = dropTarget(element);
    void saveToLibrary(agent, image, openEditor(win)?.postId).then((outcome) => {
      onDone(outcome.saved ? { ...outcome, inserted: insertIntoEditor(win, outcome.saved, target) } : outcome);
    });
  };
  for (const doc of docs) {
    doc.addEventListener("dragover", over, true);
    doc.addEventListener("drop", drop, true);
  }
  return () => {
    for (const doc of docs) {
      doc.removeEventListener("dragover", over, true);
      doc.removeEventListener("drop", drop, true);
    }
  };
}

/** The classic editor keeps the featured image in a form field its Update button sends: it gets the new one too. */
export function setClassicFeaturedField(doc: Document, saved: SavedImage): void {
  const field = doc.getElementById("_thumbnail_id") as HTMLInputElement | null;
  if (field) field.value = String(saved.id);
}

/**
 * Swaps an image in the open block editor's blocks for a saved one (image, cover and media & text blocks with the old
 * attachment's id). The editor's own Undo takes it back, and the post's next save keeps it. Returns how many blocks.
 * The block keeps its alt text (it describes the same picture) unless `newAlt`, or it had none.
 */
export function replaceInEditor(win: EditorWin, oldId: number, saved: SavedImage, newAlt = false): number {
  const select = win.wp?.data?.select?.("core/block-editor");
  const dispatch = win.wp?.data?.dispatch?.("core/block-editor");
  if (!select?.getBlocks || !dispatch?.updateBlockAttributes) return 0;
  let count = 0;
  const walk = (blocks: EditorBlock[]) => {
    for (const block of blocks) {
      const attrs = block.attributes ?? {};
      if ((block.name === "core/image" || block.name === "core/cover") && attrs.id === oldId) {
        const keep = !newAlt && typeof attrs.alt === "string" && attrs.alt.trim() !== "";
        dispatch.updateBlockAttributes?.(block.clientId, { id: saved.id, url: saved.url, ...(block.name === "core/image" && !keep && { alt: saved.alt }) });
        count += 1;
      } else if (block.name === "core/media-text" && attrs.mediaId === oldId) {
        const keep = !newAlt && typeof attrs.mediaAlt === "string" && attrs.mediaAlt.trim() !== "";
        dispatch.updateBlockAttributes?.(block.clientId, { mediaId: saved.id, mediaUrl: saved.url, ...(!keep && { mediaAlt: saved.alt }) });
        count += 1;
      }
      if (block.innerBlocks?.length) walk(block.innerBlocks);
    }
  };
  walk(select.getBlocks());
  return count;
}

/** The replace tool's input: the post, the old image (its id), the new one. */
export function replaceInput(postId: number, oldId: number, saved: SavedImage): Record<string, unknown> {
  return { id: postId, from: String(oldId), to: saved.id };
}

/** Replaces an image in a post on the site (not open in the block editor), journaled with Undo. */
export async function replaceOnSite(agent: BotAgentConfig, postId: number, oldId: number, saved: SavedImage): Promise<SaveOutcome> {
  const outcome = await runAgentTool(agent, { id: `replace-${oldId}-${saved.id}`, name: IMAGE_TOOLS.replace, input: replaceInput(postId, oldId, saved) }, true);
  return outcome.error ? failed(outcome, IMAGE_TOOLS.replace) : { saved, ...undoOf(outcome) };
}
