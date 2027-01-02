/**
 * Where this script was loaded from: the plugin's `public/hub/` folder, or the dev server. The film's pictures lie
 * beside it, so nothing is loaded from another website.
 */
const base = (() => {
  if (typeof document === "undefined") return "";
  const script = document.currentScript;
  return script instanceof HTMLScriptElement && script.src ? new URL(".", script.src).href : "";
})();

/** The address of a file that ships beside the script, such as `images/intro/house-after.webp`. */
export const asset = (file: string): string => base + file;
