import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { notRetouched, type ChatImage, type RetouchSource } from "./chatImages";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

const source = (id: number | undefined, url: string): RetouchSource => ({ id, url, title: `Image ${id ?? url}`, data: `data:image/jpeg;base64,${url}` });
const retouched = (before: ChatImage["before"]): ChatImage => ({ key: "k", src: "data:image/png;base64,new", kind: "retouched", title: "t", alt: "a", before });

describe("run 4 tester A: case 59, one retouch per request", () => {
  it("drops a source once it has been retouched, matched by id, data or url", () => {
    const a = source(11, "https://x.test/a.jpg");
    const b = source(undefined, "https://x.test/b.jpg");
    const c = source(13, "https://x.test/c.jpg");
    expect(notRetouched([a, b, c], [])).toEqual([a, b, c]);
    expect(notRetouched([a, b, c], [retouched({ id: 11, src: "other" })])).toEqual([b, c]);
    expect(notRetouched([a, b, c], [retouched({ src: b.data })])).toEqual([a, c]);
    expect(notRetouched([a, b, c], [retouched({ src: c.url })])).toEqual([a, b]);
  });

  it("ignores made images and retouches without a before", () => {
    const a = source(11, "https://x.test/a.jpg");
    const made: ChatImage = { key: "m", src: a.data, kind: "made", title: "t", alt: "a", before: { id: 11, src: a.data } };
    expect(notRetouched([a], [made, retouched(undefined)])).toEqual([a]);
  });

  it("the round loop sends only what is still to retouch", () => {
    const hook = read("./useAssistant.ts");
    expect(hook).toMatch(/let toRetouch = retouch\.sources;/);
    expect(hook).toMatch(/retouch: toRetouch/);
    expect(hook).toMatch(/toRetouch = notRetouched\(toRetouch, made\);/);
  });
});

describe("run 4 tester A: case 59, a replace can be undone in the chat", () => {
  it("the image card offers Undo for the journal change and the panel wires it", () => {
    const card = read("./ImageCard.tsx");
    expect(card).toMatch(/data-rwpbot-image-undo=\{changeId\}/);
    expect(card).toMatch(/onUndo\?: \(changeId: number\) => Promise<string>/);
    expect(read("./AssistantPanel.tsx")).toMatch(/<ImageCard[\s\S]*?onUndo=\{onUndo\}/);
    expect(read("./chatImages.ts")).toMatch(/changeIdOf\(outcome\.result\)/);
  });
});

describe("run 4 tester A: case 66, the outline stays until the next question or a click", () => {
  it("page/show keeps the outline until a click; send clears it", () => {
    const actions = read("./pageActions.ts");
    expect(actions).toMatch(/showElement\(target\.element, 0, true\)/);
    expect(actions).toMatch(/addEventListener\("pointerdown"/);
    const hook = read("./useAssistant.ts");
    expect(hook).toMatch(/setLoading\(true\);\s*\n\s*\/\/[^\n]*\n\s*clearOutline\(\);/);
  });
});
