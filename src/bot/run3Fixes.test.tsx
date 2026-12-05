import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import strings from "../strings";
import { StepLines } from "./AgentSteps";
import { compactSteps, knownChanges, NOT_NOW_NOTE, runAgentLoop, stepLine, UNDO_LAST_TOOL, UNDO_TOOL, undoCardText, undoName } from "./agent";
import AnswerMarkdown, { cellText } from "./AnswerMarkdown";
import { stageText, WORKING_STAGES } from "./AssistantPanel";
import { asksNewAlt, asksRetouch, cardMemory, dragRegistry, replaceInEditor, retouchPick, saveToLibrary, type ChatImage, type EditorWin } from "./chatImages";
import { ImageCard } from "./ImageCard";
import { attachmentImage, contentImages, libraryImages, namedImages, restRoot, siteImagesFor, type RestGet } from "./siteImages";
import type { AgentStep, AgentTool } from "./types";

const agent = { tools: "/bot/tools", run: "http://site.test/wp-json/ai-agent/v1/bot/run", nonce: "n" };
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const image = (key: string, extra: Partial<ChatImage> = {}): ChatImage => ({ key, src: "data:image/png;base64,iVBORw0KGgo=", kind: "made", title: "Bakery at sunrise header", alt: "Fresh sourdough on a counter", ...extra });

afterEach(() => vi.unstubAllGlobals());

describe("case 57: an image card remembers its save after the panel collapses and reopens", () => {
  it("a card drawn again shows it saved, and Save stays off", () => {
    vi.stubGlobal("window", {});
    const made = image("k-57a");
    cardMemory.set(made.key, { saved: { id: 2205, url: "https://site.test/a.jpg", alt: made.alt, title: made.title }, done: ["saved"], undo: "" });
    // The panel reopened: a new card for the same message image (its ChatImage never had `saved`).
    const markup = renderToStaticMarkup(<ImageCard image={made} agent={agent} postId={12} onView={() => undefined} />);
    expect(text(markup)).toContain(strings.image_saved);
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>[^<]*Save to Media Library/);
  });

  it("drawing a card again never forgets a drop's save, and dragging a saved image reuses its attachment", async () => {
    const made = image("k-57b");
    dragRegistry.add(made);
    dragRegistry.update(made.key, { id: 2205, url: "https://site.test/a.jpg", alt: made.alt, title: made.title });
    dragRegistry.add(made); // the card mounted again, without `saved`
    expect(dragRegistry.get(made.key)?.saved?.id).toBe(2205);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await saveToLibrary(agent, made)).saved?.id).toBe(2205);
    expect(fetch).not.toHaveBeenCalled();
    expect(cardMemory.get(made.key)).toMatchObject({ saved: { id: 2205 }, done: ["saved"] });
  });
});

describe("case 58: Replace keeps the post's alt text", () => {
  const editor = (blocks: Array<{ clientId: string; name: string; attributes: Record<string, unknown> }>) => {
    const updates: Array<[string, Record<string, unknown>]> = [];
    const win: EditorWin = {
      wp: {
        data: {
          select: () => ({ getBlocks: () => blocks }),
          dispatch: () => ({ updateBlockAttributes: (id: string, attrs: Record<string, unknown>) => void updates.push([id, attrs]) }),
        },
      },
    };
    return { win, updates };
  };
  const saved = { id: 2209, url: "https://site.test/new.jpg", alt: "New alt from the retouch", title: "Retouched" };

  it("keeps the block's own alt; gives the new one only when asked or when there was none", () => {
    const blocks = [
      { clientId: "a", name: "core/image", attributes: { id: 2207, alt: "Our bakery counter" } },
      { clientId: "b", name: "core/media-text", attributes: { mediaId: 2207, mediaAlt: "Counter" } },
      { clientId: "c", name: "core/image", attributes: { id: 2207, alt: "" } },
    ];
    const kept = editor(blocks);
    expect(replaceInEditor(kept.win, 2207, saved)).toBe(3);
    expect(kept.updates).toEqual([
      ["a", { id: 2209, url: saved.url }],
      ["b", { mediaId: 2209, mediaUrl: saved.url }],
      ["c", { id: 2209, url: saved.url, alt: saved.alt }],
    ]);
    const asked = editor(blocks);
    replaceInEditor(asked.win, 2207, saved, true);
    expect(asked.updates[0][1]).toEqual({ id: 2209, url: saved.url, alt: saved.alt });
    expect(asked.updates[1][1]).toEqual({ mediaId: 2209, mediaUrl: saved.url, mediaAlt: saved.alt });
  });

  it("a question asks for new alt text only when it says so", () => {
    expect(asksNewAlt("retouch the images and write new alt text")).toBe(true);
    expect(asksNewAlt("retouch them and update the alt tags")).toBe(true);
    expect(asksNewAlt("retouch the images in this post so they look more stunning")).toBe(false);
    expect(asksNewAlt("make it alternative")).toBe(false);
  });
});

describe("cases 56/58: what the card and the live line say", () => {
  it("the card shows the image's title and its alt text", () => {
    vi.stubGlobal("window", {});
    const html = text(renderToStaticMarkup(<ImageCard image={image("k-56")} agent={agent} postId={12} onView={() => undefined} />));
    expect(html).toContain("Bakery at sunrise header");
    expect(html).toContain(strings.image_alt_line.replace("%s", "Fresh sourdough on a counter"));
  });

  it("a picture being made or retouched is named, also under words already written", () => {
    expect(stageText("image")).toBe(strings.ask_stage_image);
    expect(stageText("image", true)).toBe(strings.ask_stage_retouch);
    expect(WORKING_STAGES).toContain("image");
    expect(WORKING_STAGES).not.toContain("model");
  });
});

describe("case 59: the assistant finds a site image itself", () => {
  const html = '<!-- wp:paragraph --><p>Hi</p><!-- /wp:paragraph --><figure><img src="https://site.test/a.png" alt="Screenshot" class="wp-image-1741"/></figure><p><img class="size-full wp-image-2207" src="https://site.test/b.jpg?x=1&amp;y=2" alt="Bakery &quot;sunrise&quot;"></p><img src="data:image/png;base64,AAAA">';
  const site: Record<string, unknown> = {
    "wp/v2/posts/2202": { content: { raw: html }, featured_media: 0 },
    "wp/v2/posts/9": null,
    "wp/v2/pages/9": { content: { raw: "<p>No pictures</p>" }, featured_media: 2205 },
    "wp/v2/media/2205": { source_url: "https://site.test/header.jpg", mime_type: "image/jpeg", alt_text: "", title: { raw: "Header" } },
    "wp/v2/media/2207": { source_url: "https://site.test/b.jpg", mime_type: "image/jpeg", alt_text: "Bakery" },
    "wp/v2/media/77": { source_url: "https://site.test/file.pdf", mime_type: "application/pdf" },
  };
  const get: RestGet = async (path) => site[path] ?? null;

  it("reads a post or an attachment named by id; small numbers after image stay positions", () => {
    expect(namedImages("retouch the second photo in post 2202")).toEqual({ post: 2202, attachments: [] });
    expect(namedImages("retouch attachment 2207 and media #2205")).toEqual({ attachments: [2207, 2205] });
    expect(namedImages("brighten image id 2207")).toEqual({ attachments: [2207] });
    expect(namedImages("brighten image 2207")).toEqual({ attachments: [2207] });
    expect(namedImages("brighten image 2 on page #9")).toEqual({ post: 9, attachments: [] });
  });

  it("a post's content images in order, with ids and alt text", () => {
    expect(contentImages(html)).toEqual([
      { url: "https://site.test/a.png", id: 1741, alt: "Screenshot" },
      { url: "https://site.test/b.jpg?x=1&y=2", id: 2207, alt: 'Bakery "sunrise"' },
    ]);
  });

  it("from the Posts list: the second photo of post 2202 is the one sent", async () => {
    const question = "retouch the second photo in post 2202";
    const images = await siteImagesFor(question, get);
    expect(retouchPick(question, images ?? []).map((one) => one.id)).toEqual([2207]);
  });

  it("a page without pictures gives its featured image; attachments by id; never a non-image; nothing without a retouch", async () => {
    expect(await siteImagesFor("make the photos on page 9 brighter", get)).toEqual([{ id: 2205, url: "https://site.test/header.jpg", alt: "Header" }]);
    expect(await siteImagesFor("retouch image 2207", get)).toEqual([{ id: 2207, url: "https://site.test/b.jpg", alt: "Bakery" }]);
    expect(await attachmentImage(get, 77)).toBeNull();
    expect(await siteImagesFor("what is the title of post 2202?", get)).toBeNull();
    expect(asksRetouch("fix the title of post 2202")).toBe(false);
  });

  it("the Media Library picker lists images with a small size; the REST root comes from AI Agent's address", async () => {
    const list: RestGet = async (path, query) => {
      expect(path).toBe("wp/v2/media");
      expect(query).toContain("media_type=image");
      expect(query).toContain("search=bakery");
      return [{ id: 5, source_url: "https://site.test/big.jpg", title: { raw: "Bakery" }, alt_text: "Bread", media_details: { sizes: { medium: { source_url: "https://site.test/m.jpg" } } } }, { id: "x" }];
    };
    expect(await libraryImages(list, "bakery")).toEqual([{ id: 5, url: "https://site.test/big.jpg", thumb: "https://site.test/m.jpg", title: "Bakery", alt: "Bread" }]);
    expect(restRoot("http://site.test/wp-json/ai-agent/v1/bot/run")).toBe("http://site.test/wp-json/");
    expect(restRoot("http://site.test/?rest_route=/ai-agent/v1/bot/run")).toBe("http://site.test/?rest_route=/");
  });
});

describe("Bypass: Undo works in the chat, and the undo card says what it undoes", () => {
  const published: AgentStep = { id: "s1", name: "wordpress/wp-update-post", input: { id: 2199, status: "publish" }, result: { id: 2199, change_id: 25 }, auto: { text: "Published: QA bypass", url: "/wp-admin/admin.php?page=ai-agent&path=mcp" }, undo: "/wp-admin/admin.php?page=ai-agent&path=mcp" };

  it("a journaled change keeps its id on its line; one the journal can't undo doesn't", () => {
    expect(stepLine(published)).toMatchObject({ text: "Published: QA bypass", changeId: 25 });
    expect(stepLine({ ...published, result: { change_id: 26, undoable: false } }).changeId).toBeUndefined();
    expect(stepLine({ ...published, auto: undefined, undo: undefined }).changeId).toBeUndefined();
  });

  it("with the chat's Undo: a button that undoes in place; once undone it says so; without it, the MCP page link", () => {
    const view = stepLine(published);
    const here = renderToStaticMarkup(<StepLines steps={[view]} onUndo={async () => ""} />);
    expect(here).toContain('data-rwpbot-undo="25"');
    expect(here).not.toContain("href=");
    const done = renderToStaticMarkup(<StepLines steps={[{ ...view, undone: true }]} onUndo={async () => ""} />);
    expect(text(done)).toContain(strings.ask_agent_undone);
    expect(done).not.toContain("data-rwpbot-undo=");
    expect(renderToStaticMarkup(<StepLines steps={[view]} />)).toContain('href="/wp-admin/admin.php?page=ai-agent&amp;path=mcp"');
  });

  it("names the change: Undo: Publish \"QA bypass\"", () => {
    const known = knownChanges([{ steps: [stepLine(published)] }]);
    expect(undoCardText({ id: "u", name: UNDO_TOOL, input: { change_id: 25 } }, known)).toBe('Undo: Publish "QA bypass"');
    expect(undoCardText({ id: "u", name: UNDO_TOOL, input: { change_id: 31 } }, known)).toBe(strings.ask_agent_undo_card_unknown.replace("%s", "31"));
    expect(undoCardText({ id: "u", name: UNDO_LAST_TOOL, input: { count: 3 } }, known)).toBe("Undo the last 3 changes");
    expect(undoCardText({ id: "u", name: UNDO_LAST_TOOL, input: { count: 1 } }, known)).toBe("Undo the last change");
    expect(undoCardText({ id: "u", name: "wordpress/wp-update-post", input: {} }, known)).toBe("");
  });

  it("turns a done line into what undoing does", () => {
    expect(undoName("Changed the status of: QA bypass")).toBe('Change the status of "QA bypass"');
    expect(undoName("Created a draft post: QA bypass")).toBe('Create a draft post "QA bypass"');
    expect(undoName("Moved 3 files to trash")).toBe("Move 3 files to trash");
    expect(undoName("Unpublished: QA")).toBe('Unpublish "QA"');
  });
});

describe("case 45: a wide table in the narrow panel", () => {
  it("short cells stay on one line; sentences wrap between words; the table scrolls sideways", () => {
    const markup = renderToStaticMarkup(<AnswerMarkdown text={"| Table | Size | What |\n|---|---|---|\n| `wp_rwpmc_refs` | 3.1 MB | Media Cleanup's list of where every file is used on the site |"} />);
    expect(markup).toMatch(/<td class="rwpbot-cell-short"><code>wp_rwpmc_refs<\/code><\/td>/);
    expect(markup).toMatch(/<td class="rwpbot-cell-short">3.1 MB<\/td>/);
    expect(markup).toMatch(/<td>Media Cleanup/);
    expect(cellText(["a", 1, null])).toBe("a1");
  });
});

describe("case 49: a Not now on Turn it on is told with the card's own buttons", () => {
  const OFF: AgentTool = { name: "reinvent-tts/get-settings", label: "Get settings", description: "", input_schema: null, readonly: true, destructive: false, off: true };

  it("the model reads 'Not now' and 'Turn it on', never a plain decline", async () => {
    let round = 0;
    const sent: AgentStep[][] = [];
    const ask = vi.fn(async (steps: AgentStep[]) => {
      sent.push(compactSteps(steps));
      return round++ === 0 ? { tool_calls: [{ id: "c1", name: OFF.name, input: {} }] } : { answer: "OK." };
    });
    const outcome = await runAgentLoop({ tools: [OFF], ask, run: vi.fn(), approve: vi.fn(), turnOn: async () => null, onProgress: () => undefined });
    expect(outcome.steps[0]).toMatchObject({ declined: true, notNow: true });
    expect(sent[1][0]).toMatchObject({ name: OFF.name, result: null, error: NOT_NOW_NOTE });
    expect(sent[1][0]).not.toHaveProperty("declined");
    expect(NOT_NOW_NOTE).toContain('"Turn it on"');
    // A declined Approve card stays a decline.
    expect(compactSteps([{ id: "c2", name: "x/y", input: {}, result: null, declined: true }])[0]).toMatchObject({ declined: true });
  });
});
