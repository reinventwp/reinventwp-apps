import { describe, expect, it } from "vitest";
import { CONTROLS_MAX, PAGE_TEXT_MAX, POST_CONTENT_MAX, clip, htmlText, isSecretField, pickControls, postContent, type PageControl } from "./pageContext";

describe("isSecretField", () => {
  it("skips password fields and anything named like a secret", () => {
    expect(isSecretField({ type: "password", name: "pwd" })).toBe(true);
    expect(isSecretField({ type: "text", autocomplete: "new-password" })).toBe(true);
    expect(isSecretField({ type: "text", name: "rwpai_api_key" })).toBe(true);
    expect(isSecretField({ type: "text", name: "openai-api-key" })).toBe(true);
    expect(isSecretField({ type: "text", id: "access_token" })).toBe(true);
    expect(isSecretField({ type: "text", label: "Licence key" })).toBe(true);
    expect(isSecretField({ type: "text", label: "License" })).toBe(true);
    expect(isSecretField({ type: "text", name: "client_secret" })).toBe(true);
    expect(isSecretField({ type: "hidden", name: "_wpnonce" })).toBe(true);
    expect(isSecretField({ type: "text", label: "Key" })).toBe(true);
    expect(isSecretField({ type: "text", name: "openaiApiKey" })).toBe(true);
    expect(isSecretField({ type: "text", name: "pass1" })).toBe(true);
    expect(isSecretField({ type: "text", label: "Authorization header" })).toBe(true);
  });

  it("keeps ordinary fields", () => {
    expect(isSecretField({ type: "text", name: "blogname", label: "Site Title" })).toBe(false);
    expect(isSecretField({ type: "email", name: "new_admin_email", label: "Administration Email Address" })).toBe(false);
    expect(isSecretField({ type: "text", name: "post_title", label: "Add title" })).toBe(false);
    expect(isSecretField({ type: "search", name: "s", label: "Search Posts" })).toBe(false);
    expect(isSecretField({ type: "checkbox", name: "users_can_register", label: "Anyone can register" })).toBe(false);
    expect(isSecretField({ type: "text", name: "keyword", label: "Focus keyword" })).toBe(false);
    expect(isSecretField({ type: "select", name: "post_author", label: "Author" })).toBe(false);
    expect(isSecretField({ type: "text", name: "footprint", label: "Monkey bars" })).toBe(false);
  });
});

describe("clip", () => {
  it("collapses whitespace and cuts with an ellipsis", () => {
    expect(clip("  a \n\n b\tc ", 10)).toBe("a b c");
    expect(clip("abcdefghij", 5)).toBe("abcd…");
    expect(clip("abcdefghij", 5)).toHaveLength(5);
  });
});

describe("htmlText", () => {
  it("turns post HTML into plain text", () => {
    expect(clip(htmlText("<!-- wp:paragraph --><p>Hello <strong>world</strong></p><!-- /wp:paragraph -->"), 100)).toBe("Hello world");
    expect(htmlText("")).toBe("");
  });
});

describe("postContent", () => {
  it("counts words the way the editor does when WordPress' counter is there (#4)", () => {
    const win = { wp: { wordcount: { count: (_html: string, type: string) => (type === "words" ? 1579 : 0) } } } as unknown as Window;
    expect(postContent("<p>one two three</p>", win as never).words).toBe(1579);
    // Without it: words between spaces.
    expect(postContent("<p>one two</p><p>three</p>").words).toBe(3);
    expect(postContent("").words).toBe(0);
  });

  it("sends a long post whole, apart from the page text's budget", () => {
    const words = "word ".repeat(2000).trim(); // 9,999 characters, like a 1,600-word post
    const post = postContent(`<p>${words}</p>`);
    expect(POST_CONTENT_MAX).toBeGreaterThan(PAGE_TEXT_MAX);
    expect(post.content).toBe(words);
    expect(post.length).toBe(words.length);
  });

  it("cuts past POST_CONTENT_MAX and keeps the whole length, so the cut can be told", () => {
    const post = postContent(`<p>${"a".repeat(POST_CONTENT_MAX + 500)}</p>`);
    expect(post.content).toHaveLength(POST_CONTENT_MAX);
    expect(post.content.endsWith("…")).toBe(true);
    expect(post.length).toBe(POST_CONTENT_MAX + 500);
  });
});

describe("pickControls", () => {
  it("puts fields and buttons before links, drops empty and repeated labels, and caps the list", () => {
    const controls: PageControl[] = [
      { kind: "link", label: "Edit" },
      { kind: "button", label: "Save Changes" },
      { kind: "field", label: "Site Title", type: "text", value: "My site" },
      { kind: "link", label: "Edit" },
      { kind: "button", label: "" },
    ];
    expect(pickControls(controls)).toEqual([
      { kind: "field", label: "Site Title", type: "text", value: "My site" },
      { kind: "button", label: "Save Changes" },
      { kind: "link", label: "Edit" },
    ]);
    const many = Array.from({ length: 100 }, (_, index): PageControl => ({ kind: "link", label: `Link ${index}` }));
    expect(pickControls(many)).toHaveLength(CONTROLS_MAX);
  });
});

describe("postImages (CHATBOT:IMAGE_TOOLS)", () => {
  it("lists the post's images in order, each once, with id and alt; no data: images", async () => {
    const { postImages } = await import("./pageContext");
    const html = `<!-- wp:image {"id":812} --><figure><img src="http://site.test/bread-1024x683.jpg" alt="Fresh &quot;bread&quot;" class="wp-image-812"/></figure><!-- /wp:image -->
<p><img src='https://cdn.test/x.png'></p><img src="http://site.test/bread-1024x683.jpg" class="wp-image-812"><img src="data:image/png;base64,AAA">`;
    expect(postImages(html)).toEqual([
      { url: "http://site.test/bread-1024x683.jpg", id: 812, alt: 'Fresh "bread"' },
      { url: "https://cdn.test/x.png" },
    ]);
  });
});
