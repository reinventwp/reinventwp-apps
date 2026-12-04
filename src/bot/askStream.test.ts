import { describe, expect, it } from "vitest";
import { parseEvents, readAskReply } from "./askStream";

const stream = (chunks: string[], type = "text/event-stream; charset=utf-8") =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    }),
    { status: 200, headers: { "Content-Type": type } },
  );

describe("The streamed reply (speed plan item 1)", () => {
  it("splits events at blank lines and keeps an unfinished one", () => {
    const { events, rest } = parseEvents('event: stage\ndata: {"stage":"model"}\n\nevent: answer\ndata: {"delta":"Hi"}\n\nevent: ans');
    expect(events).toEqual([{ type: "stage", stage: "model" }, { type: "answer", delta: "Hi" }]);
    expect(rest).toBe("event: ans");
  });

  it("gives stages and words as they arrive, a piece split across chunks included, then today's JSON", async () => {
    const seen: string[] = [];
    const reply = await readAskReply(
      stream(['event: stage\ndata: {"stage":"model"}\n\nevent: answer\ndata: {"del', 'ta":"You have "}\n\nevent: reset\ndata: {}\n\n', 'event: answer\ndata: {"delta":"89 posts."}\n\nevent: done\ndata: {"status":true,"data":{"answer":"89 posts."}}\n\n']),
      { stage: (stage) => seen.push(`stage:${stage}`), delta: (text) => seen.push(text), reset: () => seen.push("reset") },
    );
    expect(seen).toEqual(["stage:model", "You have ", "reset", "89 posts."]);
    expect(reply).toEqual({ ok: true, status: 200, body: { status: true, data: { answer: "89 posts." } } });
  });

  it("keeps a refusal's status, reads JSON from servers that don't stream, and fails a cut stream", async () => {
    const refused = await readAskReply(stream(['event: error\ndata: {"status":false,"message":"Limit reached.","http_status":429}\n\n']));
    expect(refused).toMatchObject({ ok: false, status: 429, body: { message: "Limit reached." } });
    const json = await readAskReply(new Response('{"status":true,"data":{"answer":"Hi"}}', { status: 200, headers: { "Content-Type": "application/json" } }));
    expect(json).toEqual({ ok: true, status: 200, body: { status: true, data: { answer: "Hi" } } });
    await expect(readAskReply(stream(['event: answer\ndata: {"delta":"Hal"}\n\n']))).rejects.toThrow();
  });
});
