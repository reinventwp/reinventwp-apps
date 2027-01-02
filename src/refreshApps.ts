import type { HubApp } from "./types";

/**
 * The list of apps out of the hub page's HTML (class-hub.php prints it as `window.reinventwpApps = {…};` on one line),
 * or null when it isn't there, e.g. on the sign-in page.
 */
export function readApps(html: string): HubApp[] | null {
  const json = /window\.reinventwpApps = (\{.*\});[ \t\r]*$/m.exec(html)?.[1];
  if (!json) return null;
  try {
    const { apps } = JSON.parse(json) as { apps?: unknown };
    return Array.isArray(apps) ? (apps as HubApp[]) : null;
  } catch {
    return null;
  }
}

/** Gets the newest list in the background from the page's own refresh link; null when it didn't work (the caller follows the link). */
export async function refreshApps(url: string): Promise<HubApp[] | null> {
  try {
    const response = await fetch(url, { credentials: "same-origin" });
    return response.ok ? readApps(await response.text()) : null;
  } catch {
    return null;
  }
}
