import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formsDirty, rememberForms } from "./pageActions";

interface FakeField {
  tag: "input" | "select" | "textarea";
  type?: string;
  value?: string;
  defaultValue?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  /** Select options: [selected, defaultSelected]. */
  options?: [boolean, boolean][];
  inside?: string[];
  shown?: boolean;
  bot?: boolean;
}

/** A field as formsDirty reads it: tag, type, state, the templates it sits in, whether it has boxes. */
function field(spec: FakeField) {
  const options = spec.options?.map(([selected, defaultSelected]) => ({ selected, defaultSelected }));
  const element = {
    tagName: spec.tag.toUpperCase(),
    type: spec.tag === "select" ? "select-one" : (spec.type ?? "text"),
    value: spec.value ?? "",
    defaultValue: spec.defaultValue ?? spec.value ?? "",
    checked: spec.checked ?? false,
    defaultChecked: spec.defaultChecked ?? spec.checked ?? false,
    options,
    multiple: false,
    disabled: false,
    readOnly: false,
    bot: spec.bot ?? false,
    getAttribute: (name: string) => (name === "type" && spec.tag === "input" ? (spec.type ?? "text") : null),
    closest: (selector: string) => (selector.split(",").some((part) => (spec.inside ?? []).includes(part.trim())) ? element : null),
    getClientRects: () => (spec.shown === false ? [] : [{}]),
  };
  return element;
}
type Fake = ReturnType<typeof field>;

const page = (fields: Fake[]) => {
  const main = { querySelectorAll: () => fields };
  return { querySelector: (selector: string) => (selector === "#wpbody-content" ? main : null) } as unknown as Document;
};
const bot = { contains: (element: unknown) => (element as Fake).bot } as unknown as Element;

/** edit.php as it loads: bulk action and filter selects with no option marked selected, Quick Edit/Bulk Edit templates, search, the chat's box. */
const postsList = () => [
  field({ tag: "select", options: [[true, false], [false, false], [false, false]] }), // bulk action (Bulk actions / Edit / Move to Trash)
  field({ tag: "select", options: [[true, false], [false, false]] }), // All dates
  field({ tag: "select", options: [[true, false], [false, false]] }), // All Categories
  field({ tag: "input", type: "search", value: "" }),
  field({ tag: "input", type: "checkbox", checked: false }), // a row's box
  field({ tag: "input", type: "text", value: "1", defaultValue: "1" }), // Current Page
  // Quick Edit and Bulk Edit: filled by WordPress' script after load, hidden.
  field({ tag: "select", options: [[false, false], [true, false]], inside: ["#inlineedit"], shown: false }),
  field({ tag: "input", type: "text", value: "filled by inline-edit-post.js", defaultValue: "", inside: ["#inlineedit"], shown: false }),
  field({ tag: "select", options: [[false, false], [true, false]], inside: ["#bulk-edit"], shown: false }),
  // A hidden select of the top tablenav on a narrow screen, changed by a script.
  field({ tag: "select", options: [[false, false], [true, false]], shown: false }),
  field({ tag: "textarea", value: "typing a question", defaultValue: "", bot: true }),
];

describe("operator, run 4: unsaved changes on an untouched Posts list", () => {
  it("edit.php as it loads is not unsaved, with or without the load snapshot", () => {
    const fields = postsList();
    expect(formsDirty(page(fields), bot)).toBe(false);
    rememberForms(page(fields), bot);
    expect(formsDirty(page(fields), bot)).toBe(false);
  });

  it("a real edit is unsaved: a typed search, a ticked row, a changed filter", () => {
    for (const change of [
      (fields: Fake[]) => (fields[3].value = "cats"),
      (fields: Fake[]) => (fields[4].checked = true),
      (fields: Fake[]) => {
        fields[1].options![0].selected = false;
        fields[1].options![1].selected = true;
      },
    ]) {
      const fields = postsList();
      rememberForms(page(fields), bot);
      change(fields);
      expect(formsDirty(page(fields), bot)).toBe(true);
    }
  });

  it("a value a script set before the snapshot isn't the admin's; one changed after is", () => {
    const tagline = field({ tag: "input", type: "text", value: "Filled by a script", defaultValue: "" });
    expect(formsDirty(page([tagline]))).toBe(true);
    rememberForms(page([tagline]));
    expect(formsDirty(page([tagline]))).toBe(false);
    tagline.value = "Typed by the admin";
    expect(formsDirty(page([tagline]))).toBe(true);
  });

  it("the chat takes the snapshot when the page has loaded", () => {
    const hook = readFileSync(new URL("./useAssistant.ts", import.meta.url), "utf8");
    expect(hook).toMatch(/rememberForms\(document, document\.getElementById\("reinventwp-bot"\)\)/);
    expect(hook).toMatch(/document\.readyState === "complete"/);
  });
});
