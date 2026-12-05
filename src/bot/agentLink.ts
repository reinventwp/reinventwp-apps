import strings from "../strings";
import type { HubApp } from "../types";

/** AI Agent on WordPress.org. */
export const AGENT_PLUGIN_URL = "https://wordpress.org/plugins/ai-agent/";

/**
 * The link that gets AI Agent going on this site: activate it when it's installed, install it when it
 * isn't (both inside wp-admin), else its page on WordPress.org.
 */
export function agentLink(apps: HubApp[]): { href: string; label: string; external: boolean } {
  return agentStep(apps, false);
}

/**
 * The next step to have the Suite Pass confirmed through AI Agent: like agentLink, and when AI Agent is already
 * active (so no key is entered yet), its own page to enter the key.
 */
export function suitePassStep(apps: HubApp[]): { href: string; label: string; external: boolean } {
  return agentStep(apps, true);
}

function agentStep(apps: HubApp[], keyWhenActive: boolean): { href: string; label: string; external: boolean } {
  const agent = apps.find((app) => app.slug === "ai-agent");
  if (keyWhenActive && agent?.state === "active" && agent.open_url) return { href: agent.open_url, label: strings.ask_usage_enter_key, external: false };
  if (agent?.state === "inactive" && agent.activate_url) return { href: agent.activate_url, label: strings.ask_notice_activate_agent, external: false };
  if (agent?.state === "missing" && agent.install_url) return { href: agent.install_url, label: strings.ask_notice_install_agent, external: false };
  return { href: AGENT_PLUGIN_URL, label: strings.ask_notice_get_agent, external: true };
}

/** AI Agent's admin page (its React app routes by `path`). */
const AGENT_PAGE = "rwpai-settings";

/**
 * AI Agent › MCP for a tool switched off there (REST `tool_off`): this site's own wp-admin (read from the open page,
 * so a site in a sub-folder works), at step 3's "Active tools" tab with the tool searched (`tab`/`tool`, AI Agent's
 * admin app; an older build ignores them and still opens the MCP page). "" when the page isn't in wp-admin.
 */
export function mcpToolUrl(tool = "", here: { origin: string; pathname: string } = window.location): string {
  const at = here.pathname.indexOf("/wp-admin/");
  if (at < 0) return "";
  const admin = `${here.origin}${here.pathname.slice(0, at + "/wp-admin/".length)}`;
  return `${admin}admin.php?page=${AGENT_PAGE}&path=mcp&tab=tools${tool ? `&tool=${encodeURIComponent(tool)}` : ""}`;
}
