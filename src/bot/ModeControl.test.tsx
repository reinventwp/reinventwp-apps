import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import strings from "../strings";
import ModeControl, { modeWaiting } from "./ModeControl";
import { readModeState, type AgentModeSetting } from "./useAgentMode";

const setting = (body: unknown): AgentModeSetting => ({ state: readModeState(body), saving: false, error: false, change: () => undefined });

describe("ModeControl: the mode in the panel footer", () => {
  it("shows the current mode as a button that opens the menu; nothing before AI Agent answered", () => {
    const markup = renderToStaticMarkup(<ModeControl mode={setting({ mode: "auto", ready: true, note: "" })} />);
    expect(markup).toContain(`aria-label="${strings.ask_mode_button.replace("%s", "Auto")}"`);
    expect(markup).toContain('aria-haspopup="menu"');
    expect(markup.replace(/<[^>]+>/g, " ")).toContain("Auto");
    expect(renderToStaticMarkup(<ModeControl mode={setting(null)} />)).toBe("");
  });

  it("not ready (Auto without Undo, Bypass without Full access) is flagged; Manual never is", () => {
    expect(modeWaiting(readModeState({ mode: "auto", ready: false, note: "Auto needs Undo." }))).toBe(true);
    expect(modeWaiting(readModeState({ mode: "bypass", ready: false, note: "Needs Full access.", bypass: false }))).toBe(true);
    expect(modeWaiting(readModeState({ mode: "auto", ready: true, note: "" }))).toBe(false);
    expect(modeWaiting(readModeState({ mode: "manual", ready: false, note: "" }))).toBe(false);
    expect(modeWaiting(null)).toBe(false);
  });

  it("lives in one place: the footer before the usage ring, not in the settings dialog or a header chip", () => {
    const panel = readFileSync(new URL("./AssistantPanel.tsx", import.meta.url), "utf8");
    const footer = panel.indexOf("<ModeControl mode={mode} />");
    expect(footer).toBeGreaterThan(-1);
    expect(footer).toBeLessThan(panel.indexOf("<UsageRing usage="));
    expect(panel).not.toContain("bypassChip");
    const dialog = readFileSync(new URL("./SettingsDialog.tsx", import.meta.url), "utf8");
    expect(dialog).not.toContain("ask_mode");
  });

  it("operator, 12-05: Auto, Manual, Bypass Permissions, all in plain colours", () => {
    expect(strings.ask_mode_options.bypass.label).toBe("Bypass Permissions");
    expect(strings.ask_mode_bypass_confirm_title).toBe("Turn on Bypass Permissions?");
    const markup = renderToStaticMarkup(<ModeControl mode={setting({ mode: "bypass", ready: false, note: "Needs Full access.", bypass: true })} />);
    expect(markup.replace(/<[^>]+>/g, " ")).toContain("Bypass Permissions");
    const source = readFileSync(new URL("./ModeControl.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/"warning\.|color="warning"|237, 108, 2/);
  });
});
