import { Box, Link } from "@mui/material";
import { Children, isValidElement, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import CodeBlock from "./CodeBlock";
import hubApps from "../apps";
import { LINK_SX } from "./linkStyle";

/** A cell's text, for telling short values ("4.1 MB", "wp_options") from sentences. */
export function cellText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) => (typeof child === "string" || typeof child === "number" ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? cellText(child.props.children) : ""))
    .join("");
}

/** Short cells stay on one line (a name or a size is never split); longer ones wrap between words. */
export const SHORT_CELL = 24;
const cellClass = (children: ReactNode) => (cellText(children).trim().length <= SHORT_CELL ? "rwpbot-cell-short" : undefined);

/** Our own sites: the only places an answer may link to (an offer's page, a guide on the blog). */
const OWN_HOSTS = ["reinventwp.com", "www.reinventwp.com", "blog.reinventwp.com"];

/**
 * The link an answer may show: an https address on our own sites, else "" (shown as plain text). A link the model was
 * tricked into writing to any other site never becomes clickable.
 *
 * @example
 * ownSiteHref("https://reinventwp.com/text-to-speech?coupon=DEC2026#pricing"); // the same address
 * ownSiteHref("https://example.com/login"); // ""
 */
export function ownSiteHref(href: unknown): string {
  if (typeof href !== "string") return "";
  try {
    const url = new URL(href);
    return url.protocol === "https:" && OWN_HOSTS.includes(url.hostname) ? url.toString() : "";
  } catch {
    return "";
  }
}

/**
 * Links to our own sites open in a new tab (with the hub's tracking tags in wp-admin); any other link and every image
 * from the model render as plain text. Raw HTML stays escaped (react-markdown's default).
 */
const componentsFor = (wpAdmin: boolean): Components => ({
  a: ({ children, href }) => {
    const own = ownSiteHref(href);
    if (!own) return <>{children}</>;
    return (
      <Link href={wpAdmin ? hubApps.siteLink(own, "assistant", "answer_link") : own} target="_blank" rel="noopener noreferrer" underline="always" sx={LINK_SX}>
        {children}
      </Link>
    );
  },
  img: ({ alt }) => <>{alt}</>,
  // Code blocks get a copy button.
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  td: ({ children, style }) => (
    <td style={style} className={cellClass(children)}>
      {children}
    </td>
  ),
  // A table wider than the panel scrolls sideways inside the answer (run 3, case 45: the narrow panel crushed it).
  table: ({ children }) => (
    <Box sx={{ overflowX: "auto", my: 1, border: "1px solid rgba(7, 21, 34, 0.12)", borderRadius: 2 }}>
      <table>{children}</table>
    </Box>
  ),
});

const answerComponents = { admin: componentsFor(true), other: componentsFor(false) };

/** An assistant answer written in Markdown: paragraphs, lists, bold, inline code, code blocks and tables. */
export default function AnswerMarkdown({ text, wpAdmin = false }: { text: string; wpAdmin?: boolean }) {
  return (
    <Box
      sx={{
        typography: "body2",
        fontSize: "0.95rem",
        lineHeight: 1.6,
        color: "text.primary",
        overflowWrap: "anywhere",
        "& > :first-of-type": { mt: 0 },
        "& > :last-child": { mb: 0 },
        // wp-admin sets p { font-size: 13px }: keep paragraphs and list items at the answer's size.
        "& p, & li": { fontSize: "inherit", lineHeight: "inherit" },
        "& p": { my: 1 },
        // wp-admin resets lists (ul { list-style: none }), so set the markers back.
        "& ul, & ol": { my: 1, pl: 2.5 },
        "& ul": { listStyle: "disc" },
        "& ol": { listStyle: "decimal" },
        "& li": { my: 0.25, display: "list-item" },
        "& h1, & h2, & h3, & h4, & h5, & h6": { fontSize: "1rem", fontWeight: 600, my: 1 },
        "& code": {
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          fontSize: "0.85em",
          px: 0.5,
          py: 0.125,
          borderRadius: 1,
          bgcolor: "rgba(7, 21, 34, 0.06)",
        },
        "& pre": {
          my: 1,
          p: 1.5,
          borderRadius: 2,
          bgcolor: "rgba(7, 21, 34, 0.05)",
          overflowX: "auto",
          overflowWrap: "normal",
        },
        // Comparison tables (prices, plans, limits): compact, header bold, numbers right-aligned.
        "& table": { width: "100%", borderCollapse: "collapse", fontSize: "0.85rem", lineHeight: 1.45 },
        // Inside a table words never break in the middle: a column too wide makes the table scroll sideways instead.
        "& th, & td": { px: 1.25, py: 0.75, textAlign: "left", borderBottom: "1px solid rgba(7, 21, 34, 0.08)", verticalAlign: "top", overflowWrap: "normal", wordBreak: "normal" },
        "& th": { fontWeight: 600, bgcolor: "rgba(7, 21, 34, 0.04)", whiteSpace: "nowrap" },
        "& td.rwpbot-cell-short": { whiteSpace: "nowrap" },
        "& td:not(.rwpbot-cell-short)": { minWidth: "11em" },
        "& tbody tr:last-of-type td": { borderBottom: 0 },
        // The row under the pointer gets a soft tint, so a price row is easy to follow across the columns.
        "& tbody tr": { transition: "background-color 120ms ease" },
        "& tbody tr:hover": { bgcolor: "rgba(7, 21, 34, 0.035)" },
        "& td:not(:first-of-type), & th:not(:first-of-type)": { textAlign: "right" },
        "& td:not(:first-of-type):not(.rwpbot-cell-short)": { textAlign: "left" },
        "& pre code": { p: 0, bgcolor: "transparent", fontSize: "0.8rem", lineHeight: 1.5, whiteSpace: "pre" },
      }}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={wpAdmin ? answerComponents.admin : answerComponents.other}>
        {text}
      </ReactMarkdown>
    </Box>
  );
}
