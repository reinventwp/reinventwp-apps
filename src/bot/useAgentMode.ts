import { useCallback, useEffect, useState } from "react";
import type { BotAgentConfig } from "./types";

/**
 * Manual: every change waits for Approve. Auto: routine changes run without asking (AI Agent decides which).
 * Bypass (AI Agent 1.1.0, only while the MCP page's Full access is on): every change runs without asking, except
 * what Undo can't undo, making anyone an Administrator, and past 50 changes for one question.
 */
export type AgentMode = "manual" | "auto" | "bypass";

const MODES: AgentMode[] = ["manual", "auto", "bypass"];

/** AI Agent's answer from `bot/mode`: the admin's choice, whether it can work now, why not, and whether Bypass is offered. */
export interface AgentModeState {
  mode: AgentMode;
  ready: boolean;
  note: string;
  /** Full access is on, so the Bypass card shows (older AI Agent: false). */
  bypass: boolean;
}

export interface AgentModeSetting {
  /** Null until AI Agent answered, or without an AI Agent that has modes. */
  state: AgentModeState | null;
  saving: boolean;
  error: boolean;
  /** Bypass also needs `confirmed`: the admin pressed the confirm dialog's button (AI Agent refuses it without). */
  change: (next: AgentMode, confirmed?: boolean) => void;
}

/** The mode from AI Agent's answer; null when it isn't one. */
export function readModeState(body: unknown): AgentModeState | null {
  if (!body || typeof body !== "object") return null;
  const value = body as Record<string, unknown>;
  if (!MODES.includes(value.mode as AgentMode)) return null;
  return {
    mode: value.mode as AgentMode,
    ready: value.ready === true,
    note: typeof value.note === "string" ? value.note.slice(0, 300) : "",
    bypass: value.bypass === true,
  };
}

/** The cards the settings show: Bypass only while Full access is on (or while it is still the stored choice). */
/** The menu's order (operator, 12-05): Auto, Manual, Bypass Permissions. */
const MENU_ORDER: AgentMode[] = ["auto", "manual", "bypass"];

export function modeOptions(state: AgentModeState | null): AgentMode[] {
  if (!state) return [];
  return MENU_ORDER.filter((mode) => mode !== "bypass" || state.bypass || state.mode === "bypass");
}

/** What `bot/mode` gets for a choice; null for Bypass without the confirm (nothing is sent). */
export function modeRequest(next: AgentMode, confirmed = false): { mode: AgentMode; confirm?: true } | null {
  if (next !== "bypass") return { mode: next };
  return confirmed ? { mode: next, confirm: true } : null;
}

/**
 * The "Changes to your site" setting: Manual, Auto or Bypass, kept by AI Agent for this admin (user meta), so only
 * the panel footer's mode control (ModeControl) changes it; nothing the model reads or writes can. Read while the
 * panel is open, again each time `dialogOpen` turns true, and saved on each choice.
 */
export default function useAgentMode(agent: BotAgentConfig | undefined, open: boolean, dialogOpen = false): AgentModeSetting {
  const url = agent?.mode;
  const nonce = agent?.nonce ?? "";
  const [state, setState] = useState<AgentModeState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open || !url) return undefined;
    let live = true;
    fetch(url, { credentials: "include", headers: { "X-WP-Nonce": nonce } })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (live) setState(readModeState(body));
      })
      .catch(() => {
        if (live) setState(null);
      });
    return () => {
      live = false;
    };
  }, [open, dialogOpen, url, nonce]);

  const change = useCallback(
    (next: AgentMode, confirmed = false) => {
      const body = modeRequest(next, confirmed);
      if (!url || saving || state?.mode === next || !body) return;
      setSaving(true);
      setError(false);
      fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-WP-Nonce": nonce },
        body: JSON.stringify(body),
      })
        .then(async (response) => {
          const saved = response.ok ? readModeState(await response.json()) : null;
          if (!saved) throw new Error(`HTTP ${response.status}`);
          setState(saved);
        })
        .catch((reason: unknown) => {
          console.error("Reinvent WP Assistant: saving the mode failed", reason);
          setError(true);
        })
        .finally(() => setSaving(false));
    },
    [url, nonce, saving, state?.mode],
  );

  return { state, saving, error, change };
}
