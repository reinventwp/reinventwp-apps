import { ASK_EXAMPLES, ASK_TYPING, PLUGIN_QUESTIONS } from "../strings";
import type { BotConfig, BotQuestion } from "./types";

/*
 * Page questions (operator, 12-06): a host page can suggest questions that fit it, as "Try asking" chips on the empty
 * chat and as lines typed into the minimized bar. reinventwp.com sends the current page's list in
 * window.reinventwpBot.questions (read at load) and through window.reinventwpBotApi.setQuestions() after a page change
 * (embed.ts). In wp-admin, a plugin's own admin page gets that plugin's questions (strings.ts PLUGIN_QUESTIONS). A
 * page without its own list, or a list that leaves a place empty, gets the assistant's own questions.
 */

/** Chips shown on the empty chat, at most. */
export const MAX_CHIPS = 3;
/** The fewest bar questions that replace the default lines: one alone wouldn't animate. */
const MIN_BAR = 2;
/** Hold time worked out from length: this much, plus PER_WORD_MS a word, never under the old fixed hold. */
const BASE_HOLD_MS = 1000;
const PER_WORD_MS = 350;
export const MIN_HOLD_MS = 2200;
/** The `hold` a question may set, in seconds. */
const HOLD_RANGE = { min: 1, max: 15 };
const MAX_QUESTIONS = 20;
const MAX_TEXT = 200;

/** A line the bar types, with how long it stays fully typed. */
export interface BarLine {
  text: string;
  holdMs: number;
}

/**
 * How long a finished question stays in the bar: its own `hold` (1–15 s), else 1 s plus 0.35 s a word, at least 2.2 s.
 *
 * @example
 * holdMs({ text: "Does it work on Shopify or Ghost?" }); // 3450 (7 words)
 * holdMs({ text: "Can I use my own ElevenLabs key?", hold: 4 }); // 4000
 */
export function holdMs(question: Pick<BotQuestion, "text" | "hold">): number {
  const hold = question.hold;
  if (typeof hold === "number" && Number.isFinite(hold) && hold >= HOLD_RANGE.min && hold <= HOLD_RANGE.max) return Math.round(hold * 1000);
  const words = question.text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(MIN_HOLD_MS, BASE_HOLD_MS + words * PER_WORD_MS);
}

/**
 * The well-formed questions of a host's list: objects with non-empty text, at most 20. Anything else gives [].
 *
 * @example
 * readQuestions([{ text: "Hi?", chip: true }, { text: "" }, 3]); // [{ text: "Hi?", chip: true }]
 */
export function readQuestions(raw: unknown): BotQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is BotQuestion => typeof item === "object" && item !== null && typeof (item as BotQuestion).text === "string" && (item as BotQuestion).text.trim() !== "")
    .slice(0, MAX_QUESTIONS)
    .map((item) => ({
      text: item.text.trim().slice(0, MAX_TEXT),
      ...(item.chip === true && { chip: true }),
      ...(item.bar === true && { bar: true }),
      ...(typeof item.hold === "number" && { hold: item.hold }),
    }));
}

/** The "Try asking" chips: the page's (at most 3), or the assistant's own when the page marks none. */
export function chipsOf(questions: BotQuestion[]): string[] {
  const chips = questions.filter((question) => question.chip).map((question) => question.text).slice(0, MAX_CHIPS);
  return chips.length ? chips : ASK_EXAMPLES;
}

/** The page's own bar lines (two or more), or null when it has none: the round button's balloon shows only these. */
export function pageBarOf(questions: BotQuestion[]): BarLine[] | null {
  const bar = questions.filter((question) => question.bar);
  return bar.length >= MIN_BAR ? bar.map((question) => ({ text: question.text, holdMs: holdMs(question) })) : null;
}

/** The bar's lines: the page's (two or more), or the assistant's own with the usual hold. */
export function barOf(questions: BotQuestion[]): BarLine[] {
  return pageBarOf(questions) ?? ASK_TYPING.map((text) => ({ text, holdMs: MIN_HOLD_MS }));
}

/** The `page` query argument of an admin URL ("admin.php?page=reinvent-watermark" → "reinvent-watermark"), or "". */
function adminPageOf(url: string, base: string): string {
  try {
    return new URL(url, base).searchParams.get("page") ?? "";
  } catch {
    return "";
  }
}

/**
 * The questions of the plugin whose own admin page is open, or []: wp-admin only, and only on that plugin's page
 * (AI Agent can show the assistant on every admin page with page "ai-agent"; its questions belong on its own page).
 *
 * @example
 * pluginPageQuestions({ surface: "wp-admin", page: "reinvent-watermark", apps: [{ slug: "reinvent-watermark", open_url: "https://site/wp-admin/upload.php?page=reinvent-watermark" }] }, "https://site/wp-admin/upload.php?page=reinvent-watermark");
 * // [{ text: "Can I remove the watermark later?", chip: true, bar: true }, …]
 */
export function pluginPageQuestions(config: Pick<BotConfig, "surface" | "page" | "apps"> | undefined, href: string): BotQuestion[] {
  const texts = config?.surface === "wp-admin" ? PLUGIN_QUESTIONS[config.page] : undefined;
  const app = texts && config?.apps?.find((item) => item.slug === config.page);
  const open = app?.open_url ? adminPageOf(app.open_url, href) : "";
  if (!texts || !open || open !== adminPageOf(href, href)) return [];
  return texts.map((text, index) => ({ text, ...(index < MAX_CHIPS && { chip: true }), bar: true }));
}

const config = typeof window === "undefined" ? undefined : window.reinventwpBot;
const sent = readQuestions(config?.questions);
let current: BotQuestion[] = sent.length || typeof window === "undefined" ? sent : pluginPageQuestions(config, window.location.href);
const listeners = new Set<() => void>();

/** The current page's questions, for useSyncExternalStore. */
export const questionStore = {
  get: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Replaces the page's questions (the host's setQuestions); an empty list brings back the assistant's own. */
  set(raw: unknown) {
    current = readQuestions(raw);
    listeners.forEach((listener) => listener());
  },
};
