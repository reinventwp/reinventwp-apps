import { useCallback, useEffect, useRef, useState } from "react";
import { APP_CHANGED, announceApp } from "../appSwitch";
import strings from "../strings";
import type { HubApp } from "../types";
import {
  appName,
  approvalText,
  askRequest,
  compactSteps,
  fetchAgentTools,
  askedElsewhere,
  historyContent,
  knownChanges,
  MAX_STEPS,
  questionBody,
  runAgentLoop,
  runAgentTool,
  pluginSwitches,
  settleOptionalSteps,
  mergeRepeats,
  turnId,
  turnOnAgentTools,
  turnOnText,
  cardKinds,
  stepLine,
  UNDO_TOOL,
  undoCardText,
  type AssistantReply,
  type StepView,
} from "./agent";
import { chatsApi, chatsConfig } from "./chats";
import { asksNewAlt, asksRetouch, MAX_RETOUCH, notRetouched, readImages, RETOUCH_EDGE, RETOUCH_MAX_BYTES, retouchBudget, retouchPick, type ChatImage, type ImageLock, type RetouchSource } from "./chatImages";
import { imageSrc, shrinkForRetouch, type PreparedImage } from "./images";
import { keepImages, lightImages, restoreImages } from "./imageStore";
import { fileSummary, type PreparedFile } from "./textFile";
import { newChat, questionSession } from "./visitor";
import { fetchUsage, readUsage, type AssistantUsage } from "./usage";
import { embedStore } from "./embed";
import { isCutReply, readAskReplyOnce } from "./askStream";
import { readTiming, type AnswerTimings, type RoundTiming } from "./timings";
import { labelOf, pageLabel, safePageContext, safePageSnapshot, visible, type PageContext } from "./pageContext";
import type { AgentStep, AgentTool, AgentToolCall, BotAgentConfig, BotConfig, PageTool } from "./types";
import { namedImages, restGetter, siteImagesFor } from "./siteImages";
import { editorDirty, guardOpenPost, openPost, savedPostFetcher, withNote, type OpenPostWin } from "./openPost";
import { holdStaleSave, savedSettings, staleFields } from "./staleFields";
import { skipNextViewTransition } from "./viewTransitions";
import {
  clearOutline,
  answerLine,
  finishedLine,
  formsDirty,
  rememberForms,
  isPageAction,
  namedControl,
  menuNameOf,
  noticesOf,
  PAGE_ACTION_TOOLS,
  PENDING_KEY,
  pageNameOf,
  rememberReading,
  runPageAction,
  settle as settlePage,
  stayedOrLeft,
  takePending,
  writePending,
  type PageRunDeps,
} from "./pageActions";
import { readModeState, type AgentMode } from "./useAgentMode";

/** A settings screen of a suggested app; its card links straight to it. */
export interface AssistantSetting {
  id: string;
  name: string;
  /** "Podcast & Export Audio › Podcast RSS" */
  location: string;
  /** The app's settings page `path` parameter. */
  path: string;
}

export interface AssistantSuggestion {
  slug: string;
  title: string;
  reason: string;
  /** The plugin's square icon, a full URL (task #1245); older Services answers and saved chats have none. */
  icon?: string;
  setting?: AssistantSetting;
}

/** A reinventwp.com section the answer is based on; Services builds the title and link. */
export interface AssistantSource {
  id: string;
  title: string;
  url: string;
}

/** One website search behind an answer: the user's question first, then the assistant's own keywords. */
export interface AssistantSearch {
  /** reinventwp.com (pages and readmes), or an installed app's settings screens. */
  where: "website" | "settings";
  plugin?: string;
  by: "question" | "assistant";
  query: string;
  /** Sections this search found first (ids into `AssistantResearch.sections`). */
  sections: string[];
  /** Sections it returned in total, including ones already read. */
  found: number;
}

/** What the assistant searched and read before answering. */
export interface AssistantResearch {
  searches: AssistantSearch[];
  /** A setting has no url; its link is built from the app's settings page and `path`. */
  sections: Array<{ id: string; page: string; heading: string; url: string; plugin?: string; path?: string }>;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** When it was sent (ms); chats from before times were kept have none. */
  at?: number;
  /** The admin screen a question was asked on (pageLabel), so history can tell screens apart. */
  page?: string;
  /** Small previews of the screenshots the user attached (kept in sessionStorage). */
  images?: string[];
  /** The shrunk screenshots, for viewing full size; in memory only, so not after a reload. */
  full?: string[];
  /** A text file the user attached: its name and what was sent ("newest 400 lines · 3 private values hidden"). */
  file?: { name: string; summary: string };
  /** The text that was sent, in memory only. */
  fileText?: string;
  /** The answer asks for the feedback form under it; `feedbackSent` once it was sent. */
  form?: "feedback";
  feedbackSent?: boolean;
  suggestions?: AssistantSuggestion[];
  sources?: AssistantSource[];
  research?: AssistantResearch;
  /** An error shown in the chat; never sent back as history. */
  failed?: boolean;
  /** What the assistant did on the site for this answer (wp-admin), one line per tool run. */
  steps?: StepView[];
  /** Still working through tool calls; the answer replaces `content` when it arrives. */
  working?: boolean;
  /** What the answer took (Services' done.timing per round); shown under it with the "Show timings" setting. */
  timings?: AnswerTimings;
  /** A question that sent the post's images to retouch: how many went, and which were too big to send. */
  /** `picked`: they came from the Media Library picker, not the post (the bubble says so). */
  retouch?: { sent: number; skipped: string[]; picked?: boolean };
  /** Images the assistant made or retouched (chatImages.ts); stored without their pictures, which IndexedDB keeps (imageStore.ts). */
  madeImages?: ChatImage[];
  /** The site asked for an image without the Suite Pass: the locked card. */
  imageLock?: ImageLock;
  /** A change waiting for the admin's Approve or Decline, or ("turn_on") a switched-off tool waiting for Turn it on. */
  approval?: { id: string; text: string; kind?: "approve" | "turn_on" };
}

/** The reply while it is written: Services' stage ("docs", "model"…) and the answer's words so far. */
export interface LiveReply {
  stage: string | null;
  text: string;
  /** This question sent images to retouch: the "image" stage reads "Retouching…" instead of "Making the image…". */
  retouching?: boolean;
}

const NO_LIVE: LiveReply = { stage: null, text: "" };

/**
 * The post's images a question asks to retouch, fetched from this site and shrunk (CHATBOT:IMAGE_TOOLS); `taken` is
 * what the attached screenshots already use. Services never fetches the site's addresses, so the hub sends them.
 */
async function retouchSources(question: string, images: NonNullable<NonNullable<ReturnType<typeof safePageContext>>["post"]>["images"], taken: number, fromLibrary = false): Promise<{ sources: RetouchSource[]; skipped: string[] }> {
  const picked = retouchPick(question, images ?? [], fromLibrary).slice(0, MAX_RETOUCH);
  if (!picked.length) return { sources: [], skipped: [] };
  const name = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() ?? "image");
  const shrunk = await Promise.all(
    picked.map(async (image) => {
      const title = image.alt || name(image.url);
      try {
        const response = await fetch(new URL(image.url, window.location.href).href, { credentials: "same-origin" });
        const small = response.ok ? await shrinkForRetouch(await response.blob(), RETOUCH_EDGE, RETOUCH_MAX_BYTES) : null;
        return small ? { id: image.id, url: image.url, title, data: small.data, bytes: small.bytes } : { url: image.url, title, data: "", bytes: Infinity };
      } catch {
        // Another site's image the browser may not read (CORS), or offline: named as not sent.
        return { url: image.url, title, data: "", bytes: Infinity };
      }
    }),
  );
  const { sent, skipped } = retouchBudget(shrunk, taken);
  return { sources: sent.map(({ bytes: _bytes, ...source }) => source), skipped };
}

const STORAGE_KEY = "reinventwp_apps_assistant";
/** The saved chat (AI Agent) this tab's conversation belongs to, so a reload keeps saving into it. */
const CHAT_KEY = "reinventwp_apps_assistant_chat";
/** Wait this long after an answer before saving it, so a quick follow-up saves once. */
const SAVE_DELAY_MS = 700;

function readChatId(): number | null {
  try {
    const value = Number(sessionStorage.getItem(CHAT_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeChatId(id: number | null): void {
  try {
    if (id) sessionStorage.setItem(CHAT_KEY, String(id));
    else sessionStorage.removeItem(CHAT_KEY);
  } catch {
    // Without storage a reload starts a new saved chat.
  }
}

/** What is saved: no full-size screenshots or file texts (memory only), no unfinished state; made images without their pictures (imageStore). */
function savable(messages: ChatMessage[]): ChatMessage[] {
  return lightImages(messages.filter((message) => !message.working).map(({ full: _full, fileText: _fileText, approval: _approval, ...message }) => message));
}
/** Turns sent with each question (the service keeps at most 6). */
const HISTORY_TURNS = 6;

function load(): ChatMessage[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved.map(settle) : [];
  } catch {
    return [];
  }
}

/** A reload stops tool runs: an unfinished answer keeps its steps and says it stopped. */
function settle(message: ChatMessage): ChatMessage {
  if (!message.working && !message.approval) return message;
  const { working: _working, approval: _approval, ...rest } = message;
  return { ...rest, content: rest.content || strings.ask_agent_interrupted };
}

/** Messages as sessionStorage keeps them: big in-memory parts left out (made images' pictures go to imageStore). */
function storable(messages: ChatMessage[]) {
  return lightImages(messages.map(({ full: _full, fileText: _fileText, ...message }) => message));
}

/** The admin's mode, read from AI Agent now (page actions); Manual when it can't be read or doesn't work yet. */
async function currentMode(agent: BotAgentConfig): Promise<AgentMode> {
  if (!agent.mode) return "manual";
  try {
    const response = await fetch(agent.mode, { credentials: "include", headers: { "X-WP-Nonce": agent.nonce } });
    const state = readModeState(response.ok ? await response.json() : null);
    return state?.ready ? state.mode : "manual";
  } catch {
    return "manual";
  }
}

/** Chats whose first page-action card already carried the warning. */
const warnedChats = new Set<number>();

/** The site's tools, fetched once per page; null when AI Agent doesn't offer any. */
let agentTools: Promise<AgentTool[] | null> | null = null;

// An app activated or deactivated on the hub brings or takes away its abilities: fetch them again on the next question.
if (typeof window !== "undefined") {
  window.addEventListener(APP_CHANGED, () => {
    agentTools = null;
  });
}

function loadAgentTools(agent: BotAgentConfig): Promise<AgentTool[] | null> {
  agentTools ??= fetchAgentTools(agent)
    .then((tools) => (tools.length ? tools : null))
    .catch(() => null);
  return agentTools;
}

/** Runs a tool the open admin page gave the assistant; a failure becomes the error the model is told. */
async function runPageTool(tool: PageTool, call: AgentToolCall): Promise<{ result: unknown; error?: string }> {
  try {
    return { result: (await tool.run(call.input)) ?? null };
  } catch (error) {
    return { result: null, error: error instanceof Error && error.message ? error.message : strings.ask_agent_error };
  }
}

/** Puts `patch` on the answer being worked on (the last message), or starts it. */
function patchWorking(current: ChatMessage[], patch: Partial<ChatMessage>): ChatMessage[] {
  const last = current[current.length - 1];
  if (last?.working) return [...current.slice(0, -1), { ...last, ...patch }];
  return [...current, { role: "assistant", content: "", at: Date.now(), working: true, ...patch }];
}

/** The finished answer: replaces the one being worked on, or is added. */
/**
 * A failed answer's text: when the working answer's tools already did something, the plain "couldn't answer" would
 * read as if nothing happened (run 3, case 69: the undo worked, then the answer never came), so it says they're done.
 */
export function failedContent(last: ChatMessage | undefined, said: string, errorText: string): string {
  const ran = Boolean(last?.working && last.steps?.some((step) => step.status === "done"));
  return ran && said === errorText ? strings.ask_error_after_steps : said;
}

function finish(current: ChatMessage[], message: ChatMessage): ChatMessage[] {
  const last = current[current.length - 1];
  return last?.working ? [...current.slice(0, -1), { ...message, steps: message.steps ?? last.steps }] : [...current, message];
}

/**
 * The assistant conversation. It lives only in this tab (sessionStorage); each question
 * sends the last few turns, where it was asked (surface and page) and, in WordPress, this
 * site's Reinvent WP apps (slug, state, version) to Reinvent WP Services, which stores nothing.
 */
/** `active` false: the usage is not read yet (wp-admin, before the admin opens the assistant). */
export default function useAssistant(config: BotConfig, errorText: string, apps: HubApp[], agentConfig?: BotAgentConfig, active = true, persist = true) {
  const { url, surface, page } = config;
  const [messages, setMessages] = useState<ChatMessage[]>(load);
  // The messages now, for saving the chat at once before a page action loads another page.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [loading, setLoading] = useState(false);
  /** The tool running now ("List unused media"), shown while waiting. */
  const [running, setRunning] = useState<string | null>(null);
  // The reply as it is written (askStream.ts): the live stage and the answer's words so far.
  const [live, setLive] = useState<LiveReply>(NO_LIVE);
  const approvalRef = useRef<((approved: boolean) => void) | null>(null);
  // Tools never run on reinventwp.com.
  const agent = surface === "wp-admin" ? agentConfig : undefined;
  // With AI Agent active, every finished answer is saved in WordPress (see chats.ts).
  const chats = chatsConfig(agent);
  const [chatId, setChatIdState] = useState<number | null>(readChatId);
  const chatIdRef = useRef(chatId);
  /** The JSON last saved or opened, so the same conversation is never saved twice. */
  const savedRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  /** Bumped after each save, so lists (the history dialog, AI Agent's sidebar) refresh. */
  const [savedAt, setSavedAt] = useState(0);
  // The usage ring (usage.ts): read once, then from every answer, and again after a refused question.
  const [usage, setUsage] = useState<AssistantUsage | null>(null);
  // Keyed on the strings, so a host page passing a fresh config object doesn't fetch again.
  const usageUrl = agent?.usage;
  const usageNonce = agent?.nonce ?? "";
  const refreshUsage = useCallback(() => {
    const via = usageUrl ? { tools: "", run: "", nonce: usageNonce, usage: usageUrl } : undefined;
    void fetchUsage({ url }, via).then((value) => value && setUsage(value));
  }, [url, usageUrl, usageNonce]);
  useEffect(() => {
    if (active) refreshUsage();
  }, [active, refreshUsage]);

  const setChatId = useCallback((id: number | null) => {
    chatIdRef.current = id;
    setChatIdState(id);
    writeChatId(id);
  }, []);

  useEffect(() => {
    if (!chats || loading || !messages.length) return undefined;
    const toSave = savable(messages);
    const json = JSON.stringify(toSave);
    if (!toSave.length || json === savedRef.current) return undefined;
    const timer = window.setTimeout(async () => {
      if (savingRef.current) return;
      savingRef.current = true;
      savedRef.current = json;
      try {
        const id = chatIdRef.current;
        if (id) await chatsApi.update(chats, id, { messages: toSave });
        else setChatId((await chatsApi.create(chats, toSave)).id);
        setSavedAt(Date.now());
      } catch (error) {
        savedRef.current = null;
        console.error("Reinvent WP Assistant: saving the chat failed", error);
      } finally {
        savingRef.current = false;
      }
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chats is rebuilt from agent each render; its values are what matter.
  }, [chats?.chats, chats?.nonce, loading, messages, setChatId]);

  // A read-only host (a chat log) shows someone else's conversation: never store it as this tab's chat, and go back
  // to this tab's own conversation when it closes.
  const persistRef = useRef(persist);
  useEffect(() => {
    if (persistRef.current === persist) return;
    persistRef.current = persist;
    if (persist) setMessages(load());
  }, [persist]);

  // Made images come back without their pictures (a reload, a chat opened from history): put them back from this
  // browser (imageStore.ts); one no longer kept shows its Media Library copy, or a line.
  useEffect(() => {
    const bare = (image: ChatImage) => !image.src && !image.lost;
    if (!messages.some((message) => message.madeImages?.some(bare))) return undefined;
    let live = true;
    void restoreImages(messages).then((restored) => {
      if (!live) return;
      const byKey = new Map(restored.flatMap((message) => message.madeImages ?? []).map((image) => [image.key, image]));
      setMessages((current) =>
        current.map((message) => (message.madeImages?.some(bare) ? { ...message, madeImages: message.madeImages.map((image) => (bare(image) && byKey.get(image.key)) || image) } : message)),
      );
    });
    return () => {
      live = false;
    };
  }, [messages]);

  useEffect(() => {
    if (!persistRef.current) return;
    try {
      // Full-size screenshots stay in memory; storage keeps the small previews only.
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(storable(messages)));
    } catch {
      // Private mode or full storage: the chat still works for this page view.
    }
  }, [messages]);

  // The page's fields as WordPress' scripts left them when it finished loading: "unsaved" means changed since then
  // (formsDirty; the operator's "bring me there" in Bypass asked about unsaved changes on an untouched Posts list).
  useEffect(() => {
    if (surface !== "wp-admin" || typeof window === "undefined") return undefined;
    const take = () => window.setTimeout(() => rememberForms(document, document.getElementById("reinventwp-bot")), 0);
    if (document.readyState === "complete") {
      take();
      return undefined;
    }
    window.addEventListener("load", take, { once: true });
    return () => window.removeEventListener("load", take);
  }, [surface]);

  // A page action that loaded this page (pageActions.ts): its step ends with what the new page says. The model isn't
  // called again by itself; the admin asks the next thing.
  useEffect(() => {
    if (surface !== "wp-admin" || typeof window === "undefined") return;
    const pending = takePending(window.sessionStorage);
    if (!pending) return;
    const page = pageNameOf(document, document.title);
    const notices = noticesOf(document);
    const line = finishedLine(pending, page, notices);
    // The answer says what happened in full (what was saved, where a trashed post went); the step keeps its line.
    const answer = answerLine(pending, page, notices);
    setMessages((current) =>
      current.map((message) =>
        message.steps?.some((step) => step.id === pending.stepId)
          ? { ...message, content: answer, steps: message.steps.map((step) => (step.id === pending.stepId ? { ...step, text: line, status: "done" } : step)) }
          : message,
      ),
    );
  }, [surface]);

  const send = useCallback(
    async (text: string, images: PreparedImage[] = [], file: PreparedFile | null = null) => {
      const question = text.trim();
      if ((!question && !images.length && !file) || loading) return;
      // What the admin sees on the open page, read at the start and again after each page action (pageActions.ts):
      // the controls' ids name the elements of the reading that was sent.
      const snapshot = surface === "wp-admin" ? safePageSnapshot() : null;
      let context: PageContext | null = snapshot?.context ?? null;
      let elements: Map<string, Element> = snapshot?.elements ?? new Map();
      const page = pageLabel(context);
      // Earlier screenshots and files aren't sent again; the history only says one was there.
      const history = messages
        .filter((message) => !message.failed)
        .slice(-HISTORY_TURNS)
        .map(({ role, content, images: attached, file: sent, steps, page: askedOn }) => ({
          role,
          content: [askedElsewhere(historyContent(content, steps), askedOn, page), attached?.length ? "(image)" : "", sent ? `(file: ${sent.name})` : ""].filter(Boolean).join(" "),
        }));
      setMessages((current) => [
        ...current,
        {
          role: "user",
          content: question,
          at: Date.now(),
          ...(page && { page }),
          ...(images.length && { images: images.map((image) => image.preview), full: images.map(imageSrc) }),
          ...(file && { file: { name: file.name, summary: fileSummary(file) }, fileText: file.text }),
        },
      ]);
      setLoading(true);
      // A field the last answer outlined stays outlined until the next question (or a click on the page).
      clearOutline();
      // Images (CHATBOT:IMAGE_TOOLS, wp-admin with AI Agent): the post's images this question asks to retouch go
      // along, shrunk; the answer's images are kept from every round (one made before a site tool call too).
      const imageTools = surface === "wp-admin" && Boolean(agent);
      // Which images a retouch is about: those picked from the Media Library, else the ones the question names by post
      // or attachment id (from any screen, siteImages.ts), else the open post's.
      const picked = images.flatMap((image) => (image.library ? [{ id: image.library.id, url: image.library.url, alt: image.library.title }] : []));
      const named = imageTools && agent && !picked.length ? await siteImagesFor(question, restGetter(agent)) : null;
      // A post named by id: a retouch of its picture can be put back into it with Replace (not only from its editor).
      const namedPost = named && !namedImages(question).attachments.length ? namedImages(question).post : undefined;
      // "retouch this" with a picked image: the pick names the picture (run 4 re-test, case 59 said it didn't come through).
      const fromLibrary = picked.length > 0 && asksRetouch(question, true);
      const retouchFrom = fromLibrary ? picked : (named ?? context?.post?.images);
      // Library picks that go to retouch aren't sent a second time as screenshots.
      const sentImages = retouchFrom === picked && picked.length ? images.filter((image) => !image.library) : images;
      const screenshotBytes = sentImages.reduce((sum, image) => sum + Math.ceil((image.data.length * 3) / 4), 0);
      const retouch = imageTools ? await retouchSources(question, retouchFrom, screenshotBytes, fromLibrary) : { sources: [], skipped: [] };
      // Sent until they come back retouched: one retouch per picture per question (run 4, case 59).
      let toRetouch = retouch.sources;
      if (retouch.sources.length || retouch.skipped.length) {
        setMessages((current) => current.map((message, index) => (index === current.length - 1 && message.role === "user" ? { ...message, retouch: { sent: retouch.sources.length, skipped: retouch.skipped, ...(fromLibrary && { picked: true }) } } : message)));
      }
      const made: ChatImage[] = [];
      let lock: ImageLock | undefined;
      const imagesSoFar = (): Pick<ChatMessage, "madeImages" | "imageLock"> => ({ ...(made.length && { madeImages: [...made] }), ...(lock && { imageLock: lock }) });
      // "Show timings": the seconds the admin waits, and every Services round's own timing (streamed replies only).
      const started = Date.now();
      const rounds: RoundTiming[] = [];
      let firstWords: number | undefined;
      let waited = 0;
      const timed = (): AnswerTimings => ({
        seconds: (Date.now() - started - waited) / 1000,
        rounds,
        ...(firstWords !== undefined && { firstWords }),
        ...(waited && { approveWait: waited / 1000 }),
      });
      /** The admin's time on an Approve or Turn it on card, kept out of the assistant's seconds. */
      const waiting = async <T,>(answer: Promise<T>): Promise<T> => {
        const at = Date.now();
        try {
          return await answer;
        } finally {
          waited += Date.now() - at;
        }
      };
      // The open admin page's own tools (embed.ts registerPage) and the site's tools (AI Agent's abilities). A plugin
      // registers the same tools both ways; on its own page the page tool wins, because it works on the page's live
      // state and save (the server one would leave the page showing old values, and its Save would write them back).
      const siteTools = agent ? await loadAgentTools(agent) : null;
      const pageTools = surface === "wp-admin" ? embedStore.pageTools() : [];
      // Page actions: with AI Agent 1.1.0 (it keeps the mode they follow).
      const actionTools = agent?.mode ? PAGE_ACTION_TOOLS : [];
      const merged = [...pageTools, ...actionTools, ...(siteTools ?? []).filter((tool) => !pageTools.some((item) => item.name === tool.name))];
      const tools = merged.length ? merged : null;
      const pageTool = (name: string) => pageTools.find((tool) => tool.name === name);
      /** One request to Services (through AI Agent's bot/ask when it's there); with site tools, the steps so far go along. */
      const ask = async (steps: AgentStep[], sent: AgentTool[] | null = tools): Promise<AssistantReply> => {
        // The ids in this request's page context are the ones the model's page actions will name.
        rememberReading(context, elements);
        const [askUrl, init] = askRequest(
          url,
          agent,
          JSON.stringify(
            questionBody({
              question,
              history,
              images: sentImages.map(({ media_type, data }) => ({ media_type, data })),
              file,
              surface,
              // reinventwp.com navigates without reloading, so read the page the question is asked on.
              page: surface === "website" ? window.location.pathname : page,
              session: surface === "website" ? questionSession() : null,
              context,
              apps,
              imageTools,
              retouch: toRetouch,
              // Older results are compacted so a long run (big settings lists, repeated scans) stays small.
              // Only the tools that fit (agent.ts firstTools / pickedTools); every step's tool is among them.
              agent: sent && { tools: sent, steps: compactSteps(steps) },
            }),
          ),
        );
        setLive({ ...NO_LIVE, retouching: toRetouch.length > 0 });
        const reply = await readAskReplyOnce(() => fetch(askUrl, init), {
          stage: (stage) => setLive((current) => ({ ...current, stage })),
          delta: (text) => {
            if (firstWords === undefined) firstWords = (Date.now() - started - waited) / 1000;
            setLive((current) => ({ ...current, text: current.text + text }));
          },
          reset: () => setLive((current) => ({ ...current, text: "" })),
        }).catch(() => {
          throw new Error(errorText);
        });
        setLive(NO_LIVE);
        const response = { ok: reply.ok, status: reply.status };
        const body = reply.body;
        if (!response.ok || !body?.data) {
          // A refused question (the limit) changes nothing, but the ring should show why.
          if (response.status === 429) refreshUsage();
          // Cut twice: the usual line, which says so when steps already ran (failedContent).
          if (isCutReply(reply)) throw new Error(errorText);
          throw new Error(body?.message || errorText);
        }
        const timing = readTiming(body.timing);
        if (timing) rounds.push(timing);
        const answered = readUsage(body.data.usage);
        if (answered) setUsage(answered);
        const got = readImages(body.data, retouch.sources, window.location.origin);
        // Kept in this browser for a reload or the chat reopened from history (imageStore.ts).
        if (got.images.length) void keepImages(got.images);
        if (got.images.length || got.lock) {
          // A retouch keeps the post's alt text on Replace unless this question asked for new alt text.
          const newAlt = asksNewAlt(question);
          made.push(...got.images.map((image) => ({ ...image, ...(newAlt && { newAlt: true }), ...(namedPost && image.before?.id && { postId: namedPost }) })));
          toRetouch = notRetouched(toRetouch, made);
          lock = got.lock ?? lock;
          // A round that goes on to a site tool: the images show at once, on the answer being worked on.
          if (body.data.tool_calls) setMessages((current) => patchWorking(current, imagesSoFar()));
        }
        return body.data;
      };
      const skipRoot = () => document.getElementById("reinventwp-bot");
      /** Undoes the transition skip of a page change that didn't happen (viewTransitions.ts). */
      let keepTransition: (() => void) | null = null;
      const pageDeps: PageRunDeps | null = agent?.mode
        ? {
            env: { labelOf: (element) => labelOf(element, document), visible, here: new URL(window.location.href), pageName: () => pageNameOf(document, context?.title ?? ""), skip: skipRoot(), self: agent?.self },
            mode: () => currentMode(agent),
            unsaved: () => {
              const win = window as unknown as OpenPostWin;
              const post = openPost(win);
              return (post ? editorDirty(win, post) : false) || formsDirty(document, skipRoot());
            },
            counts: { question: 0, steps: new Map() },
            firstCard: () => {
              const key = messagesRef.current[0]?.at ?? started;
              if (warnedChats.has(key)) return false;
              warnedChats.add(key);
              return true;
            },
            reread: () => {
              const fresh = safePageSnapshot();
              context = fresh?.context ?? null;
              elements = fresh?.elements ?? new Map();
              return context;
            },
            latest: () => context,
            notices: () => noticesOf(document),
            leaving: (line, pending) => {
              // wp-admin's own page transition is skipped for every page change the hub makes, a page/click that
              // leaves or saves too, not only page/open: Chrome aborted it on the new page ("Transition was aborted
              // because of invalid state. Page already revealed", run 3, cases 72 and 76).
              keepTransition = skipNextViewTransition(window);
              writePending(window.sessionStorage, pending);
              if (!persistRef.current) return;
              // The chat as it will read after the load: this answer finished with the hub's own line.
              const current = messagesRef.current;
              const last = current[current.length - 1];
              // With its timing line like any answer (run 3, cases 72 and 76 had none).
              const done = last?.working
                ? [...current.slice(0, -1), { ...last, working: false, approval: undefined, content: line, timings: timed(), steps: [...(last.steps ?? []), { id: pending.stepId, name: pending.kind, text: line, status: "done" as const }] }]
                : current;
              try {
                sessionStorage.setItem(STORAGE_KEY, JSON.stringify(storable(done)));
              } catch {
                // Private mode: the chat shows "interrupted" after the load.
              }
            },
            stayed: () => {
              keepTransition?.();
              keepTransition = null;
              try {
                window.sessionStorage.removeItem(PENDING_KEY);
              } catch {
                // nothing kept
              }
            },
            waitStay: () => stayedOrLeft(window),
            settle: () => settlePage(document),
            navigate: (target) => window.location.assign(target.href),
            menuName: (target) => menuNameOf(document, target),
          }
        : null;
      const views = (steps: AgentStep[]) => steps.map((step) => stepLine(step, tools?.find((tool) => tool.name === step.name)));
      try {
        let reply: AssistantReply | null;
        let steps: StepView[] | undefined;
        let stopped = "";
        if (tools) {
          const outcome = await runAgentLoop({
            tools,
            pageTools: pageTools.map((tool) => tool.name),
            apps,
            question,
            screen: context?.screen ?? "",
            ask,
            run: async (call, approved, at, check) => {
              if (pageDeps && isPageAction(call.name)) return runPageAction(call, approved, at, Boolean(check), pageDeps);
              const own = pageTool(call.name);
              if (own) return runPageTool(own, call);
              if (!agent) return { result: null, error: strings.ask_agent_unknown };
              // A change to the post open in the editor: not over unsaved edits, and the editor reloads it after.
              const ran = await guardOpenPost(window as unknown as OpenPostWin, call, () => runAgentTool(agent, call, approved, at, check), savedPostFetcher(agent), check);
              // A setting saved that this page shows in a field: the step and the model say the page is stale, and the
              // page's own Save asks first (run 3, cases 68-69).
              const saved = !check && ran.approval === undefined && !ran.error ? savedSettings(call) : [];
              const stale = saved.length ? staleFields(document, saved, (element) => labelOf(element, document), skipRoot()) : [];
              if (!stale.length) return ran;
              holdStaleSave(stale);
              const labels = stale.map((field) => field.label);
              return { ...ran, stale: labels, result: withNote(ran.result, "page", strings.ask_agent_page_stale_note.replace("%s", labels.join(", "))) };
            },
            approve: (call, tool, siteText) =>
              waiting(new Promise<boolean>((resolve) => {
                approvalRef.current = resolve;
                // An undo names the change it undoes, from the chat's own lines (run 3: "Undo Change — change id 25").
                const text = undoCardText(call, knownChanges(messagesRef.current)) || siteText || pageTool(call.name)?.approval?.(call.input) || approvalText(tool, call, appName(call.name, apps));
                setMessages((current) => patchWorking(current, { approval: { id: call.id, text } }));
                // A page action's control stays outlined while its card waits (highlight first).
              })).finally(clearOutline),
            turnOn: async (call, tool, group) => {
              const named = group.length ? group : [tool];
              const yes = await waiting(new Promise<boolean>((resolve) => {
                approvalRef.current = resolve;
                const text = turnOnText(named);
                setMessages((current) => patchWorking(current, { approval: { id: call.id, text, kind: "turn_on" } }));
              }));
              if (!yes || !agent) return null;
              // The settings the card named (Create, Change) are switched on with the tools.
              const fresh = await turnOnAgentTools(agent, named.map((item) => item.name), cardKinds(named));
              // The next question starts from the new switches too.
              agentTools = Promise.resolve(fresh.length ? fresh : null);
              return fresh;
            },
            onProgress: (progress) => {
              setRunning(progress.running ? (tools.find((tool) => tool.name === progress.running?.name)?.label ?? progress.running.name) : null);
              setMessages((current) => patchWorking(current, { content: progress.message, steps: mergeRepeats(views(progress.steps)) }));
            },
          });
          // A plugin the assistant switched on or off: its cards (here and on the hub) and the tool list follow.
          for (const { slug, state } of pluginSwitches(outcome.steps)) {
            const app = apps.find((item) => item.slug === slug);
            if (app && app.state !== state) announceApp({ ...app, state });
          }
          // "Where is…" answered without page/show: the hub outlines the field the question names (run 3, case 66).
          if (outcome.reply && pageDeps && !outcome.steps.some((step) => step.name === "page/show")) {
            const control = namedControl(question, context?.controls ?? []);
            if (control?.id) {
              const call = { id: `show-${turnId()}`, name: "page/show", input: { id: control.id } };
              const shown = await runPageAction(call, false, undefined, false, pageDeps).catch(() => null);
              if (shown && !shown.error) outcome.steps.push({ ...call, result: shown.result ?? null, ...(shown.auto && { auto: shown.auto }) });
            }
          }
          reply = outcome.reply;
          steps = outcome.steps.length ? mergeRepeats(reply ? settleOptionalSteps(views(outcome.steps), outcome.steps, tools) : views(outcome.steps)) : undefined;
          if (outcome.stopped) stopped = [outcome.message, strings.ask_agent_stopped.replace("%d", String(MAX_STEPS))].filter(Boolean).join("\n\n");
        } else {
          reply = await ask([]);
        }
        const done: ChatMessage = reply
          ? { role: "assistant", content: String(reply.answer ?? ""), at: Date.now(), form: reply.form === "feedback" ? "feedback" : undefined, suggestions: reply.suggestions as AssistantSuggestion[] | undefined, sources: reply.sources as AssistantSource[] | undefined, research: reply.research as AssistantResearch | undefined, steps, timings: timed(), ...imagesSoFar() }
          : { role: "assistant", content: stopped, at: Date.now(), steps, timings: timed(), ...imagesSoFar() };
        setMessages((current) => finish(current, done));
      } catch (error) {
        const said = error instanceof Error && error.message ? error.message : errorText;
        // Tools already ran (run 3, case 69: the undo worked, then the answer never came): say they're done.
        setMessages((current) => finish(current, { role: "assistant", content: failedContent(current[current.length - 1], said, errorText), at: Date.now(), failed: true }));
      } finally {
        approvalRef.current = null;
        setRunning(null);
        setLive(NO_LIVE);
        setLoading(false);
      }
    },
    [agent, apps, errorText, loading, messages, page, refreshUsage, surface, url],
  );

  /** The admin's answer on the Approve card. */
  const answerApproval = useCallback((approved: boolean) => {
    const resolve = approvalRef.current;
    if (!resolve) return;
    approvalRef.current = null;
    setMessages((current) => current.map((message) => (message.approval ? { ...message, approval: undefined } : message)));
    resolve(approved);
  }, []);

  const reset = useCallback(() => {
    // On reinventwp.com the next question starts another conversation in the visitor's session.
    if (surface === "website") newChat();
    setMessages([]);
    savedRef.current = null;
    setChatId(null);
  }, [setChatId, surface]);

  /** Shows a saved conversation (a host page's chat history); unfinished tool runs are settled. */
  const loadSaved = useCallback((saved: ChatMessage[]) => setMessages(saved.map(settle)), []);

  /** Opens a saved chat (AI Agent): its messages replace the conversation, and new answers save into it. */
  const openChat = useCallback(
    async (id: number) => {
      if (!chats || loading) return;
      try {
        const chat = await chatsApi.get(chats, id);
        const saved = (Array.isArray(chat.messages) ? chat.messages : []) as ChatMessage[];
        savedRef.current = JSON.stringify(saved);
        setChatId(id);
        setMessages(saved.map(settle));
      } catch (error) {
        console.error("Reinvent WP Assistant: opening the chat failed", error);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the save effect.
    [chats?.chats, chats?.nonce, loading, setChatId],
  );

  /**
   * A step's Undo, in the chat (run 3: the link opened the MCP page, whose list had no Undo on an older admin build):
   * AI Agent's wp_undo_change for the journaled change, the click being the approval. Not over unsaved edits in the
   * open post, which reloads after (openPost.ts). Marks the step undone; answers "" or why it couldn't.
   */
  const undoChange = useCallback(
    async (changeId: number): Promise<string> => {
      if (!agent) return strings.ask_agent_unknown;
      const call = { id: `undo-${changeId}-${Date.now().toString(36)}`, name: UNDO_TOOL, input: { change_id: changeId } };
      const outcome = await guardOpenPost(window as unknown as OpenPostWin, call, () => runAgentTool(agent, call, true), savedPostFetcher(agent));
      // Switched off on the MCP page: the line links there (StepLines, ImageCard).
      if ("toolOff" in outcome && outcome.toolOff) return strings.ask_tool_off;
      if (outcome.error) return outcome.error === strings.ask_open_post_unsaved ? strings.ask_undo_open_post_unsaved : outcome.error;
      setMessages((current) =>
        current.map((message) =>
          message.steps?.some((step) => step.changeId === changeId) ? { ...message, steps: message.steps.map((step) => (step.changeId === changeId ? { ...step, undone: true } : step)) } : message,
        ),
      );
      return "";
    },
    [agent],
  );

  /** Marks a message's feedback form as sent, so it shows "sent" even after a reload. */
  const markFeedbackSent = useCallback((index: number) => {
    setMessages((current) => current.map((message, at) => (at === index ? { ...message, feedbackSent: true } : message)));
  }, []);

  return { messages, loading, running, live, send, reset, loadSaved, openChat, chats, chatId, savedAt, markFeedbackSent, answerApproval, usage, undoChange };
}
