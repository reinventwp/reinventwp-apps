/** The "Show timings" debug setting (SettingsDialog), kept in this browser. */
export const TIMINGS_KEY = "reinventwp-assistant-timings";

/**
 * Whether this page runs on a development site (localhost, 127.0.0.1, ::1, *.localhost, *.local, *.test): only there
 * the "Show timings" debug setting is offered and its line shown; customers' sites never see it (operator, 12-05).
 */
export function isDevSite(hostname: string = typeof window === "undefined" ? "" : window.location.hostname): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || /\.(localhost|local|test)$/.test(host);
}

/** One model call inside a Services request (done.timing.model_calls). */
export interface ModelCallTiming {
  model: string;
  ms: number;
  /** Time to the first answer token; missing when the call streamed nothing. */
  ttft_ms?: number;
  /** Time to the first answer text sent on; missing on a tool round or when nothing streamed. */
  first_text_ms?: number;
  input_tokens: number;
  cache_read_tokens: number;
  output_tokens: number;
}

/** One Services request (a round of the agent loop), from the stream's `done` event. */
export interface RoundTiming {
  total_ms: number;
  docs_ms: number;
  model_ms: number;
  input_tokens: number;
  cache_read_tokens: number;
  output_tokens: number;
  model_calls: ModelCallTiming[];
}

/** What an answer took: the seconds the assistant took (question sent to answer shown, Approve waits left out) and every round. */
export interface AnswerTimings {
  seconds: number;
  rounds: RoundTiming[];
  /** Question sent to the first streamed word on screen; missing when nothing streamed. */
  firstWords?: number;
  /** Seconds the admin took on Approve and Turn it on cards: not the assistant's time. */
  approveWait?: number;
}

const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);

/** Services' done.timing, or null when the reply had none (the JSON path, older Services). */
export function readTiming(value: unknown): RoundTiming | null {
  if (!value || typeof value !== "object") return null;
  const timing = value as Record<string, unknown>;
  if (typeof timing.total_ms !== "number") return null;
  const calls = Array.isArray(timing.model_calls) ? timing.model_calls : [];
  return {
    total_ms: num(timing.total_ms),
    docs_ms: num(timing.docs_ms),
    model_ms: num(timing.model_ms),
    input_tokens: num(timing.input_tokens),
    cache_read_tokens: num(timing.cache_read_tokens),
    output_tokens: num(timing.output_tokens),
    model_calls: calls
      .filter((call): call is Record<string, unknown> => Boolean(call) && typeof call === "object")
      .map((call) => ({
        model: typeof call.model === "string" ? call.model : "",
        ms: num(call.ms),
        ...(typeof call.ttft_ms === "number" && { ttft_ms: num(call.ttft_ms) }),
        ...(typeof call.first_text_ms === "number" && { first_text_ms: num(call.first_text_ms) }),
        input_tokens: num(call.input_tokens),
        cache_read_tokens: num(call.cache_read_tokens),
        output_tokens: num(call.output_tokens),
      })),
  };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const tokens = (count: number) => (count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(count));

/**
 * The line under an answer: "7.9 s · first words 2.6 s · 2 rounds: 4.4 s, 3.2 s · first token 2.3 s, 2.7 s · first text 3.9 s ·
 * docs 0.4 s · 30.7k in (30.7k cached) · 234 out · site and network 0.3 s · Approve wait 6.0 s". "Site and
 * network" is the rest of the assistant's time: the site's tools, AI Agent and the connection.
 */
export function timingLine(timings: AnswerTimings): string {
  const { rounds } = timings;
  const parts = [seconds(timings.seconds * 1000)];
  if (timings.firstWords !== undefined) parts.push(`first words ${seconds(timings.firstWords * 1000)}`);
  if (rounds.length) {
    parts.push(`${rounds.length} ${rounds.length === 1 ? "round" : "rounds"}: ${rounds.map((round) => seconds(round.total_ms)).join(", ")}`);
    const firsts = rounds.flatMap((round) => round.model_calls.filter((call) => call.ttft_ms !== undefined).map((call) => seconds(call.ttft_ms ?? 0)));
    if (firsts.length) parts.push(`first token ${firsts.join(", ")}`);
    const texts = rounds.flatMap((round) => round.model_calls.filter((call) => call.first_text_ms !== undefined).map((call) => seconds(call.first_text_ms ?? 0)));
    if (texts.length) parts.push(`first text ${texts.join(", ")}`);
    const docs = rounds.reduce((sum, round) => sum + round.docs_ms, 0);
    if (docs) parts.push(`docs ${seconds(docs)}`);
    const input = rounds.reduce((sum, round) => sum + round.input_tokens, 0);
    const cached = rounds.reduce((sum, round) => sum + round.cache_read_tokens, 0);
    const output = rounds.reduce((sum, round) => sum + round.output_tokens, 0);
    parts.push(`${tokens(input)} in (${tokens(cached)} cached)`, `${tokens(output)} out`);
    const server = rounds.reduce((sum, round) => sum + round.total_ms, 0);
    const other = timings.seconds * 1000 - server;
    if (other >= 100) parts.push(`site and network ${seconds(other)}`);
  } else {
    parts.push("no server timings (not streamed)");
  }
  if (timings.approveWait) parts.push(`Approve wait ${seconds(timings.approveWait * 1000)}`);
  return parts.join(" · ");
}
