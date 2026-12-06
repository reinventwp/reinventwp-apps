/*
 * Syntax colours for code blocks in answers (operator, 12-06: "the code snippet in the chat bot should have syntax
 * highlight", "focused on js, tsx, and php"). A small scanner instead of a library, so bot.js stays light: comments,
 * strings, numbers, keywords, object and array keys, function calls, and JSX tags and attributes. A block in any
 * other language, or none, stays plain (logs, shell commands, error messages).
 */

export type TokenType = "comment" | "string" | "keyword" | "literal" | "number" | "function" | "property" | "tag" | "attr";

/** A piece of the code; without `type` it's plain text. Joined, the pieces give back the code exactly. */
export interface Token {
  text: string;
  type?: TokenType;
}

type Family = "js" | "php";

const FAMILIES: Record<string, Family> = {
  js: "js",
  javascript: "js",
  jsx: "js",
  ts: "js",
  typescript: "js",
  tsx: "js",
  mjs: "js",
  cjs: "js",
  json: "js",
  jsonc: "js",
  php: "php",
};

const KEYWORDS = new Set(
  (
    // JavaScript and TypeScript
    "abstract as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function " +
    "if implements import in instanceof interface keyof let namespace new of private protected public readonly return satisfies static super switch this " +
    "throw try type typeof var void while yield " +
    // PHP
    "and array clone echo elseif endforeach endif endwhile final fn foreach global goto include include_once insteadof list match or parent print require " +
    "require_once self trait use"
  ).split(" "),
);

const LITERALS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity", "TRUE", "FALSE", "NULL"]);

/** Before an object key: the start of a line, `{`, `[` (PHP arrays) or `,`. */
const BEFORE_KEY = new Set(["\n", "{", "[", ","]);

function patternFor(family: Family): RegExp {
  const parts = [
    family === "php" ? String.raw`(?<open><\?php\b|<\?=|\?>)` : "",
    // PHP also has "#" comments; "#[" starts a PHP 8 attribute, not a comment.
    family === "php" ? String.raw`(?<comment>\/\/[^\n]*|#(?!\[)[^\n]*|\/\*[\s\S]*?(?:\*\/|$))` : String.raw`(?<comment>\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))`,
    String.raw`(?<string>"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\`(?:\\[\s\S]|[^\`\\])*\`?)`,
    family === "js" ? String.raw`(?<tag><\/?[A-Za-z][\w.:-]*)` : "",
    String.raw`(?<number>\b(?:0x[\da-fA-F]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)`,
    family === "php" ? String.raw`(?<variable>\$\w+)` : "",
    String.raw`(?<word>[A-Za-z_$][\w$]*)`,
    String.raw`(?<space>\s+)`,
    String.raw`(?<other>[\s\S])`,
  ];
  return new RegExp(parts.filter(Boolean).join("|"), "y");
}

const PATTERNS: Record<Family, RegExp> = { js: patternFor("js"), php: patternFor("php") };

/** Where the next character that isn't a space or tab is, from `index`. */
function skipSpaces(code: string, index: number): number {
  let at = index;
  while (code[at] === " " || code[at] === "\t") at += 1;
  return at;
}

/** Whether what follows `end` makes the word or string before it a key: `name:` in JS, `'name' =>` in PHP. */
function keyFollows(code: string, end: number, family: Family): boolean {
  const at = skipSpaces(code, end);
  if (code[at] === ":") return code[at + 1] !== ":";
  return family === "php" && code.startsWith("=>", at);
}

/**
 * The code in coloured pieces, or null for a language it doesn't colour (the block then stays plain).
 *
 * @example
 * highlight('const a = "hi";', "ts");
 * // [{ text: "const", type: "keyword" }, { text: " a = " }, { text: '"hi"', type: "string" }, { text: ";" }]
 * highlight("Error: disk full", "text"); // null
 */
export function highlight(code: string, language: string): Token[] | null {
  const family = FAMILIES[language.toLowerCase()];
  if (!family) return null;
  const pattern = PATTERNS[family];
  const tokens: Token[] = [];
  const push = (text: string, type?: TokenType) => {
    if (!text) return;
    const previous = tokens[tokens.length - 1];
    if (!type && previous && !previous.type) previous.text += text;
    else tokens.push(type ? { text, type } : { text });
  };
  // The last character that wasn't a space, to tell keys ("{ name:", "[ 'name' =>") from other words before ":".
  let last = "\n";
  let index = 0;
  while (index < code.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(code);
    if (!match?.groups) break;
    let text = match[0];
    const { open, comment, string, tag, number, variable, word, space } = match.groups;
    // A quote right after a letter is an apostrophe in JSX text ("Don't"), not the start of a string.
    const apostrophe = Boolean(string) && text[0] === "'" && /\w/.test(code[index - 1] ?? "");
    if (apostrophe) text = "'";
    const end = index + text.length;
    const isKey = BEFORE_KEY.has(last) && keyFollows(code, end, family);
    if (open) push(text, "keyword");
    else if (comment) push(text, "comment");
    else if (string && !apostrophe) push(text, isKey ? "property" : "string");
    else if (tag) {
      const bracket = text.startsWith("</") ? 2 : 1;
      push(text.slice(0, bracket));
      push(text.slice(bracket), "tag");
    } else if (number) push(text, "number");
    else if (variable) push(text);
    else if (word) {
      const next = code[end];
      if (isKey) push(text, "property");
      else if (LITERALS.has(text) || (family === "php" && LITERALS.has(text.toLowerCase()))) push(text, "literal");
      else if (KEYWORDS.has(text)) push(text, "keyword");
      else if (next === "(") push(text, "function");
      else if (family === "js" && next === "=" && /["'{]/.test(code[end + 1] ?? "")) push(text, "attr");
      else push(text);
    } else push(text);
    if (space) {
      if (text.includes("\n")) last = "\n";
    } else last = text[text.length - 1];
    index = end;
  }
  return tokens;
}

/** The language named by a Markdown code block's class ("language-tsx" → "tsx"), or "". */
export function languageOf(className: unknown): string {
  return typeof className === "string" ? (/(?:^|\s)language-([\w#+-]+)/.exec(className)?.[1] ?? "") : "";
}
