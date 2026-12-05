/**
 * The assistant's reply as it is written (Services CHATBOT:STREAM, through AI Agent's bot/ask 1.1.0): Server-Sent
 * Events with the live stage, the answer's words, and at the end the same `{ status, data }` as the JSON reply.
 * A server that doesn't stream (an older AI Agent, a refused question) answers JSON, read as before.
 */

/** One event of the stream. */
export type AskStreamEvent =
  | { type: "stage"; stage: string }
  | { type: "answer"; delta: string }
  | { type: "reset" }
  | { type: "done"; body: unknown }
  | { type: "error"; body: { status: false; message?: string; code?: string; http_status?: number } };

/** What the chat does with the live events. */
export interface AskStreamHandlers {
  stage?: (stage: string) => void;
  delta?: (text: string) => void;
  reset?: () => void;
}

/** The reply, streamed or not: its HTTP status as the JSON path would have it, and the JSON body. */
export interface AskReply {
  ok: boolean;
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

/**
 * The complete events in `buffer` and what is left of it (an event not finished yet). Events end with a blank line;
 * each has an `event:` name and one `data:` JSON line. Unknown or broken events are skipped.
 */
export function parseEvents(buffer: string): { events: AskStreamEvent[]; rest: string } {
  const parts = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = parts.pop() ?? "";
  const events: AskStreamEvent[] = [];
  for (const part of parts) {
    let name = "message";
    const data: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    let value: unknown;
    try {
      value = data.length ? JSON.parse(data.join("\n")) : {};
    } catch {
      continue;
    }
    const object = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    if (name === "stage" && typeof object.stage === "string") events.push({ type: "stage", stage: object.stage });
    else if (name === "answer" && typeof object.delta === "string") events.push({ type: "answer", delta: object.delta });
    else if (name === "reset") events.push({ type: "reset" });
    else if (name === "done") events.push({ type: "done", body: value });
    else if (name === "error") events.push({ type: "error", body: object as { status: false } });
  }
  return { events, rest };
}

/** Whether a response is the event stream. */
export const isStream = (response: Response) => (response.headers.get("content-type") ?? "").toLowerCase().startsWith("text/event-stream");

/**
 * Reads bot/ask's reply: the stream, giving each stage and piece of the answer to `on` as it arrives, or JSON. Throws
 * when a stream ends without `done` or `error` (the connection was cut): the caller shows its usual error.
 */
export async function readAskReply(response: Response, on: AskStreamHandlers = {}): Promise<AskReply> {
  if (!isStream(response) || !response.body) {
    const body = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, body };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const parsed = parseEvents(done ? `${buffer}\n\n` : buffer);
    buffer = parsed.rest;
    for (const event of parsed.events) {
      if (event.type === "stage") on.stage?.(event.stage);
      else if (event.type === "answer") on.delta?.(event.delta);
      else if (event.type === "reset") on.reset?.();
      else if (event.type === "done") {
        reader.cancel().catch(() => undefined);
        return { ok: true, status: 200, body: event.body };
      } else {
        reader.cancel().catch(() => undefined);
        const status = Number(event.body.http_status) || 500;
        return { ok: false, status, body: event.body };
      }
    }
    if (done) throw new Error("stream ended");
  }
}

/** AI Agent's proxy: the connection to Services broke before `done` (bot-actions.php, rwpai_bot_ask_stream_error). */
export const ASK_CUT = "assistant_cut";

/** A reply that stopped before its answer: AI Agent's "the connection broke" event. */
export const isCutReply = (reply: AskReply) => !reply.ok && reply.body?.code === ASK_CUT;

/**
 * Sends the question and reads the reply, once more when the first reply stopped before `done` (Services restarted
 * mid-request, run 4 cases 23 and 68): the stream ended, the network failed, or AI Agent said the connection broke.
 * Safe because Services keeps nothing and tool calls only run after a complete reply. Only once, and never after
 * `done` or a real `error` (a refusal, the limit, a timeout). The words shown so far are cleared before the resend.
 */
export async function readAskReplyOnce(send: () => Promise<Response>, on: AskStreamHandlers = {}): Promise<AskReply> {
  try {
    const reply = await readAskReply(await send(), on);
    if (!isCutReply(reply)) return reply;
  } catch {
    // cut: sent again below
  }
  on.reset?.();
  return readAskReply(await send(), on);
}
