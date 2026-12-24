import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import { Box, IconButton, Tooltip } from "@mui/material";
import { Children, isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import strings from "../strings";
import copyText from "./clipboard";
import { highlight, languageOf, type TokenType } from "./highlight";
import { PAPER, ink } from "./colors";

/** Syntax colours, after GitHub's light theme, readable on the block's grey. */
const COLOURS: Record<TokenType, string> = {
  comment: "var(--rwpbot-code-comment, #6A737D)",
  keyword: "var(--rwpbot-code-red, #D73A49)",
  string: "var(--rwpbot-code-green, #22863A)",
  literal: "var(--rwpbot-code-blue, #005CC5)",
  number: "var(--rwpbot-code-blue, #005CC5)",
  function: "var(--rwpbot-code-violet, #6F42C1)",
  property: "var(--rwpbot-code-red, #D73A49)",
  tag: "var(--rwpbot-code-green, #22863A)",
  attr: "var(--rwpbot-code-violet, #6F42C1)",
};
const tokenColours = Object.fromEntries(Object.entries(COLOURS).map(([type, color]) => [`& .rwpbot-tk-${type}`, { color }]));

/**
 * react-markdown's <code className="language-tsx">…</code> with its text coloured, or the children as they are
 * when the block names no language this knows.
 */
function Highlighted({ children }: { children: ReactNode }) {
  const code = Children.toArray(children)[0];
  const props = isValidElement<{ className?: string; children?: ReactNode }>(code) ? code.props : null;
  const language = languageOf(props?.className);
  const text = props && Children.toArray(props.children).every((part) => typeof part === "string") ? Children.toArray(props.children).join("") : null;
  const tokens = useMemo(() => (text !== null && language ? highlight(text, language) : null), [text, language]);
  if (!tokens) return <>{children}</>;
  return (
    <code className={props?.className}>
      {tokens.map((token, index) => (token.type ? <span key={index} className={`rwpbot-tk-${token.type}`}>{token.text}</span> : token.text))}
    </code>
  );
}

/** A code block in an answer, coloured by its language, with a copy button at the top right. */
export default function CodeBlock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(null), result === "copied" ? 1500 : 4000);
    return () => clearTimeout(timer);
  }, [result]);

  /** Copies the code; if the browser refuses, selects it so Ctrl+C / ⌘+C copies it. */
  const copy = async () => {
    const pre = ref.current;
    const text = pre?.innerText.replace(/\n$/, "") ?? "";
    if (!pre || !text) return;
    const copied = await copyText(text).catch(() => false);
    if (!copied) {
      const range = document.createRange();
      range.selectNodeContents(pre);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
    setResult(copied ? "copied" : "failed");
  };
  const copied = result === "copied";
  const label = copied ? strings.ask_copied : result === "failed" ? strings.ask_copy_failed : strings.ask_copy;

  return (
    <Box sx={{ position: "relative", my: 1, "&:hover .rwpbot-copy, &:focus-within .rwpbot-copy": { opacity: 1 } }}>
      <Box component="pre" ref={ref} sx={{ m: "0 !important", pr: "44px !important", ...tokenColours }}>
        <Highlighted>{children}</Highlighted>
      </Box>
      <Tooltip title={label} open={result ? true : undefined}>
        <IconButton
          className="rwpbot-copy"
          aria-label={label}
          onClick={() => void copy()}
          size="small"
          sx={{
            position: "absolute",
            top: 6,
            right: 6,
            opacity: { xs: 1, md: copied ? 1 : 0.6 },
            bgcolor: PAPER,
            border: `1px solid ${ink(0.12)}`,
            color: copied ? "success.main" : "text.secondary",
            transition: "opacity 0.15s ease",
            "&:hover, &:focus": { bgcolor: PAPER, color: copied ? "success.main" : "primary.main" },
          }}
        >
          {copied ? <CheckRoundedIcon sx={{ fontSize: 16 }} /> : <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />}
        </IconButton>
      </Tooltip>
    </Box>
  );
}
