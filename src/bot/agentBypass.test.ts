import { describe, expect, it } from "vitest";
import strings from "../strings";
import { modeOptions, modeRequest, readModeState } from "./useAgentMode";

// Bypass (AI Agent 1.1.0): a mode, not a scope (operator, 12-05). Always offered, whatever the MCP page's Full access
// is; picked only through its own confirm.
describe("Bypass mode in the assistant", () => {
  it("reads Bypass", () => {
    expect(readModeState({ mode: "bypass", ready: true, note: "", bypass: true })).toEqual({ mode: "bypass", ready: true, note: "" });
    expect(readModeState({ mode: "bypass", ready: true, note: "" })).toEqual({ mode: "bypass", ready: true, note: "" });
  });

  it("always shows the Bypass card, whatever Full access is (operator, 12-05)", () => {
    // An older AI Agent sent bypass: false while Full access was off; the card shows anyway.
    expect(modeOptions(readModeState({ mode: "manual", ready: true, note: "", bypass: false }))).toEqual(["auto", "manual", "bypass"]);
    expect(modeOptions(readModeState({ mode: "auto", ready: true, note: "" }))).toEqual(["auto", "manual", "bypass"]);
    expect(modeOptions(readModeState({ mode: "bypass", ready: true, note: "", bypass: true }))).toEqual(["auto", "manual", "bypass"]);
    expect(modeOptions(null)).toEqual([]);
  });

  it("no longer tells the admin Bypass needs Full access", () => {
    expect(strings.ask_mode_options.bypass.help).not.toMatch(/Full access/);
    expect(JSON.stringify(strings)).not.toMatch(/Needs Full access/);
  });

  it("sends Bypass only with the confirm", () => {
    expect(modeRequest("bypass")).toBeNull();
    expect(modeRequest("bypass", true)).toEqual({ mode: "bypass", confirm: true });
    expect(modeRequest("manual")).toEqual({ mode: "manual" });
    expect(modeRequest("auto", true)).toEqual({ mode: "auto" });
  });

  it("names the three cases that still ask, in one line of the confirm", () => {
    const text = strings.ask_mode_bypass_still_asks;
    expect(text).toMatch(/can't be undone/);
    expect(text).toMatch(/Administrator/);
    expect(text).toMatch(/50 changes/);
  });
});
