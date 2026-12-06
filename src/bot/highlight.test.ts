import { describe, expect, it } from "vitest";
import { highlight, languageOf, type Token, type TokenType } from "./highlight";

/** The coloured pieces only, as "type:text". */
const coloured = (tokens: Token[] | null) => (tokens ?? []).filter((token) => token.type).map((token) => `${token.type}:${token.text}`);
const typeOf = (tokens: Token[] | null, text: string): TokenType | undefined => tokens?.find((token) => token.text === text)?.type;

describe("code block colours", () => {
  it("gives back the code exactly, piece by piece", () => {
    const code = 'import { useRef } from "react";\n// note\nconst a = { b: 1, "c": [2, 3] };\n<?php echo $x; ?>';
    for (const language of ["tsx", "php"]) expect(highlight(code, language)?.map((token) => token.text).join("")).toBe(code);
  });

  it("colours JavaScript: keywords, strings, keys, calls, literals, comments", () => {
    const tokens = highlight("// Back to the defaults\nwindow.reinventwpBotApi?.setQuestions([\n  { text: 'Can I change my plan?', chip: true },\n])", "js");
    expect(coloured(tokens)).toEqual([
      "comment:// Back to the defaults",
      "function:setQuestions",
      "property:text",
      "string:'Can I change my plan?'",
      "property:chip",
      "literal:true",
    ]);
  });

  it("colours TSX: tags, attributes, generics, and leaves ternaries and type annotations alone", () => {
    const tokens = highlight('const ref = useRef<HTMLElement | null>(null);\nreturn ok ? a : b;\n<ReinventTTS target={ref} mode="x" />\n</article>', "tsx");
    expect(typeOf(tokens, "const")).toBe("keyword");
    expect(typeOf(tokens, "ReinventTTS")).toBe("tag");
    expect(typeOf(tokens, "article")).toBe("tag");
    expect(typeOf(tokens, "target")).toBe("attr");
    expect(typeOf(tokens, "mode")).toBe("attr");
    expect(typeOf(tokens, '"x"')).toBe("string");
    expect(coloured(tokens)).not.toContain("property:a");
  });

  it("reads an apostrophe in JSX text as text, not as a string to the end of the line", () => {
    const tokens = highlight("<p>Don't worry</p>", "tsx");
    expect(coloured(tokens)).toEqual(["tag:p", "tag:p"]);
  });

  it("colours PHP: open tag, # and // comments, array keys, calls, plain variables", () => {
    const tokens = highlight("<?php\n# hook\nadd_action( 'init', function () {\n  $args = [ 'public' => true ]; // ok\n} );", "php");
    expect(coloured(tokens)).toEqual([
      "keyword:<?php",
      "comment:# hook",
      "function:add_action",
      "string:'init'",
      "keyword:function",
      "property:'public'",
      "literal:true",
      "comment:// ok",
    ]);
    expect(typeOf(tokens, "$args")).toBeUndefined();
  });

  it("leaves PHP 8 attributes and other languages uncoloured", () => {
    expect(coloured(highlight("#[Attribute]\nclass A {}", "php"))).toEqual(["keyword:class"]);
    expect(highlight("npm install x", "bash")).toBeNull();
    expect(highlight("plain", "")).toBeNull();
  });

  it("reads the language from react-markdown's class", () => {
    expect(languageOf("language-tsx")).toBe("tsx");
    expect(languageOf("hljs language-php extra")).toBe("php");
    expect(languageOf(undefined)).toBe("");
  });
});
