import { describe, expect, it } from "vitest";
import { BESIDE_CLASS, BESIDE_CSS, BESIDE_VAR, FIXED_LAYOUTS, setBeside } from "./useShift";

/** A fake <html>: just the class list and inline custom properties setBeside touches. */
function fakeRoot() {
  const classes = new Set<string>();
  const props = new Map<string, string>();
  return {
    classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } as unknown as DOMTokenList,
    style: {
      setProperty: (name: string, value: string) => props.set(name, value),
      removeProperty: (name: string) => (props.delete(name), ""),
    } as unknown as CSSStyleDeclaration,
    classes,
    props,
  };
}

describe("beside the page (hub 2.7.3)", () => {
  it("narrows the block editor's frame and the site editor, which a margin on #wpcontent can't move", () => {
    // Both are position: fixed in wp-admin; the operator's block editor showed the panel over the Post/Block sidebar.
    expect(FIXED_LAYOUTS).toContain(".interface-interface-skeleton");
    expect(FIXED_LAYOUTS).toContain("#site-editor.edit-site");
    for (const selector of FIXED_LAYOUTS) expect(BESIDE_CSS).toContain(`html.${BESIDE_CLASS} ${selector}`);
    expect(BESIDE_CSS).toContain(`right:var(${BESIDE_VAR})`);
  });

  it("puts the class and the panel's room on <html> while open, and takes both off again", () => {
    const root = fakeRoot();
    setBeside(root, 420);
    expect(root.classes.has(BESIDE_CLASS)).toBe(true);
    expect(root.props.get(BESIDE_VAR)).toBe("420px");
    setBeside(root, null);
    expect(root.classes.has(BESIDE_CLASS)).toBe(false);
    expect(root.props.has(BESIDE_VAR)).toBe(false);
  });
});
