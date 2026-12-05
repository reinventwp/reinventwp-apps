/**
 * Site images a question names, wherever it's asked (run 3, case 59: "retouch the second photo in post 2202" from the
 * Posts list asked the admin to "select the photo in the chat", which the chat couldn't). The hub finds them itself:
 * a post or page by id (its content's images in order, else its featured image), or attachments by id. And the Media
 * Library picker in the attach menu lists the site's images. All through this site's REST API with the admin's
 * login (AI Agent's nonce); Services never fetches the site's addresses (CHATBOT:IMAGE_TOOLS).
 */

import { asksRetouch, MAX_RETOUCH, type PostImage } from "./chatImages";

/** A GET on this site's REST API: the JSON body, or null. */
export type RestGet = (path: string, query?: string) => Promise<unknown>;

/** The REST API's root, taken from AI Agent's bot/run address (pretty links or ?rest_route=). */
export function restRoot(run: string): string {
  const at = run.indexOf("ai-agent/v1");
  return at > 0 ? run.slice(0, at) : "";
}

/** GETs on this site's REST API with the admin's login, through AI Agent's nonce. */
export function restGetter(agent: { run: string; nonce: string }): RestGet {
  const prefix = restRoot(agent.run);
  return async (path, query = "") => {
    if (!prefix) return null;
    const url = `${prefix}${path}${query ? (prefix.includes("?") ? "&" : "?") + query : ""}`;
    try {
      const response = await fetch(url, { credentials: "include", headers: { "X-WP-Nonce": agent.nonce } });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * What a question names: a post or page by id ("post 2202", "page #12", "article id 5"), and attachments by id
 * ("attachment 2207", "media 2207", "image id 2207", "photo #2207", or an image number of 3+ digits). Small numbers
 * after "image" stay positions ("image 2" is the second picture, retouchPick).
 */
export function namedImages(question: string): { post?: number; attachments: number[] } {
  const words = question.toLowerCase();
  const post = /\b(?:post|page|article)\s*(?:id\s*|no\.?\s*)?#?\s*(\d{1,9})\b/.exec(words);
  const attachments = new Set<number>();
  for (const match of words.matchAll(/\b(?:attachments?|media(?:\s+(?:item|file))?)\s*(?:id\s*)?#?\s*(\d{1,9})\b|\b(?:image|photo|picture|pic)\s*(?:id\s*#?\s*|#\s*)(\d{1,9})\b|\b(?:image|photo|picture|pic)\s+(\d{3,9})\b/g)) {
    attachments.add(Number(match[1] ?? match[2] ?? match[3]));
  }
  return { ...(post && { post: Number(post[1]) }), attachments: [...attachments].filter((id) => id > 0).slice(0, MAX_RETOUCH) };
}

/** The images in a post's content, in order: each <img> with its alt and attachment id (class wp-image-N). */
export function contentImages(html: string): PostImage[] {
  const images: PostImage[] = [];
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
    const src = attr("src");
    const url = src ? (src[2] ?? src[3] ?? "").replace(/&amp;/g, "&") : "";
    if (!url || url.startsWith("data:")) continue;
    const alt = attr("alt");
    const id = /\bwp-image-(\d+)\b/.exec(attr("class")?.[0] ?? "");
    const image: PostImage = { url, ...(id && { id: Number(id[1]) }), ...(alt && (alt[2] ?? alt[3]) && { alt: (alt[2] ?? alt[3] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&") }) };
    if (!images.some((seen) => (image.id && seen.id === image.id) || seen.url === image.url)) images.push(image);
  }
  return images;
}

/** One attachment as an image to send (its full-size address, alt text or title). */
export async function attachmentImage(get: RestGet, id: number): Promise<PostImage | null> {
  const media = await get(`wp/v2/media/${id}`, "context=edit");
  if (!isObject(media) || typeof media.source_url !== "string" || (typeof media.mime_type === "string" && !media.mime_type.startsWith("image/"))) return null;
  const title = isObject(media.title) ? (media.title.raw ?? media.title.rendered) : "";
  const alt = typeof media.alt_text === "string" && media.alt_text ? media.alt_text : typeof title === "string" ? title : "";
  return { id, url: media.source_url, ...(alt && { alt }) };
}

/**
 * The images a retouch question names, fetched from this site: the attachments it names, else the named post's (or
 * page's) content images, else its featured image. Null when it names none, or doesn't ask for a retouch.
 */
export async function siteImagesFor(question: string, get: RestGet): Promise<PostImage[] | null> {
  if (!asksRetouch(question)) return null;
  const named = namedImages(question);
  if (named.attachments.length) {
    const found = (await Promise.all(named.attachments.map((id) => attachmentImage(get, id)))).filter((image): image is PostImage => image !== null);
    return found.length ? found : null;
  }
  if (!named.post) return null;
  for (const base of ["posts", "pages"]) {
    const post = await get(`wp/v2/${base}/${named.post}`, "context=edit");
    if (!isObject(post)) continue;
    const content = isObject(post.content) && typeof post.content.raw === "string" ? post.content.raw : "";
    const images = contentImages(content);
    if (images.length) return images;
    const featured = typeof post.featured_media === "number" && post.featured_media > 0 ? await attachmentImage(get, post.featured_media) : null;
    return featured ? [featured] : null;
  }
  return null;
}

/** One image in the Media Library picker. */
export interface LibraryImage {
  id: number;
  url: string;
  /** A small size for the grid (falls back to the full one). */
  thumb: string;
  title: string;
  alt: string;
}

/** One page of the picker: a full page means there may be more (Show more asks for the next). */
export const LIBRARY_PAGE = 24;

/** The newest images in the Media Library (or those matching `search`), a page at a time, for the attach menu's picker. */
export async function libraryImages(get: RestGet, search = "", page = 1): Promise<LibraryImage[]> {
  const query = ["media_type=image", `per_page=${LIBRARY_PAGE}`, page > 1 && `page=${page}`, "orderby=date", "order=desc", "context=edit", search.trim() && `search=${encodeURIComponent(search.trim().slice(0, 80))}`].filter(Boolean).join("&");
  const list = await get("wp/v2/media", query);
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).flatMap((item) => {
    if (typeof item.id !== "number" || typeof item.source_url !== "string") return [];
    const sizes = isObject(item.media_details) && isObject(item.media_details.sizes) ? item.media_details.sizes : {};
    const small = [sizes.medium, sizes.thumbnail].find((size) => isObject(size) && typeof size.source_url === "string") as { source_url: string } | undefined;
    const title = isObject(item.title) ? String(item.title.raw ?? item.title.rendered ?? "") : "";
    return [{ id: item.id, url: item.source_url, thumb: small?.source_url ?? item.source_url, title: title || `Image ${item.id}`, alt: typeof item.alt_text === "string" ? item.alt_text : "" }];
  });
}
