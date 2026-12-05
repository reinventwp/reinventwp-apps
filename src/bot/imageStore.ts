/**
 * The images the assistant made, kept across a reload and in saved chats. They are base64 (megabytes): too big for
 * sessionStorage and for AI Agent's saved chats (512 KB a chat), so the chat keeps each image without its picture
 * (`lightImages`) and the picture goes to this browser's IndexedDB, by image key (`keepImages`). A reload or a chat
 * opened from history puts the pictures back (`restoreImages`); one no longer kept comes back as its Media Library
 * copy when it was saved, else `lost` (the chat says so in a line instead of the card).
 *
 * Nothing goes to the Media Library here: saving stays the admin's button.
 */

import type { ChatImage, SavedImage } from "./chatImages";

/** Images kept in this browser; the oldest go first. */
export const KEEP_IMAGES = 24;

const DB_NAME = "reinventwp_assistant_images";
const STORE = "images";

/** One kept picture: the image's data: URLs (and its retouch's before picture), and its Media Library copy. */
export interface KeptImage {
  key: string;
  src: string;
  beforeSrc?: string;
  saved?: SavedImage;
  at: number;
}

/** A chat image as storage keeps it: data: pictures left out (`src` ""), a saved one pointing at its Library copy. */
export function lightImage(image: ChatImage): ChatImage {
  const { lost: _lost, ...rest } = image;
  const src = image.src.startsWith("data:") ? "" : image.src;
  const before = image.before && { ...image.before, src: image.before.src.startsWith("data:") ? "" : image.before.src };
  return { ...rest, src, ...(before && { before }) };
}

/** Messages' made images as storage keeps them. */
export function lightImages<T extends { madeImages?: ChatImage[] }>(messages: T[]): T[] {
  return messages.map((message) => (message.madeImages?.length ? { ...message, madeImages: message.madeImages.map(lightImage) } : message));
}

/** Puts a light image's picture back from what was kept: the data: URL, else its Library copy, else `lost`. */
export function withPicture(image: ChatImage, kept: KeptImage | undefined): ChatImage {
  if (image.src) return image;
  const saved = image.saved ?? kept?.saved;
  const src = kept?.src || saved?.url || "";
  const beforeSrc = image.before && (image.before.src || kept?.beforeSrc || "");
  const before = image.before && beforeSrc ? { ...image.before, src: beforeSrc } : undefined;
  const { before: _before, ...rest } = image;
  if (!src) return { ...rest, ...(before && { before }), lost: true };
  return { ...rest, src, ...(saved && { saved }), ...(before && { before }), ...(!before && image.kind === "retouched" && { kind: "made" as const }) };
}

/** Which kept keys go when `incoming` new ones are added: the oldest past KEEP_IMAGES. */
export function overflow(kept: Array<Pick<KeptImage, "key" | "at">>, cap = KEEP_IMAGES): string[] {
  return [...kept].sort((a, b) => b.at - a.at).slice(cap).map((one) => one.key);
}

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

function all(db: IDBDatabase): Promise<KeptImage[]> {
  return new Promise((resolve) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as KeptImage[]) ?? []);
    request.onerror = () => resolve([]);
  });
}

/** Keeps newly made images' pictures, dropping the oldest past KEEP_IMAGES. Never throws. */
export async function keepImages(images: ChatImage[]): Promise<void> {
  const fresh = images.filter((image) => image.src.startsWith("data:"));
  if (!fresh.length) return;
  const db = await open();
  if (!db) return;
  try {
    const now = Date.now();
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    fresh.forEach((image, index) =>
      store.put({ key: image.key, src: image.src, at: now + index, ...(image.before?.src.startsWith("data:") && { beforeSrc: image.before.src }), ...(image.saved && { saved: image.saved }) } satisfies KeptImage),
    );
    await done(tx);
    const gone = overflow(await all(db));
    if (gone.length) {
      const trim = db.transaction(STORE, "readwrite");
      gone.forEach((key) => trim.objectStore(STORE).delete(key));
      await done(trim);
    }
  } catch {
    // Storage full or blocked: the image shows for this page view only.
  } finally {
    db.close();
  }
}

/** Notes an image's Media Library copy, so a reload shows it saved (and it comes back even once its picture went). */
export async function keepSaved(key: string, saved: SavedImage): Promise<void> {
  const db = await open();
  if (!db) return;
  try {
    const kept = await new Promise<KeptImage | undefined>((resolve) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result as KeptImage | undefined);
      request.onerror = () => resolve(undefined);
    });
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ ...(kept ?? { key, src: "", at: Date.now() }), saved } satisfies KeptImage);
    await done(tx);
  } catch {
    // nothing kept
  } finally {
    db.close();
  }
}

/** Messages with their light images' pictures put back from this browser (unchanged when none need it). */
export async function restoreImages<T extends { madeImages?: ChatImage[] }>(messages: T[]): Promise<T[]> {
  const keys = messages.flatMap((message) => (message.madeImages ?? []).filter((image) => !image.src && !image.lost).map((image) => image.key));
  if (!keys.length) return messages;
  const db = await open();
  let kept: KeptImage[] = [];
  if (db) {
    try {
      kept = await all(db);
    } catch {
      kept = [];
    } finally {
      db.close();
    }
  }
  const byKey = new Map(kept.map((one) => [one.key, one]));
  return messages.map((message) => (message.madeImages?.some((image) => !image.src && !image.lost) ? { ...message, madeImages: message.madeImages.map((image) => withPicture(image, byKey.get(image.key))) } : message));
}
