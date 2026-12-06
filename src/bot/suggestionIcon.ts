/**
 * The plugin icon on the bot's plugin card (task #1245): Services sends a full http(s) URL; anything else (missing,
 * relative, javascript:, protocol-relative) shows no icon, so the card looks as it did before icons.
 *
 * @example
 * suggestionIcon("https://reinventwp.com/images/plugins/ai-agent/icon-256x256.png"); // the same URL
 * suggestionIcon(undefined); // ""
 */
export function suggestionIcon(value: unknown): string {
  if (typeof value !== "string") return "";
  const url = value.trim();
  return /^https?:\/\/[^/\s]/i.test(url) ? url : "";
}
