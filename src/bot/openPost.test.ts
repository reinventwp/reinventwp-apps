import { afterEach, describe, expect, it, vi } from "vitest";
import strings from "../strings";
import { guardOpenPost, openPost, savedPostFetcher, touchesPost, type OpenPostWin, type SavedPost } from "./openPost";

afterEach(() => vi.unstubAllGlobals());

/** A block editor with post 12 open; records what the guard did to it. */
function blockEditor({ dirty = false, saved = "<!-- wp:paragraph --><p>New</p><!-- /wp:paragraph -->" } = {}) {
  const did: Array<[string, unknown[]]> = [];
  const win: OpenPostWin = {
    wp: {
      data: {
        select: (store) =>
          store === "core/editor"
            ? { getCurrentPostId: () => 12, getCurrentPostType: () => "post", isEditedPostDirty: () => dirty }
            : store === "core"
              ? { getEntityRecord: () => ({ content: { raw: saved } }) }
              : undefined,
        dispatch: (store) =>
          store === "core"
            ? { invalidateResolution: (...args: never[]) => void did.push(["invalidate", args]) }
            : store === "core/editor"
              ? { resetEditorBlocks: (...args: never[]) => void did.push(["reset", args]) }
              : undefined,
        resolveSelect: () => ({ getEntityRecord: (...args: never[]) => (did.push(["fetch", args]), Promise.resolve({})) }),
      },
      blocks: { parse: (content: string) => [{ name: "core/paragraph", content }] },
    },
  };
  return { win, did };
}

/** The classic editor's form, as plain objects. */
function classicEditor({ changed = false } = {}) {
  const fields: Record<string, { value: string }> = {
    post_ID: { value: "12" },
    post_type: { value: "page" },
    content: { value: "<p>Old</p>" },
    title: { value: "Old title" },
    _thumbnail_id: { value: "7" },
  };
  const visual = { html: "", dirty: true, isHidden: () => false, setContent: (html: string) => void (visual.html = html), setDirty: (dirty: boolean) => void (visual.dirty = dirty), isDirty: () => false };
  const win: OpenPostWin = {
    document: { getElementById: (id: string) => fields[id] ?? null } as unknown as Document,
    tinymce: { get: () => visual },
    switchEditors: { wpautop: (text: string) => `<p>${text}</p>` },
    wp: { autosave: { server: { postChanged: () => changed } } },
  };
  return { win, fields, visual };
}

const replace = { name: "wordpress/wp-replace-post-image", input: { id: 12, from: "812", to: 41 } };
const noFetch = async () => null;

describe("which calls change the open post", () => {
  it("post tools naming it, REST writes to its route, undo (maybe); never reads or other posts", () => {
    expect(touchesPost(replace, 12)).toBe("yes");
    expect(touchesPost({ name: "wordpress/wp-update-post", input: { id: "12", title: "x" } }, 12)).toBe("yes");
    expect(touchesPost({ name: "wordpress/wp-set-featured-image", input: { id: 12, image_id: 41 } }, 12)).toBe("yes");
    expect(touchesPost({ name: "wordpress/wp-update-page", input: { id: 13 } }, 12)).toBe("no");
    expect(touchesPost({ name: "wordpress/wp-get-post", input: { id: 12 } }, 12)).toBe("no");
    expect(touchesPost({ name: "wordpress/wp-save-image", input: { post_id: 12, data: "x" } }, 12)).toBe("no");
    expect(touchesPost({ name: "wordpress/wp-undo-change", input: { change_id: 5 } }, 12)).toBe("maybe");
    expect(touchesPost({ name: "wordpress/run-api-function", input: { route: "/wp/v2/posts/12", method: "POST" } }, 12)).toBe("yes");
    expect(touchesPost({ name: "wordpress/run-api-function", input: { route: "/wp/v2/books/12?x=1", method: "put" } }, 12)).toBe("yes");
    expect(touchesPost({ name: "wordpress/run-api-function", input: { route: "/wp/v2/posts/12" } }, 12)).toBe("no");
    expect(touchesPost({ name: "wordpress/run-api-function", input: { route: "/wp/v2/users/12", method: "POST" } }, 12)).toBe("no");
    expect(touchesPost({ name: "wordpress/run-api-function", input: { route: "/wp/v2/posts/120", method: "POST" } }, 12)).toBe("no");
  });

  it("finds the post open in the block or the classic editor", () => {
    expect(openPost(blockEditor().win)).toEqual({ id: 12, type: "post", kind: "block" });
    expect(openPost(classicEditor().win)).toEqual({ id: 12, type: "page", kind: "classic" });
    expect(openPost({})).toBeNull();
  });
});

describe("guardOpenPost: the editor never saves over the assistant's change", () => {
  it("block editor: runs the change, then reloads the post and resets the blocks without an undo level", async () => {
    const { win, did } = blockEditor();
    const run = vi.fn(async () => ({ result: { replaced: 1 }, undo: "/undo" }));
    // The model is told the editor already shows the change (run 3, cases 63-65: no "reload" advice).
    expect(await guardOpenPost(win, replace, run, noFetch)).toEqual({ result: { replaced: 1, editor: strings.ask_open_post_editor_updated }, undo: "/undo" });
    expect(run).toHaveBeenCalledOnce();
    expect(did.map(([what]) => what)).toEqual(["invalidate", "fetch", "reset"]);
    expect(did[0][1]).toEqual(["getEntityRecord", ["postType", "post", 12]]);
    expect(did[2][1]).toEqual([[{ name: "core/paragraph", content: "<!-- wp:paragraph --><p>New</p><!-- /wp:paragraph -->" }], { __unstableShouldCreateUndoLevel: false }]);
  });

  it("unsaved changes in the editor: nothing runs; a wait that ends the turn with the hub's answer (run 3, case 64)", async () => {
    const { win, did } = blockEditor({ dirty: true });
    const run = vi.fn(async (): Promise<{ result: unknown; error?: string }> => ({ result: "done" }));
    expect(await guardOpenPost(win, replace, run, noFetch)).toEqual({ result: null, error: strings.ask_open_post_unsaved, waiting: strings.ask_open_post_wait_answer });
    expect(run).not.toHaveBeenCalled();
    expect(did).toEqual([]);
    const classic = classicEditor({ changed: true });
    expect((await guardOpenPost(classic.win, { ...replace }, run, noFetch)).error).toBe(strings.ask_open_post_unsaved);
    expect(run).not.toHaveBeenCalled();
  });

  it("nothing reloads when nothing changed: a card to approve, an error, a check, another post, a read", async () => {
    const { win, did } = blockEditor();
    await guardOpenPost(win, replace, async () => ({ result: null, error: "Needs approval", approval: "Replace the image?" }), noFetch);
    await guardOpenPost(win, replace, async () => ({ result: null, error: "Failed" }), noFetch);
    await guardOpenPost(win, replace, async () => ({ result: null }), noFetch, true);
    await guardOpenPost(win, { name: "wordpress/wp-update-post", input: { id: 99 } }, async () => ({ result: 1 }), noFetch);
    await guardOpenPost(win, { name: "wordpress/wp-get-post", input: { id: 12 } }, async () => ({ result: 1 }), noFetch);
    expect(did).toEqual([]);
    const dirty = blockEditor({ dirty: true });
    const run = vi.fn(async () => ({ result: "x" }));
    await guardOpenPost(dirty.win, replace, run, noFetch, true);
    expect(run).toHaveBeenCalledOnce();
  });

  it("an undo may have put back the open post: it reloads after it too", async () => {
    const { win, did } = blockEditor();
    await guardOpenPost(win, { name: "wordpress/wp-undo-last", input: { count: 1 } }, async () => ({ result: { undone: 1 } }), noFetch);
    expect(did.map(([what]) => what)).toEqual(["invalidate", "fetch", "reset"]);
  });

  it("classic editor: content (both views), title and featured image take the saved values", async () => {
    const { win, fields, visual } = classicEditor();
    const saved: SavedPost = { title: { raw: "New title" }, content: { raw: "New text" }, featured_media: 0 };
    const fetchPost = vi.fn(async () => saved);
    await guardOpenPost(win, replace, async () => ({ result: 1 }), fetchPost);
    expect(fetchPost).toHaveBeenCalledWith({ id: 12, type: "page", kind: "classic" });
    expect(fields.content.value).toBe("New text");
    expect(visual.html).toBe("<p>New text</p>");
    expect(visual.dirty).toBe(false);
    expect(fields.title.value).toBe("New title");
    expect(fields._thumbnail_id.value).toBe("-1");
  });
});

describe("savedPostFetcher", () => {
  it("asks the REST API for the saved post with the run endpoint's nonce, pretty or rest_route links", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      urls.push(url);
      expect((init.headers as Record<string, string>)["X-WP-Nonce"]).toBe("n1");
      return { ok: true, json: async () => (url.includes("/types/") ? { rest_base: "books" } : { content: { raw: "x" } }) };
    });
    expect(await savedPostFetcher({ run: "http://site.test/wp-json/ai-agent/v1/bot/run", nonce: "n1" })({ id: 12, type: "post", kind: "classic" })).toEqual({ content: { raw: "x" } });
    await savedPostFetcher({ run: "http://site.test/?rest_route=/ai-agent/v1/bot/run", nonce: "n1" })({ id: 5, type: "book", kind: "classic" });
    expect(urls).toEqual([
      "http://site.test/wp-json/wp/v2/posts/12?context=edit",
      "http://site.test/?rest_route=/wp/v2/types/book",
      "http://site.test/?rest_route=/wp/v2/books/5&context=edit",
    ]);
  });
});
