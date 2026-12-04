import { useCallback, useEffect, useState } from "react";
import type { BotAgentConfig } from "./types";

/** Manual: every change waits for Approve. Auto: routine changes run without asking (AI Agent decides which). */
export type AgentMode = "manual" | "auto";

/** AI Agent's answer from `bot/mode`: the admin's choice, whether Auto can work now, and why not. */
export interface AgentModeState {
  mode: AgentMode;
  ready: boolean;
  note: string;
}

export interface AgentModeSetting {
  /** Null until AI Agent answered, or without an AI Agent that has modes. */
  state: AgentModeState | null;
  saving: boolean;
  error: boolean;
  change: (next: AgentMode) => void;
}

/** The mode from AI Agent's answer; null when it isn't one. */
export function readModeState(body: unknown): AgentModeState | null {
  if (!body || typeof body !== "object") return null;
  const value = body as Record<string, unknown>;
  if (value.mode !== "manual" && value.mode !== "auto") return null;
  return { mode: value.mode, ready: value.ready === true, note: typeof value.note === "string" ? value.note.slice(0, 300) : "" };
}

/**
 * The "Changes to your site" setting: Manual or Auto, kept by AI Agent for this admin (user meta), so only this
 * dialog changes it; nothing the model reads or writes can. Read when the dialog opens, saved on each choice.
 */
export default function useAgentMode(agent: BotAgentConfig | undefined, open: boolean): AgentModeSetting {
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
  }, [open, url, nonce]);

  const change = useCallback(
    (next: AgentMode) => {
      if (!url || saving || state?.mode === next) return;
      setSaving(true);
      setError(false);
      fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-WP-Nonce": nonce },
        body: JSON.stringify({ mode: next }),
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
