import { describe, expect, it } from "vitest";
import { CONTROLS_MAX, clip, htmlText, isSecretField, pickControls, type PageControl } from "./pageContext";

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
