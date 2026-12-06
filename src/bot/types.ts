import type { HubApp } from "../types";

/**
 * window.reinventwpBot: where bot.js runs and what it knows. Printed by the PHP hub class on the
 * Reinvent WP Apps page and the approved plugins' own pages, and by reinventwp.com.
 */
export interface BotConfig {
  /** A WordPress admin page of the site, or reinventwp.com (a visitor, not a site owner). */
  surface: "wp-admin" | "website";
  /** The page it's on: "apps" (the Apps page), a plugin slug (that plugin's own page), or a website path. */
  page: string;
  /** Reinvent WP Services assistant endpoint. */
  url: string;
  /** The site's Reinvent WP apps (wp-admin). On the website, read from `catalogUrl` instead. */
  apps?: HubApp[];
  /** Public plugin catalog (website). */
  catalogUrl?: string;
  /** Element narrowed to make room for the open panel, e.g. "#wpcontent"; the bar centres over it. */
  shift?: string;
  /**
   * Where the chat's feedback form sends (Services /feedback). In WordPress it also carries the
   * admin's email and the site's hostname to prefill; on reinventwp.com the visitor types them.
   */
  feedback?: { url: string; email?: string; origin?: string };
  /** A Reinvent WP plugin on this site has a paid licence: the usage popup then never offers the Suite Pass. */
  paid?: boolean;
  /** Questions that fit this page (questions.ts); later pages send theirs through reinventwpBotApi.setQuestions(). */
  questions?: BotQuestion[];
}

/** One suggested question for the page (questions.ts). */
export interface BotQuestion {
  /** The question, as a visitor would ask it. Keep bar questions under about 60 characters. */
  text: string;
  /** A "Try asking" chip on the empty chat; at most 3 show, in list order. */
  chip?: boolean;
  /** Typed into the minimized bar, one after another (two or more replace the default lines). */
  bar?: boolean;
  /** Seconds the typed question stays in the bar before it's erased (1–15); left out, worked out from its length. */
  hold?: number;
}

/**
 * window.reinventwpBotAgent: printed by AI Agent next to bot.js on wp-admin pages, so the
 * assistant can run the site's Reinvent WP tools (WordPress abilities) for an admin.
 */
export interface BotAgentConfig {
  /** AI Agent REST `GET bot/tools`. */
  tools: string;
  /** AI Agent REST `POST bot/run`. */
  run: string;
  /** wp_rest nonce, sent as X-WP-Nonce. */
  nonce: string;
  /** AI Agent's own plugin file ("ai-agent/ai-agent.php", AI Agent 1.1.0+): page actions never deactivate, delete, update or edit it. */
  self?: string;
  /** AI Agent REST `chats`: where chats are saved (AI Agent 1.0.5+); without it chats aren't saved. */
  chats?: string;
  /**
   * AI Agent REST `POST bot/ask`: the assistant's questions go here instead of straight to Services. AI Agent forwards
   * the body unchanged, signed with the site's Suite Pass, so Services can give PRO limits; the answer has the same
   * shape as Services'. Without it (older AI Agent) the questions go to Services directly.
   */
  ask?: string;
  /** AI Agent REST `GET bot/usage`: the usage ring, signed like `ask` (AI Agent 1.0.6+). */
  usage?: string;
  /** AI Agent REST `POST bot/turn-on`: "Turn it on" for a tool switched off on the MCP page (AI Agent 1.1.0+). */
  turnOn?: string;
  /** AI Agent REST `bot/mode` (GET, POST { mode }): Manual or Auto for this admin (AI Agent 1.1.0+). */
  mode?: string;
}

/** A kind of tool the MCP settings switch on or off as a whole: Create, Change ("update") and Delete. */
export type OffKind = "create" | "update" | "delete";

/** A site tool from `GET bot/tools`: one WordPress ability. */
export interface AgentTool {
  /** Ability name, e.g. "reinvent-media-cleanup/list-unused". */
  name: string;
  label: string;
  description: string;
  input_schema: Record<string, unknown> | null;
  /** Read-only tools run at once; every other tool waits for the admin's Approve. */
  readonly: boolean;
  destructive: boolean;
  /** Switched off on AI Agent's MCP page (1.1.0): the admin is asked to turn it on before it runs. */
  off?: boolean;
  /**
   * Off because its kind is off in the MCP settings (`off_kind`, AI Agent after 1.1.0; a fresh install has Create,
   * Change and Delete off): the Turn it on card says so and turns on Create or Change too. Delete has no card.
   */
  offKind?: OffKind;
  /**
   * AI Agent decides per call (1.1.0, `approval: "site"`): the call is tried first without approval; a read runs at
   * once with no card, a change comes back as needs_approval with the card's text in plain words.
   */
  siteChecks?: boolean;
  /**
   * A page action (pageActions.ts): the hub decides its card, and an approval is never remembered, so the same id on a
   * page read again (it may name another control) asks again.
   */
  pageAction?: boolean;
}

/**
 * A tool an admin page gives the assistant while the page is open (embed.ts registerPage), for
 * example Text to Speech's "change settings". It runs in the page, through the page's own state and
 * save, so a plugin doesn't need one WordPress ability per setting.
 */
export interface PageTool extends AgentTool {
  run: (input: Record<string, unknown> | null) => unknown;
  /** What the Approve card says will happen ("Auto Embed: post, page → post"); else the label and input. */
  approval?: (input: Record<string, unknown> | null) => string;
}

/** An admin page that works with the assistant: its tools, while it's open. */
export interface BotPage {
  /** The plugin's slug, e.g. "natural-text-to-speech". */
  app: string;
  tools: PageTool[];
}

/** A tool the model wants to run, from Services' `tool_calls`. */
export interface AgentToolCall {
  id: string;
  /** The ability name. */
  name: string;
  input: Record<string, unknown> | null;
}

/** A tool call and how it went, sent back to Services as `agent.steps`. */
export interface AgentStep {
  id: string;
  name: string;
  input: Record<string, unknown> | null;
  result: unknown;
  error?: string;
  declined?: true;
  /** Declined on a "Turn it on" card ("Not now"), not on an Approve card: the model is told which button it was. */
  notNow?: true;
  /** With `toolOff`: the MCP setting that keeps the tool off (Create, Change or Delete), named in the step's line. */
  offKind?: OffKind;
  /** With `toolOff`: the admin pressed Turn it on and the tool is still off (an AI Agent that can't switch its kind). */
  stillOff?: true;
  /** AI Agent ran it without the Approve card (Auto): the step's line and where it can be undone. */
  auto?: { text: string; url?: string };
  /** A change AI Agent's journal can undo (approved or Auto): where its Undo is (AI Agent › MCP › Usage). */
  undo?: string;
  /** The guard held it (the post open in the editor has unsaved changes): a wait, not a failure (run 3, case 64). */
  waiting?: true;
  /** Fields of the open page that still show the value this change replaced (run 3, cases 68-69): their labels. */
  stale?: string[];
  /** Refused: the tool is switched off on the MCP page (REST `tool_off`). */
  toolOff?: true;
}
