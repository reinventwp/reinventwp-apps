import { describe, expect, it } from "vitest";
import strings from "../strings";
import { modeOptions, modeRequest, readModeState } from "./useAgentMode";

// Bypass (AI Agent 1.1.0): only with Full access on the MCP page, picked only through its own confirm.
describe("Bypass mode in the assistant", () => {
  it("reads Bypass and whether AI Agent offers it", () => {
    expect(readModeState({ mode: "bypass", ready: true, note: "", bypass: true })).toEqual({ mode: "bypass", ready: true, note: "", bypass: true });
    expect(readModeState({ mode: "manual", ready: true, note: "" })?.bypass).toBe(false);
    expect(readModeState({ mode: "manual", ready: true, note: "", bypass: "yes" })?.bypass).toBe(false);
  });

  it("shows the Bypass card only while Full access is on", () => {
    expect(modeOptions(readModeState({ mode: "manual", ready: true, note: "", bypass: false }))).toEqual(["auto", "manual"]);
    expect(modeOptions(readModeState({ mode: "auto", ready: true, note: "", bypass: true }))).toEqual(["auto", "manual", "bypass"]);
    // Still the stored choice (AI Agent turns it back to Manual when Full access goes off): the card stays, so it reads true.
    expect(modeOptions(readModeState({ mode: "bypass", ready: false, note: "Bypass needs Full access.", bypass: false }))).toEqual(["auto", "manual", "bypass"]);
    expect(modeOptions(null)).toEqual([]);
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
