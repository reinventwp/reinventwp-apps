/**
 * Lets a host page draw the assistant inside its own layout instead of as the floating panel. The
 * AI Agent plugin's admin page (a Claude-style app with its own sidebar) uses it for its chat view,
 * so the chat, its welcome and its agent loop are the same code everywhere.
 *
 *   window.reinventwpBotApi.mount(element, { agent?, readOnly?, waitForStart?, inline? })  // draws the chat into element; returns an unmount function.
 *                                                      // `agent` (tools, run, chats, nonce) is used when the page has no
 *                                                      // window.reinventwpBotAgent (the AI Agent dev server).
 *                                                      // `readOnly`: a conversation to read (reinventwp.com's chat log):
 *                                                      // no input, no request to Services, nothing saved in the browser.
 *                                                      // `waitForStart`: an empty chat first shows a welcome with a
 *                                                      // "Start chatting" button, and Services hears nothing until the
 *                                                      // admin presses it (the Apps page's receptionist).
 *                                                      // `inline`: the element is a spot inside a normal page: after
 *                                                      // unmount the floating assistant shows again.
 *                                                      // The element's data-rwpbot-theme="dark" draws the chat in the
 *                                                      // hub's dark colours (darkTheme.ts); it may change at any time.
 *   window.reinventwpBotApi.newChat()                  // starts a new conversation (the host's "New chat")
 *   window.reinventwpBotApi.openChat(id)               // opens a chat saved in WordPress (AI Agent)
 *   window.reinventwpBotApi.load(messages)             // shows a conversation the host has
 *   window.reinventwpBotApi.onChange(fn)               // fn({ messages, busy, chatId, savedAt }) after every change
 *   window.reinventwpBotApi.openSettings()             // opens the assistant's settings (where it shows, panel, placement)
 *   window.reinventwpBotApi.registerPage(page)         // a plugin's admin page gives the assistant tools while it's open
 *                                                      // (e.g. read and change its settings); returns an unregister function
 *   window.reinventwpBotApi.setQuestions(questions)    // the questions that fit the page now (questions.ts): "Try asking"
 *                                                      // chips and the minimized bar's lines; [] gives back the defaults
 *   window.reinventwpBotApi.canAsk()                   // true when the floating assistant can be opened on this page now
 *   window.reinventwpBotApi.ask(question?)             // opens the floating chat, with the question in the field ready to
 *                                                      // send (nothing is sent); false when it can't open here. A plugin's
 *                                                      // "Ask the assistant" button uses it.
 *
 * bot.js may load before or after the host app, so it also fires "reinventwp-bot:ready" on window
 * once the API exists. After a host has mounted once, the floating ask bar stays hidden on that page (unless it
 * mounted `inline`: then the floating assistant is back whenever the spot is unmounted).
 */

import { questionStore } from "./questions";
import type { BotAgentConfig, BotPage, BotQuestion, PageTool } from "./types";

type Listener = () => void;

/** What a host is told after every change: the conversation as it can be saved, and whether a reply is still coming. */
export interface BotEmbedChange {
  messages: unknown[];
  busy: boolean;
  /** The saved chat open now (AI Agent), or null for a chat that isn't saved yet. */
  chatId: number | null;
  /** When the chat was last saved (ms), so the host can refresh its list. */
  savedAt: number;
}

/** What a host gives the entry page of a chat that waits (StartChat.tsx). */
export interface BotWelcome {
  /** The address of the host's picture for the top of the page. */
  picture?: string;
  /** The host's greeting, such as "Good afternoon, Anna." */
  greeting?: string;
}

/** The longest greeting a host may hand over. */
const MAX_GREETING_LENGTH = 80;

/**
 * A host's welcome, kept only in the shape the entry page uses.
 *
 * @example
 * readWelcome({ picture: "https://example.com/hub/images/a.webp", greeting: "Good afternoon, Anna." }) // the same two
 * readWelcome({ picture: 5 }) // {}
 * readWelcome(undefined) // null
 */
export function readWelcome(given: unknown): BotWelcome | null {
  if (!given || typeof given !== "object") return null;
  const { picture, greeting } = given as { picture?: unknown; greeting?: unknown };
  return {
    ...(typeof picture === "string" && picture ? { picture } : {}),
    ...(typeof greeting === "string" && greeting.trim() ? { greeting: greeting.trim().slice(0, MAX_GREETING_LENGTH) } : {}),
  };
}

export interface BotMountOptions {
  agent?: BotAgentConfig;
  readOnly?: boolean;
  /** An empty chat waits behind a "Start chatting" button; nothing is asked of Services before it. */
  waitForStart?: boolean;
  /** With `waitForStart`: the host's picture and greeting for the entry page. */
  welcome?: BotWelcome;
  /** A spot inside a normal page (not a host app): unmounting gives the floating assistant back. */
  inline?: boolean;
}

export interface BotEmbedApi {
  mount: (element: HTMLElement, options?: BotMountOptions) => () => void;
  newChat: () => void;
  openChat: (id: number) => void;
  load: (messages: unknown[]) => void;
  onChange: (listener: (change: BotEmbedChange) => void) => () => void;
  openSettings: () => void;
  registerPage: (page: BotPage) => () => void;
  setQuestions: (questions: BotQuestion[]) => void;
  canAsk: () => boolean;
  ask: (question?: string) => boolean;
}

declare global {
  interface Window {
    reinventwpBotApi?: BotEmbedApi;
  }
}

export const EMBED_READY_EVENT = "reinventwp-bot:ready";

let host: HTMLElement | null = null;
let hosted = false;
/** The host only shows conversations (load); nothing can be asked. */
let readOnly = false;
/** The host wants an empty chat to wait behind "Start chatting". */
let waitForStart = false;
/** The waiting host's picture and greeting for the entry page. */
let welcome: BotWelcome | null = null;
/** The host is a spot inside a normal page: once it unmounts, the page counts as not hosted again. */
let inline = false;
/**
 * The last conversation a host loaded, handed to the chat when it subscribes: the API exists as soon as bot.js runs,
 * but the chat subscribes a moment later, so a load() in between would be lost.
 */
let lastLoad: unknown[] | null = null;
/** Agent config from the host, used when the page printed none. */
let hostAgent: BotAgentConfig | undefined;
const openChatListeners = new Set<(id: number) => void>();
const hostListeners = new Set<Listener>();
const newChatListeners = new Set<Listener>();
const loadListeners = new Set<(messages: unknown[]) => void>();
const changeListeners = new Set<(change: BotEmbedChange) => void>();
const settingsListeners = new Set<Listener>();
/** The floating chat, waiting for a question a page hands over (ask). */
const askListeners = new Set<(question: string) => void>();
/** True while the floating assistant shows on this page and can be opened (Bot sets it). */
let askable = false;
/** The longest question a page may put in the field. */
const MAX_ASK_LENGTH = 2000;
/** Admin pages open now that gave the assistant tools. */
const pages = new Set<BotPage>();

const setHost = (element: HTMLElement | null) => {
  host = element;
  if (element) hosted = true;
  else if (inline) hosted = false;
  hostListeners.forEach((listener) => listener());
};

export const embedStore = {
  /** The element the chat is drawn into, or null for the floating panel. */
  host: () => host,
  /** True once any host has mounted on this page. */
  hosted: () => hosted,
  /** The agent config a host passed to mount(), if any. */
  agent: () => hostAgent,
  /** True while a host that only shows conversations is mounted. */
  readOnly: () => readOnly,
  /** True while the mounted host wants an empty chat to wait behind "Start chatting". */
  waitForStart: () => waitForStart,
  /** The waiting host's picture and greeting for the entry page, or null. */
  welcome: () => welcome,
  /** True while the chat sits in a spot of a normal page: it then keeps its own header. */
  inline: () => inline,
  /** The tools the open admin pages give the assistant (names already carry the plugin's slug). */
  pageTools(): PageTool[] {
    return Array.from(pages).flatMap((page) => page.tools);
  },
  /** Bot says whether the floating assistant can be opened here now (shown on this page, service on, no host). */
  setAskable(value: boolean) {
    askable = value;
  },
  onAsk(listener: (question: string) => void) {
    askListeners.add(listener);
    return () => {
      askListeners.delete(listener);
    };
  },
  onOpenSettings(listener: Listener) {
    settingsListeners.add(listener);
    return () => {
      settingsListeners.delete(listener);
    };
  },
  onOpenChat(listener: (id: number) => void) {
    openChatListeners.add(listener);
    return () => {
      openChatListeners.delete(listener);
    };
  },
  subscribe(listener: Listener) {
    hostListeners.add(listener);
    return () => {
      hostListeners.delete(listener);
    };
  },
  onNewChat(listener: Listener) {
    newChatListeners.add(listener);
    return () => {
      newChatListeners.delete(listener);
    };
  },
  onLoad(listener: (messages: unknown[]) => void) {
    loadListeners.add(listener);
    if (lastLoad) listener(lastLoad);
    return () => {
      loadListeners.delete(listener);
    };
  },
  /** Tells the host about a change (Bot calls it whenever the conversation changes). */
  emitChange(change: BotEmbedChange) {
    changeListeners.forEach((listener) => listener(change));
  },
};

/** Publishes window.reinventwpBotApi and tells a host page that is already waiting. */
export function installEmbedApi(): void {
  window.reinventwpBotApi = {
    mount(element, options) {
      if (options?.agent && !window.reinventwpBotAgent) hostAgent = options.agent;
      readOnly = options?.readOnly === true;
      waitForStart = options?.waitForStart === true && !readOnly;
      welcome = waitForStart ? readWelcome(options?.welcome) : null;
      inline = options?.inline === true;
      setHost(element);
      return () => {
        if (host !== element) return;
        readOnly = false;
        waitForStart = false;
        welcome = null;
        lastLoad = null;
        setHost(null);
        inline = false;
      };
    },
    newChat() {
      newChatListeners.forEach((listener) => listener());
    },
    openChat(id) {
      if (Number.isInteger(id) && id > 0) openChatListeners.forEach((listener) => listener(id));
    },
    load(messages) {
      if (!Array.isArray(messages)) return;
      lastLoad = messages;
      loadListeners.forEach((listener) => listener(messages));
    },
    onChange(listener) {
      changeListeners.add(listener);
      return () => {
        changeListeners.delete(listener);
      };
    },
    openSettings() {
      settingsListeners.forEach((listener) => listener());
    },
    setQuestions(questions) {
      questionStore.set(questions);
    },
    canAsk() {
      return askable && askListeners.size > 0;
    },
    ask(question) {
      if (!askable || askListeners.size === 0) return false;
      const text = typeof question === "string" ? question.trim().slice(0, MAX_ASK_LENGTH) : "";
      askListeners.forEach((listener) => listener(text));
      return true;
    },
    registerPage(page) {
      // Only well-formed tools, named "<plugin>/<action>" like WordPress abilities, and only for this plugin.
      const tools = Array.isArray(page?.tools)
        ? page.tools.filter((tool) => typeof tool?.run === "function" && typeof tool.name === "string" && tool.name.startsWith(`${page.app}/`) && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(tool.name))
        : [];
      const entry: BotPage = { app: String(page?.app ?? ""), tools };
      pages.add(entry);
      return () => {
        pages.delete(entry);
      };
    },
  };
  window.dispatchEvent(new Event(EMBED_READY_EVENT));
}
