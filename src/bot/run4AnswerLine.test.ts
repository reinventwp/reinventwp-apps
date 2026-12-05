import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answerLine, changesFor, finishedLine, keepPutBack, type PendingAction } from "./pageActions";

const click = (extra: Partial<PendingAction> = {}): PendingAction => ({ stepId: "s1", kind: "click", label: "Apply", save: true, at: 0, ...extra });

describe("run 4 re-test, cases 23 and 68: the answer after a page-loading click says what happened", () => {
  it("a bulk trash names the post and where to restore it, with the page's notice", () => {
    const pending = click({ trash: true, changes: [{ label: "Select QA draft renamed", checked: true }, { label: "Select bulk action", to: "Move to Trash" }] });
    expect(answerLine(pending, "Posts › All Posts", ["1 post moved to the Trash. Undo"])).toBe(
      '"QA draft renamed" is in the Trash now. You can restore it from the Trash link above the list. The page says: "1 post moved to the Trash. Undo"',
    );
    expect(answerLine(click({ trash: true, label: "Trash" }), "Posts › All Posts", ["1 post moved to the Trash. Undo"])).toMatch(/^It's in the Trash now\./);
  });

  it("a save names what it saved, after the page's own words", () => {
    const pending = click({ label: "Save Changes", changes: [{ label: "Tagline", to: "QA tagline" }, { label: "Anyone can register", checked: true }] });
    expect(answerLine(pending, "Settings › General", ["Settings saved."])).toBe('Settings saved: "Tagline" is now "QA tagline", "Anyone can register" is ticked. To change it back, set it again on this page.');
    expect(answerLine(click({ label: "Save Changes", changes: [{ label: "Tagline", to: "" }] }), "Settings › General", ["Settings saved."])).toContain('"Tagline" is now empty');
  });

  it("the step line stands when the page doesn't say it worked, has nothing to name, or was an open", () => {
    const pending = click({ label: "Save Changes", changes: [{ label: "Tagline", to: "QA tagline" }] });
    for (const notices of [[], ["Error: the tagline is too long."], ["Some notice about a plugin."]]) {
      expect(answerLine(pending, "Settings › General", notices)).toBe(finishedLine(pending, "Settings › General", notices));
    }
    const bare = click({ label: "Save Changes" });
    expect(answerLine(bare, "Settings › General", ["Settings saved."])).toBe(finishedLine(bare, "Settings › General", ["Settings saved."]));
    const open: PendingAction = { stepId: "s2", kind: "open", label: "Settings › Reading", save: false, at: 0 };
    expect(answerLine(open, "Settings › Reading", [])).toBe("Opened Settings › Reading");
  });

  it("the click takes the fills and ticks of its own form that weren't put back", () => {
    const inForm = { isConnected: true } as unknown as Element;
    const elsewhere = { isConnected: true } as unknown as Element;
    const form = { contains: (element: Element) => element === inForm };
    keepPutBack("a1", { element: inForm, kind: "value", before: "Old", label: "Tagline", after: "QA tagline" });
    keepPutBack("a2", { element: elsewhere, kind: "checked", before: false, label: "Other form box", after: true });
    const button = { form, closest: () => null } as unknown as Element;
    expect(changesFor(button)).toEqual([{ label: "Tagline", to: "QA tagline" }]);
  });

  it("the chat writes the answer line, the step keeps its own", () => {
    const hook = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(hook).toMatch(/const answer = answerLine\(pending, page, notices\);/);
    expect(hook).toMatch(/content: answer, steps: message\.steps\.map\(\(step\) => \(step\.id === pending\.stepId \? \{ \.\.\.step, text: line/);
  });
});

describe("run 4 re-test follow-up: trash and picked-image wording", () => {
  it("a row's own Trash link names the post; the step says it can be restored, not 'no undo'", () => {
    const pending = click({ trash: true, label: "Move “QA hub trash check” to the Trash" });
    expect(answerLine(pending, "Posts › All Posts", ["1 post moved to the Trash. Undo"])).toMatch(/^"QA hub trash check" is in the Trash now\./);
    const step = finishedLine(pending, "Posts › All Posts", ["1 post moved to the Trash. Undo"]);
    expect(step).toContain("WordPress keeps it in the Trash, where you can restore it.");
    expect(step).not.toContain("Undo isn't available");
    expect(finishedLine(click({ label: "Save Changes" }), "Settings › General", ["Settings saved."])).toContain("Undo isn't available");
  });

  it("a library pick's bubble doesn't call it one of the post's images", () => {
    const panel = readFileSync(new URL("./AssistantPanel.tsx", import.meta.url), "utf8");
    expect(panel).toMatch(/message\.retouch\.picked \?/);
    const hook = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(hook).toMatch(/\.\.\.\(fromLibrary && \{ picked: true \}\)/);
  });
});
