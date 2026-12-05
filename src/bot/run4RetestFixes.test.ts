import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import strings from "../strings";
import { asksRetouch, retouchPick } from "./chatImages";
import { cardText, trashClick } from "./pageActions";
import { LIBRARY_PAGE, libraryImages } from "./siteImages";

/** A small stand-in element: tag, attributes, and the document its bulk select sits in. */
const element = (tag: string, attrs: Record<string, string> = {}, bulk?: string) =>
  ({
    tagName: tag.toUpperCase(),
    getAttribute: (name: string) => attrs[name] ?? null,
    ownerDocument: { getElementById: (id: string) => (bulk !== undefined && id.startsWith("bulk-action-selector") ? { value: bulk } : null) },
  }) as unknown as Element;

describe("run 4 re-test, cases 23 and 71: a move to the Trash can be restored", () => {
  it("bulk Apply set to trash, a trash link, Move to Trash", () => {
    expect(trashClick(element("input", { id: "doaction", type: "submit" }, "trash"), "Apply")).toBe(true);
    expect(trashClick(element("input", { id: "doaction2", type: "submit" }, "trash"), "Apply")).toBe(true);
    expect(trashClick(element("a", { href: "post.php?post=5&action=trash&_wpnonce=x", class: "submitdelete" }), "Trash")).toBe(true);
    expect(trashClick(element("button", { type: "button" }), "Move to trash")).toBe(true);
  });

  it("deleting for good, emptying the Trash or spam stay final", () => {
    expect(trashClick(element("input", { id: "doaction", type: "submit" }, "delete"), "Apply")).toBe(false);
    expect(trashClick(element("input", { id: "doaction", type: "submit" }, "spam"), "Apply")).toBe(false);
    expect(trashClick(element("a", { href: "post.php?post=5&action=delete&_wpnonce=x" }), "Delete Permanently")).toBe(false);
    expect(trashClick(element("input", { type: "submit", name: "delete_all" }), "Empty Trash")).toBe(false);
    expect(trashClick(null, "Trash")).toBe(false);
  });

  it("the Apply card says it can be restored; Delete Permanently still says it can't be undone", () => {
    const apply = { element: element("input", { id: "doaction", type: "submit" }, "trash"), control: { kind: "button" as const, label: "Apply" } };
    const text = cardText("page/click", {}, apply as never, "final", "Posts › All Posts");
    expect(text).toBe(`Click "Apply" on Posts › All Posts? ${strings.page_card_trash}`);
    expect(text).not.toContain(strings.page_card_final);
    const gone = { element: element("a", { href: "post.php?post=5&action=delete" }), control: { kind: "link" as const, label: "Delete Permanently" } };
    expect(cardText("page/click", {}, gone as never, "final", "Posts › Trash")).toContain(strings.page_card_final);
  });
});

describe("run 4 re-test, case 59: a picked library image reaches the retouch", () => {
  const picked = [{ id: 1741, url: "https://site.test/shot.png", alt: "screenshot" }];

  it('"retouch this" with a picked image asks; without a pick it still needs an image word', () => {
    expect(asksRetouch("retouch this", true)).toBe(true);
    expect(asksRetouch("make it brighter", true)).toBe(true);
    expect(retouchPick("retouch this", picked, true)).toEqual(picked);
    expect(asksRetouch("retouch this")).toBe(false);
    expect(asksRetouch("what is this?", true)).toBe(false);
    expect(asksRetouch("replace the first image with the retouched one", true)).toBe(false);
  });

  it("the chat sends picks to retouch on the looser check", () => {
    const hook = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(hook).toMatch(/const fromLibrary = picked\.length > 0 && asksRetouch\(question, true\);/);
    expect(hook).toMatch(/retouchSources\(question, retouchFrom, screenshotBytes, fromLibrary\)/);
  });
});

describe("run 4 re-test, case 59: the picker reaches the whole library", () => {
  it("asks for the next page", async () => {
    const asked: string[] = [];
    const get = async (_path: string, query: string) => {
      asked.push(query);
      return [];
    };
    await libraryImages(get as never, "", 1);
    await libraryImages(get as never, "cat", 3);
    expect(asked[0]).toContain(`per_page=${LIBRARY_PAGE}`);
    expect(asked[0]).not.toContain("page=1&");
    expect(asked[1]).toContain("page=3");
    expect(asked[1]).toContain("search=cat");
  });

  it("shows Show more after a full page", () => {
    const picker = readFileSync(new URL("./MediaPicker.tsx", import.meta.url), "utf8");
    expect(picker).toMatch(/setMore\(found\.length >= LIBRARY_PAGE\)/);
    expect(picker).toMatch(/data-rwpbot-library-more/);
  });
});
