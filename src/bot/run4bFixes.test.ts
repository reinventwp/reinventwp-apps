import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readAskReplyOnce } from "./askStream";
import { asksRetouch, retouchPick } from "./chatImages";

const stream = (chunks: string[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
const DONE = 'event: done\ndata: {"status":true,"data":{"answer":"Done."}}\n\n';
const CUT = 'event: error\ndata: {"status":false,"code":"assistant_cut","message":"The connection broke.","http_status":502}\n\n';

/** A sender that answers the given replies in turn, counting the sends. */
const sender = (...replies: (() => Response)[]) => {
  const sent = { count: 0 };
  return { sent, send: async () => replies[sent.count++]() };
};

describe("run 4, cases 23 and 68: a reply cut before done is sent once more", () => {
  it("resends after a stream that just stops, and clears the words shown so far", async () => {
    const { sent, send } = sender(() => stream(['event: answer\ndata: {"delta":"Hal"}\n\n']), () => stream([DONE]));
    let resets = 0;
    const reply = await readAskReplyOnce(send, { reset: () => (resets += 1) });
    expect(sent.count).toBe(2);
    expect(resets).toBe(1);
    expect(reply.body.data.answer).toBe("Done.");
  });

  it("resends after AI Agent's assistant_cut event and after a network failure", async () => {
    const cut = sender(() => stream([CUT]), () => stream([DONE]));
    expect((await readAskReplyOnce(cut.send)).ok).toBe(true);
    expect(cut.sent.count).toBe(2);
    const net = { count: 0 };
    const reply = await readAskReplyOnce(async () => {
      net.count += 1;
      if (net.count === 1) throw new TypeError("Failed to fetch");
      return stream([DONE]);
    });
    expect(reply.ok).toBe(true);
    expect(net.count).toBe(2);
  });

  it("only once: a second cut is the answer", async () => {
    const twice = sender(() => stream([CUT]), () => stream([CUT]), () => stream([DONE]));
    const reply = await readAskReplyOnce(twice.send);
    expect(twice.sent.count).toBe(2);
    expect(reply.ok).toBe(false);
    const stops = sender(() => stream([]), () => stream([]), () => stream([DONE]));
    await expect(readAskReplyOnce(stops.send)).rejects.toThrow();
    expect(stops.sent.count).toBe(2);
  });

  it("never after done, a refusal or a timeout", async () => {
    const done = sender(() => stream([DONE]), () => stream([DONE]));
    await readAskReplyOnce(done.send);
    expect(done.sent.count).toBe(1);
    const limit = sender(() => stream(['event: error\ndata: {"status":false,"message":"Limit reached.","http_status":429}\n\n']), () => stream([DONE]));
    expect((await readAskReplyOnce(limit.send)).status).toBe(429);
    expect(limit.sent.count).toBe(1);
    const late = sender(() => stream(['event: error\ndata: {"status":false,"code":"assistant_timeout","message":"Too long.","http_status":504}\n\n']), () => stream([DONE]));
    expect((await readAskReplyOnce(late.send)).status).toBe(504);
    expect(late.sent.count).toBe(1);
  });

  it("the chat sends through it, and a second cut shows the usual line (with the steps-done wording)", () => {
    const hook = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(hook).toMatch(/readAskReplyOnce\(\(\) => fetch\(askUrl, init\)/);
    expect(hook).toMatch(/if \(isCutReply\(reply\)\) throw new Error\(errorText\);/);
  });
});

describe("run 4, case 65: a retouched copy named isn't a retouch asked for", () => {
  const post = [1, 2].map((id) => ({ id, url: `https://x.test/${id}.jpg`, title: `Image ${id}`, alt: "" }));

  it("replace with the retouched one, or a quoted title, sends nothing to retouch", () => {
    expect(asksRetouch("replace the first image in this post with the retouched one")).toBe(false);
    expect(asksRetouch('no, use the "Screenshot retouched" one for the first image')).toBe(false);
    expect(asksRetouch("put the retouched copy in place of image 2")).toBe(false);
    expect(asksRetouch("swap the image for the retouched version")).toBe(false);
    expect(retouchPick("replace the first image in this post with the retouched one", post as never)).toEqual([]);
  });

  it("the editor isn't an edit", () => {
    expect(asksRetouch("replace the image in the editor with the new one")).toBe(false);
  });

  it("a real retouch still asks", () => {
    expect(asksRetouch("retouch the first image")).toBe(true);
    expect(asksRetouch("edit the second photo so it's brighter")).toBe(true);
    expect(asksRetouch("get the header image retouched")).toBe(true);
    expect(asksRetouch('make the "Cat" picture warmer')).toBe(true);
  });
});
