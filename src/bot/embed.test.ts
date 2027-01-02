import { beforeAll, describe, expect, it, vi } from "vitest";
import { embedStore, installEmbedApi, readWelcome } from "./embed";

beforeAll(() => {
  // A bare window: the API is published on it and announces itself with an event.
  vi.stubGlobal("window", Object.assign(new EventTarget(), {}));
  installEmbedApi();
});

describe("embed API for host pages", () => {
  it("opens the floating chat with a page's question only while the assistant can be opened", () => {
    const api = window.reinventwpBotApi!;
    const asked: string[] = [];
    // No chat yet (bot.js is still starting, or the assistant is hidden on this page).
    expect(api.canAsk()).toBe(false);
    expect(api.ask("Why is there no sound?")).toBe(false);
    const stop = embedStore.onAsk((question) => asked.push(question));
    // The chat listens, but the assistant can't be opened here (off for this page, or the service is down).
    expect(api.canAsk()).toBe(false);
    expect(api.ask("Why is there no sound?")).toBe(false);
    embedStore.setAskable(true);
    expect(api.canAsk()).toBe(true);
    expect(api.ask("  Why is there no sound?  ")).toBe(true);
    // No question: the chat opens with an empty field.
    expect(api.ask()).toBe(true);
    expect(api.ask("x".repeat(5000))).toBe(true);
    expect(asked[0]).toBe("Why is there no sound?");
    expect(asked[1]).toBe("");
    expect(asked[2]).toHaveLength(2000);
    stop();
    embedStore.setAskable(false);
    expect(api.canAsk()).toBe(false);
  });

  it("hands a conversation loaded before the chat subscribed to it, and a read-only host only while mounted", () => {
    const api = window.reinventwpBotApi!;
    const host = {} as HTMLElement;
    const unmount = api.mount(host, { readOnly: true });
    expect(embedStore.readOnly()).toBe(true);
    // bot.js published the API, but the chat hasn't subscribed yet.
    api.load([{ role: "user", content: "hi" }]);
    const seen: unknown[][] = [];
    const stop = embedStore.onLoad((messages) => seen.push(messages));
    expect(seen).toEqual([[{ role: "user", content: "hi" }]]);
    api.load([{ role: "user", content: "next" }]);
    expect(seen).toHaveLength(2);
    stop();
    unmount();
    expect(embedStore.readOnly()).toBe(false);
    // After the host leaves, a new subscriber gets nothing old.
    const late: unknown[][] = [];
    embedStore.onLoad((messages) => late.push(messages))();
    expect(late).toEqual([]);
  });

  it("waits behind Start only while such a host is mounted, and an inline spot gives the floating assistant back", () => {
    const api = window.reinventwpBotApi!;
    const spot = {} as HTMLElement;
    const unmount = api.mount(spot, { waitForStart: true, inline: true });
    expect(embedStore.host()).toBe(spot);
    expect(embedStore.hosted()).toBe(true);
    expect(embedStore.waitForStart()).toBe(true);
    expect(embedStore.inline()).toBe(true);
    unmount();
    expect(embedStore.host()).toBeNull();
    expect(embedStore.waitForStart()).toBe(false);
    // The spot scrolled away: the page is a normal page again.
    expect(embedStore.hosted()).toBe(false);
    expect(embedStore.inline()).toBe(false);

    // A host app (AI Agent's admin) keeps the floating assistant away for good.
    const app = {} as HTMLElement;
    api.mount(app)();
    expect(embedStore.hosted()).toBe(true);
  });
});

describe("readWelcome", () => {
  it("keeps a host's picture and greeting, and nothing else", () => {
    expect(readWelcome({ picture: "https://example.com/hub/images/a.webp", greeting: "  Good afternoon, Anna.  ", extra: 1 })).toEqual({
      picture: "https://example.com/hub/images/a.webp",
      greeting: "Good afternoon, Anna.",
    });
  });

  it("drops what isn't text, cuts a long greeting, and gives null for no welcome", () => {
    expect(readWelcome({ picture: 5, greeting: "" })).toEqual({});
    expect(readWelcome({ greeting: "a".repeat(200) })?.greeting).toHaveLength(80);
    expect(readWelcome(undefined)).toBeNull();
  });
});
