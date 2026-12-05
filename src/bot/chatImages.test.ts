import { afterEach, describe, expect, it, vi } from "vitest";
import {
  armDrop,
  DRAG_TYPE,
  dragPayload,
  dragRegistry,
  dropTarget,
  IMAGE_TOOLS,
  imageHtml,
  insertIntoEditor,
  readImages,
  readSaved,
  replaceInEditor,
  replaceInput,
  retouchBudget,
  retouchPick,
  safeImageSrc,
  saveInput,
  saveToLibrary,
  setFeaturedInEditor,
  type ChatImage,
  type EditorWin,
} from "./chatImages";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const image = (extra: Partial<ChatImage> = {}): ChatImage => ({ key: "k1", src: PNG, kind: "made", title: "Summer header", alt: "A beach at noon", ...extra });
const saved = { id: 41, url: "https://site.test/wp-content/uploads/summer.png", alt: "A beach at noon", title: "Summer header" };

/** A block editor page: a post with three blocks, b2 selected. */
function blockEditor() {
  const inserted: unknown[][] = [];
  const edits: Array<Record<string, unknown>> = [];
  const win: EditorWin = {
    wp: {
      data: {
        select: (store) =>
          store === "core/editor"
            ? { getCurrentPostId: () => 12 }
            : { getSelectedBlockClientId: () => "b2", getBlockIndex: (id: string) => ["b1", "b2", "b3"].indexOf(id), getBlockRootClientId: () => "" },
        dispatch: (store) => (store === "core/editor" ? { editPost: (value) => edits.push(value) } : { insertBlocks: (...args) => inserted.push(args) }),
      },
      blocks: { createBlock: (name, attributes) => ({ name, attributes }) },
    },
  };
  return { win, inserted, edits };
}

afterEach(() => vi.unstubAllGlobals());

describe("readImages (CHATBOT:IMAGE_TOOLS)", () => {
  const sent = [{ id: 812, url: "http://localhost:8000/wp-content/uploads/bread.jpg", title: "Bread", data: "data:image/jpeg;base64,/9j/4AAQ" }];

  it("reads made and retouched images as data, the retouch's before from what the hub sent", () => {
    const { images, lock } = readImages(
      {
        images: [
          { data: "iVBORw0KGgo=", mime: "image/webp", kind: "made", title: "Summer header", alt: "A beach", prompt: "a beach at noon", width: 1344, height: 768, bytes: 682000, model: "recraft/recraft-v4.1-flash-v2", cost_usd: 0.007 },
          { data: "/9j/4AAQ", mime: "image/jpeg", kind: "retouched", title: "Bread (retouched)", alt: "Bread", before: { id: 812, url: sent[0].url, title: "Bread" } },
        ],
      },
      sent,
      "http://localhost:8000",
    );
    expect(images).toHaveLength(2);
    expect(images[0]).toMatchObject({ src: "data:image/webp;base64,iVBORw0KGgo=", kind: "made", title: "Summer header", width: 1344, height: 768, model: "recraft/recraft-v4.1-flash-v2", cost: 0.007 });
    expect(images[1]).toMatchObject({ kind: "retouched", before: { id: 812, src: sent[0].data, title: "Bread" } });
    expect(images[0].key).not.toBe(images[1].key);
    expect(lock).toBeUndefined();
  });

  it("without the sent picture, the before is this site's own address; another http site's isn't shown", () => {
    const item = (url: string) => ({ images: [{ data: "/9j/4AAQ", mime: "image/jpeg", kind: "retouched", before: { id: 9, url } }] });
    expect(readImages(item("http://localhost:8000/a.jpg"), [], "http://localhost:8000").images[0].before?.src).toBe("http://localhost:8000/a.jpg");
    expect(readImages(item("http://evil.test/a.jpg"), [], "http://localhost:8000").images[0].kind).toBe("made");
  });

  it("only base64 images, at most 4; URLs, SVG and other types are left out", () => {
    const one = { data: "iVBORw0KGgo=", mime: "image/png" };
    expect(readImages({ images: [one, one, one, one, one] }).images).toHaveLength(4);
    expect(readImages({ images: [{ url: "https://img.test/a.png" }, { data: "PHN2Zz4=", mime: "image/svg+xml" }, { data: "PGI+", mime: "text/html" }, "x", null] }).images).toEqual([]);
    expect(safeImageSrc("data:image/jpeg;base64,/9j/4AAQ")).toBe("data:image/jpeg;base64,/9j/4AAQ");
  });

  it("reads the lock with its code", () => {
    expect(readImages({ image_lock: { code: "image_quota_used", message: "This site's 50 images for this month are used up." } }).lock).toEqual({ code: "image_quota_used", message: "This site's 50 images for this month are used up." });
    expect(readImages({ image_lock: { code: "something_new", message: "No." } }).lock?.code).toBe("suite_pass_required");
  });
});

describe("retouch: which of the post's images go, and how many fit", () => {
  const post = [1, 2, 3, 4, 5, 6].map((n) => ({ id: 100 + n, url: `http://site.test/${n}.jpg` }));

  it("only when the question asks to change how pictures look", () => {
    expect(retouchPick("Make a header image for this post", post)).toEqual([]);
    expect(retouchPick("How many images does this post have?", post)).toEqual([]);
    expect(retouchPick("Retouch the images in this post so they look more stunning", post).map((image) => image.id)).toEqual([101, 102, 103, 104]);
  });

  it("the ones it names by number, ordinal or last", () => {
    expect(retouchPick("make the second photo brighter", post).map((image) => image.id)).toEqual([102]);
    expect(retouchPick("enhance images 1 and 3", post).map((image) => image.id)).toEqual([101, 103]);
    expect(retouchPick("sharpen the 5th picture and the last one", post).map((image) => image.id)).toEqual([105, 106]);
    expect(retouchPick("fix image #9", post).map((image) => image.id)).toEqual([101, 102, 103, 104]);
  });

  it("keeps the request under Vercel's limit with the screenshots, naming what didn't fit", () => {
    const sources = [
      { title: "A", bytes: 1_200_000 },
      { title: "B", bytes: 1_300_000 },
      { title: "C", bytes: 900_000 },
      { title: "D", bytes: Infinity },
    ];
    expect(retouchBudget(sources)).toEqual({ sent: [sources[0], sources[1]], skipped: ["C", "D"] });
    expect(retouchBudget(sources, 1_000_000).sent.map((source) => source.title)).toEqual(["A"]);
  });
});

describe("saving and the save tool's answer", () => {
  it("sends data or the https address, the title, the alt and the open post", () => {
    expect(saveInput(image(), 12)).toEqual({ data: PNG, title: "Summer header", alt: "A beach at noon", post_id: 12 });
    expect(saveInput(image({ alt: "" }))).toEqual({ data: PNG, title: "Summer header", alt: "Summer header" });
    expect(readSaved({ id: 41, url: saved.url, alt: "A beach at noon", title: "Summer header", width: 1024 })).toEqual(saved);
    expect(readSaved({ error: "no" })).toBeNull();
  });

  it("saves through AI Agent's tool as approved, once", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { ...saved, change_id: 9 }, undo: "https://site.test/wp-admin/admin.php?page=ai-agent&path=mcp" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const agent = { tools: "", run: "https://site.test/wp-json/ai-agent/v1/bot/run", nonce: "n" };
    dragRegistry.add(image());
    const first = await saveToLibrary(agent, image(), 12);
    expect(first.saved).toEqual(saved);
    expect(first.undo).toContain("path=mcp");
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).toMatchObject({ ability: IMAGE_TOOLS.save, approved: true, input: { data: PNG, post_id: 12 } });
    expect(dragRegistry.get("k1")?.saved).toEqual(saved);
    // Saved already: no second call.
    expect(await saveToLibrary(agent, { ...image(), saved }, 12)).toEqual({ saved });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("says why when AI Agent refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "tool_off", message: "This tool is switched off on the MCP page." }), { status: 409 })));
    const outcome = await saveToLibrary({ tools: "", run: "/run", nonce: "n" }, image({ key: "k2" }));
    expect(outcome.saved).toBeUndefined();
    expect(outcome.error).toContain("switched off");
    // Named, so the card links to the MCP page's Active tools.
    expect(outcome.toolOff).toBe(IMAGE_TOOLS.save);
  });
});

describe("the editor", () => {
  it("inserts an image block after the block it was dropped on, else after the selected one", () => {
    const { win, inserted } = blockEditor();
    expect(insertIntoEditor(win, saved, "b1")).toBe(true);
    expect(inserted[0]).toEqual([{ name: "core/image", attributes: { id: 41, url: saved.url, alt: "A beach at noon", sizeSlug: "full", linkDestination: "none" } }, 1, undefined]);
    insertIntoEditor(win, saved);
    expect(inserted[1][1]).toBe(2);
  });

  it("sets the featured image through the editor, so the post's next save keeps it", () => {
    const { win, edits } = blockEditor();
    expect(setFeaturedInEditor(win, saved)).toBe(true);
    expect(edits).toEqual([{ featured_media: 41 }]);
    expect(setFeaturedInEditor({}, saved)).toBe(false);
  });

  it("replace swaps the old image's blocks (image, cover, media & text, nested) and nothing else", () => {
    const updates: Array<[string, Record<string, unknown>]> = [];
    const blocks = [
      { clientId: "i1", name: "core/image", attributes: { id: 812, url: "old" } },
      { clientId: "g", name: "core/group", attributes: {}, innerBlocks: [{ clientId: "c1", name: "core/cover", attributes: { id: 812 } }, { clientId: "i2", name: "core/image", attributes: { id: 9 } }] },
      { clientId: "m1", name: "core/media-text", attributes: { mediaId: 812 } },
    ];
    const win: EditorWin = { wp: { data: { select: () => ({ getBlocks: () => blocks }), dispatch: () => ({ updateBlockAttributes: (id: string, attrs: Record<string, unknown>) => updates.push([id, attrs]) }) } } };
    expect(replaceInEditor(win, 812, saved)).toBe(3);
    expect(updates.map(([id]) => id)).toEqual(["i1", "c1", "m1"]);
    expect(updates[0][1]).toEqual({ id: 41, url: saved.url, alt: saved.alt });
    expect(updates[2][1]).toEqual({ mediaId: 41, mediaUrl: saved.url, mediaAlt: saved.alt });
    expect(replaceInput(12, 812, saved)).toEqual({ id: 12, from: "812", to: 41 });
  });

  it("the classic editor gets markup with the attachment's class, escaped", () => {
    expect(imageHtml({ ...saved, alt: 'A "beach" <b>' })).toBe(`<img src="${saved.url}" alt="A &quot;beach&quot; &lt;b>" class="size-full wp-image-41" />`);
  });

  it("finds the block a drop landed on", () => {
    const block = { getAttribute: (name: string) => (name === "data-block" ? "b3" : null) };
    expect(dropTarget({ closest: () => block } as unknown as Element)).toBe("b3");
    expect(dropTarget(null)).toBe("");
  });
});

describe("dragging into the post", () => {
  it("puts only the registry key and the title on the drag", () => {
    expect(dragPayload(image())).toEqual({ [DRAG_TYPE]: "k1", "text/plain": "Summer header" });
  });

  it("a drop of a chat image saves it, then inserts it after the block under the pointer; other drops pass", async () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const doc = {
      querySelectorAll: () => [],
      addEventListener: (type: string, fn: (event: unknown) => void) => (listeners[type] = fn),
      removeEventListener: (type: string) => delete listeners[type],
    };
    const { win: editorWin, inserted } = blockEditor();
    const win = { ...editorWin, document: doc } as unknown as Window & EditorWin;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, result: saved }), { status: 200 })));
    dragRegistry.add(image({ key: "k3" }));
    const done = vi.fn();
    const disarm = armDrop(win, { tools: "", run: "/run", nonce: "n" }, done);

    const blockEl = { getAttribute: () => "b1" };
    const event = (types: string[]) => ({
      dataTransfer: { types, getData: () => "k3", dropEffect: "" },
      target: { closest: (selector: string) => (selector === "[data-block]" ? blockEl : null) },
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    });
    const other = event(["Files"]);
    listeners.drop(other);
    expect(other.preventDefault).not.toHaveBeenCalled();

    const ours = event([DRAG_TYPE, "text/plain"]);
    listeners.dragover(ours);
    expect(ours.preventDefault).toHaveBeenCalled();
    listeners.drop(ours);
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    expect(done.mock.calls[0][0]).toMatchObject({ saved, inserted: true });
    expect(inserted).toHaveLength(1);
    disarm();
    expect(listeners.drop).toBeUndefined();
  });
});
