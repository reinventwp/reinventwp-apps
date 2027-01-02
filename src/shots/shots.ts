/*
 * An app's screenshots from its WordPress.org page, for its card's carousel (Carousel.tsx).
 *
 * The browser itself asks api.wordpress.org for the list and loads the pictures from ps.w.org, without cookies and
 * without saying which page asked. Nothing goes to Reinvent WP.
 */

/**
 * True: a card under the pointer asks WordPress.org by itself, so its carousel can turn without a press (operator,
 * 2 Jan 2027). False: nothing is asked until the person presses Back or Next on that card, or slides it.
 *
 * OPEN before this ships inside a plugin: WordPress.org's plugin guideline 7 forbids contacting another server without
 * the person's consent and names pictures loaded from elsewhere. WordPress's own plugin screens load from these same
 * servers, so a reviewer may accept it with a line in the readme; nobody has confirmed that. The operator decides.
 */
export const AUTOMATIC = true;

export interface Shot {
  src: string;
  caption: string;
}

/** WordPress.org's own picture servers; any other address in an answer is dropped. */
const FROM_WPORG = /^https:\/\/(ps|s)\.w\.org\//;

/** Where WordPress.org lists one plugin's screenshots. */
export function infoUrl(slug: string): string {
  const query = new URLSearchParams({ action: "plugin_information", "request[slug]": slug });
  // Only the screenshots: the long texts stay out of the answer.
  for (const field of ["sections", "versions", "reviews", "contributors", "banners", "ratings", "tags"]) query.set(`request[fields][${field}]`, "0");
  query.set("request[fields][screenshots]", "1");
  return `https://api.wordpress.org/plugins/info/1.2/?${query}`;
}

/**
 * The screenshots in WordPress.org's answer, in their order (1, 2, 3 …). A plugin that is not there, or an answer in
 * another shape, gives none.
 *
 * @example
 * readShots({ screenshots: { "2": { src: "https://ps.w.org/x/assets/screenshot-2.png", caption: "B" }, "1": { src: "https://ps.w.org/x/assets/screenshot-1.png", caption: "A" } } })
 * // [{ src: ".../screenshot-1.png", caption: "A" }, { src: ".../screenshot-2.png", caption: "B" }]
 */
export function readShots(answer: unknown): Shot[] {
  const list = (answer as { screenshots?: unknown } | null)?.screenshots;
  if (!list || typeof list !== "object") return [];
  return Object.entries(list as Record<string, unknown>)
    .map(([key, value]) => ({ at: Number(key), shot: value as { src?: unknown; caption?: unknown } | null }))
    .filter(({ at, shot }) => Number.isFinite(at) && typeof shot?.src === "string" && FROM_WPORG.test(shot.src))
    .sort((a, b) => a.at - b.at)
    .map(({ shot }) => ({ src: shot?.src as string, caption: typeof shot?.caption === "string" ? plain(shot.caption) : "" }));
}

/** A caption as plain words: WordPress.org sends it as HTML. */
function plain(caption: string): string {
  return caption
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#8217;/g, "'")
    .trim();
}

const asked = new Map<string, Promise<Shot[]>>();

/** One question per app and page load. A failed question gives none, and may be asked again. */
export function loadShots(slug: string): Promise<Shot[]> {
  let answer = asked.get(slug);
  if (!answer) {
    answer = fetch(infoUrl(slug), { credentials: "omit", referrerPolicy: "no-referrer" })
      .then((response) => (response.ok ? response.json() : null))
      .then(readShots)
      .catch(() => {
        asked.delete(slug);
        return [];
      });
    asked.set(slug, answer);
  }
  return answer;
}
