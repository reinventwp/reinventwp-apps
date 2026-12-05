import { describe, expect, it } from "vitest";
import type { ChatImage } from "./chatImages";
import { KEEP_IMAGES, lightImage, lightImages, overflow, restoreImages, withPicture } from "./imageStore";

const DATA = "data:image/png;base64,AAAA";
const made = (key: string, extra: Partial<ChatImage> = {}): ChatImage => ({ key, src: DATA, kind: "made", title: "Header", alt: "A header", ...extra });

describe("imageStore: made images survive a reload", () => {
  it("stores an image without its data: picture, keeping title, alt and key", () => {
    const light = lightImage(made("k1", { before: { id: 5, src: DATA }, kind: "retouched" }));
    expect(light).toMatchObject({ key: "k1", src: "", title: "Header", alt: "A header", before: { id: 5, src: "" } });
    expect(JSON.stringify(light)).not.toContain("base64");
  });

  it("keeps https pictures and leaves messages without images alone", () => {
    expect(lightImage(made("k2", { src: "https://site.test/a.png" })).src).toBe("https://site.test/a.png");
    const messages = [{ content: "hi" }, { content: "img", madeImages: [made("k3")] }];
    const light = lightImages(messages);
    expect(light[0]).toBe(messages[0]);
    expect(light[1].madeImages?.[0].src).toBe("");
  });

  it("puts the kept picture back, with its Media Library copy", () => {
    const saved = { id: 9, url: "https://site.test/u.png", alt: "a", title: "t" };
    expect(withPicture(lightImage(made("k4")), { key: "k4", src: DATA, at: 1, saved })).toMatchObject({ src: DATA, saved });
  });

  it("falls back to the Media Library copy, else marks it lost", () => {
    const saved = { id: 9, url: "https://site.test/u.png", alt: "a", title: "t" };
    expect(withPicture(lightImage(made("k5")), { key: "k5", src: "", at: 1, saved }).src).toBe(saved.url);
    const lost = withPicture(lightImage(made("k6")), undefined);
    expect(lost.lost).toBe(true);
    expect(lost.src).toBe("");
  });

  it("a retouch whose before picture is gone shows as a plain image", () => {
    const image = withPicture(lightImage(made("k7", { kind: "retouched", before: { id: 5, src: DATA } })), { key: "k7", src: DATA, at: 1 });
    expect(image.kind).toBe("made");
    expect(image.before).toBeUndefined();
  });

  it("drops the oldest past the cap", () => {
    const kept = Array.from({ length: KEEP_IMAGES + 2 }, (_, at) => ({ key: `k${at}`, at }));
    expect(overflow(kept).sort()).toEqual(["k0", "k1"]);
  });

  it("without IndexedDB, restore marks pictures lost instead of failing", async () => {
    const [message] = await restoreImages([{ madeImages: [lightImage(made("k8"))] }]);
    expect(message.madeImages?.[0].lost).toBe(true);
  });
});
