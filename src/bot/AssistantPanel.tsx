import KeyboardReturnRoundedIcon from "@mui/icons-material/KeyboardReturnRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import KeyboardArrowDownRoundedIcon from "@mui/icons-material/KeyboardArrowDownRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ReplyRoundedIcon from "@mui/icons-material/ReplyRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  Collapse,
  chipClasses,
  IconButton,
  InputBase,
  Link,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import MediaPicker from "./MediaPicker";
import { suggestionIcon } from "./suggestionIcon";
import { restGetter, type LibraryImage } from "./siteImages";
import hubApps from "../apps";
import strings, { SOUL_PHRASES } from "../strings";
import { chipsOf, questionStore } from "./questions";
import { ApprovalCard, StepLines } from "./AgentSteps";
import { ImageCard, LockedImageCard } from "./ImageCard";
import AnswerMarkdown from "./AnswerMarkdown";
import AttachmentStrip, { FileChip } from "./AttachmentStrip";
import FeedbackForm from "./FeedbackForm";
import ImageViewer from "./ImageViewer";
import MessageActions from "./MessageActions";
import { useNow } from "./time";
import { imageSrc, MAX_IMAGES, prepareImage, type PreparedImage } from "./images";
import ResearchDetail from "./ResearchDetail";
import { LINK_SX } from "./linkStyle";
import { fileSummary, isTextFile, prepareTextFile, TEXT_EXTENSIONS, type PreparedFile } from "./textFile";
import TextViewer from "./TextViewer";
import ThinkingIndicator, { thinkingSteps } from "./ThinkingIndicator";
import PrivacyStory from "./PrivacyStory";
import { quoteText, roomFor, splitQuote, withQuote } from "./quote";
import UsageRing from "./UsageRing";
import ModeControl from "./ModeControl";
import type { AgentModeSetting } from "./useAgentMode";
import type { AssistantUsage } from "./usage";
import { NEUTRAL_BORDER } from "../theme";
import { BESIDE_DEFAULT_WIDTH, BESIDE_MIN_WIDTH, besideWidthForKey, clampBesideWidth, type BesideWidth, type PanelMode, type Placement } from "./placement";
import { SHIFT_MIN_WIDTH } from "./useShift";
import ButtonDialog from "./ButtonDialog";
import ChatHistory from "./ChatHistory";
import type { ChatsConfig } from "./chats";
import SoulIntro, { AGENT_BLUE, AGENT_SHIMMER } from "./SoulIntro";
import { agentLink } from "./agentLink";
import { HANDLE_CURSOR, HANDLES, useFloatingPanel, type Handle } from "./floating";
import type { HubApp } from "../types";
import type { BotAgentConfig, BotConfig } from "./types";
import type { AssistantSource, AssistantSuggestion, ChatMessage, LiveReply } from "./useAssistant";
import { timingLine } from "./timings";

/** Width of the panel on wide screens until the admin drags its edge (placement.ts); the page makes room for it. */
export const PANEL_WIDTH = BESIDE_DEFAULT_WIDTH;

/** Chat background: white, like the hub cards; the composer box keeps its border. */
const CHAT_BG = "#FFFFFF";

/** Header: a little darker than the chat, so the title bar reads as its own strip. */
const HEADER_BG = "#EEEEEB";
const HEADER_BG_HOVER = "#E4E4E0";

/** Space between the floating panel ("Over the page") and the window edges, in px. */
const FLOAT_GAP = 12;

/** AI Agent on WordPress.org: where to get it when this site can't install it from here. */

/** Embedded in a host page: fills the host's box, no frame of its own. */
const EMBEDDED_SX = {
  position: "relative",
  boxSizing: "border-box",
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  bgcolor: CHAT_BG,
  overflow: "hidden",
  color: "text.primary",
} as const;

/** Embedded, the composer sits in a centred column at most 760px wide, in line with the conversation. */
const COLUMN_PADDING = { xs: 2, sm: "max(16px, calc((100% - 760px) / 2))" } as const;

/** Stages that are work between the model's words (a picture, a search): shown even under text already written. */
export const WORKING_STAGES = ["image", "search_website", "search_settings"];

/** Services' live stage in words. */
export function stageText(stage: string, retouching = false): string {
  if (stage === "image") return retouching ? strings.ask_stage_retouch : strings.ask_stage_image;
  if (stage === "docs") return strings.ask_stage_docs;
  if (stage === "search_website") return strings.ask_stage_website;
  if (stage === "search_settings") return strings.ask_stage_settings;
  // The model opened a hidden block after a tool result: its text comes only when the turn ends (Services b96f550).
  if (stage === "working") return strings.ask_stage_working;
  return strings.ask_thinking;
}

interface AssistantPanelProps {
  apps: HubApp[];
  /** AI Agent's REST config (wp-admin): image cards save and set images through it. */
  agent?: BotAgentConfig;
  /** Where the bot runs; the feedback form reads its address and prefills from it. */
  config: BotConfig;
  /** In wp-admin the panel sits below the admin bar and the site's app list is sent. */
  surface: BotConfig["surface"];
  messages: ChatMessage[];
  loading: boolean;
  /** The site tool running now, shown while waiting. */
  running: string | null;
  /** The reply while Services writes it: its stage and the answer so far (streamed replies only). */
  live?: LiveReply;
  /** The admin's answer on an Approve card. */
  onApprove: (approved: boolean) => void;
  onSend: (text: string, images: PreparedImage[], file: PreparedFile | null) => void;
  onReset: () => void;
  /** Minimizes the panel back to the ask bar or the corner button. */
  onClose: () => void;
  onFeedbackSent: (index: number) => void;
  /** Where the closed assistant sits; changed in the settings dialog. */
  placement: Placement;
  onPlacementChange: (placement: Placement) => void;
  /** Whether the open panel sits beside the page (the page narrows) or over it. */
  panelMode: PanelMode;
  onPanelModeChange: (mode: PanelMode) => void;
  /**
   * Drawn inside a host page's layout (AI Agent's admin, see embed.ts) instead of floating: no
   * header (the host has its own), no drag or resize, the conversation in a centred column.
   */
  embedded?: boolean;
  /**
   * Embedded in a spot of a normal page (the Apps page's front desk) rather than in a host app: the panel keeps its
   * own header (title, history, new chat, settings), without dragging or the minimize button.
   */
  inline?: boolean;
  /** Chats saved in WordPress (AI Agent active): the header gets a history button. */
  chats?: ChatsConfig | null;
  /** The plan and its hourly and monthly use (usage.ts); the ring shows when it's known. */
  usage?: AssistantUsage | null;
  chatId?: number | null;
  savedAt?: number;
  onOpenChat?: (id: number) => void;
  /** Undoes a journaled change from a step's Undo, in the chat (useAssistant undoChange). */
  onUndo?: (changeId: number) => Promise<string>;
  /** Opens the assistant's settings (SettingsDialog, drawn by Bot.tsx); the header gets a gear. */
  onOpenSettings?: () => void;
  /** "Changes to your site" (AI Agent 1.1.0+ in wp-admin): Manual, Auto or Bypass, picked in the footer before the usage ring. */
  mode?: AgentModeSetting;
  /** Services said the assistant is off (asked when the panel opened): a line says so above the conversation. */
  offline?: boolean;
  /** Beside the page on a wide screen: the width the admin set by dragging the panel's left edge (Bot.tsx keeps it). */
  besideWidth?: BesideWidth;
  /** True while the admin drags that edge, so the page follows without easing. */
  onBesideResizing?: (resizing: boolean) => void;
  /** The "Show timings" debug setting (SettingsDialog). */
  showTimings?: boolean;
  /** Only shows a conversation (a chat log): no input, no reply button. */
  readOnly?: boolean;
  /** Text the chat field starts with: the page question the visitor clicked in the bar or balloon (questions.ts). */
  initialDraft?: string;
}

/** The AI Agent page on reinventwp.com; from wp-admin it carries UTM tags. */
function agentPageUrl(surface: BotConfig["surface"], content = "panel_title"): string {
  if (surface === "website") return "/ai-agent";
  return `https://reinventwp.com/ai-agent?utm_source=wp_admin&utm_medium=plugin_ui&utm_campaign=reinventwp_assistant&utm_content=${content}`;
}

/**
 * A suggested app, with the same Open / Activate / Install button as its card. When the answer
 * points to one of its settings and the app is active, the button opens that setting instead.
 */
function SuggestionCard({ suggestion, apps }: { suggestion: AssistantSuggestion; apps: HubApp[] }) {
  const app = apps.find((item) => item.slug === suggestion.slug);
  const settingHref = app && suggestion.setting ? hubApps.settingUrl(app, suggestion.setting.path) : "";
  const action =
    settingHref && suggestion.setting
      ? { href: settingHref, label: strings.go_to.replace("%s", suggestion.setting.name), variant: "contained" as const, install: false }
      : app
        ? hubApps.action(app)
        : null;
  // Task #1245: the plugin's icon left of the name; none (or a broken image) leaves the card as it was.
  const [iconFailed, setIconFailed] = useState(false);
  const icon = iconFailed ? "" : suggestionIcon(suggestion.icon);

  const heading = (
    <>
      <Typography variant="subtitle2" component="p">
        {app?.name ?? suggestion.title}
      </Typography>
      {suggestion.reason && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, fontSize: "0.9rem" }}>
          {suggestion.reason}
        </Typography>
      )}
    </>
  );

  return (
    <Box sx={{ border: NEUTRAL_BORDER, borderRadius: 2, p: 1.5, bgcolor: "#FFFFFF" }}>
      {icon ? (
        <Stack direction="row" spacing={1.25} alignItems="flex-start">
          <Box
            component="img"
            src={icon}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            onError={() => setIconFailed(true)}
            sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: "10px", objectFit: "cover", display: "block" }}
          />
          <Box sx={{ minWidth: 0 }}>{heading}</Box>
        </Stack>
      ) : (
        heading
      )}
      {suggestion.setting?.location && (
        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.75, color: "text.secondary" }}>
          <TuneRoundedIcon sx={{ fontSize: 15 }} />
          <Typography variant="caption" sx={{ fontSize: "0.8rem" }}>
            {suggestion.setting.location}
          </Typography>
        </Stack>
      )}
      {action && (
        <Button
          size="small"
          variant={action.variant}
          disableElevation
          href={action.href}
          title={settingHref ? suggestion.setting?.location : action.label}
          startIcon={action.install ? <DownloadRoundedIcon /> : undefined}
          sx={{ mt: 1 }}
        >
          {action.label}
        </Button>
      )}
      {!app && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
          {strings.coming_soon}
        </Typography>
      )}
    </Box>
  );
}

/** Links to the reinventwp.com sections the answer is based on, under a "Read more" toggle (open at first). */
function Sources({ sources, label, wpAdmin }: { sources: AssistantSource[]; label: string; wpAdmin: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <Box>
      <ButtonBase
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        sx={{ gap: 0.5, borderRadius: 1, px: 0.5, py: 0.25, ml: -0.5, color: "text.secondary", "&:hover, &:focus-visible": { color: "text.primary", bgcolor: "rgba(7, 21, 34, 0.04)" } }}
      >
        <Typography variant="caption" sx={{ fontSize: "0.8rem" }}>
          {label}
        </Typography>
        <KeyboardArrowDownRoundedIcon sx={{ fontSize: 18, transition: "transform 150ms ease", transform: open ? "rotate(180deg)" : "none" }} />
      </ButtonBase>
      <Collapse in={open} unmountOnExit>
        <Stack spacing={0.5} sx={{ mt: 0.5 }}>
          {sources.map((source) => (
            <Link
              key={source.id}
              href={wpAdmin ? hubApps.siteLink(source.url, "assistant") : source.url}
              target="_blank"
              rel="noopener noreferrer"
              variant="body2"
              underline="always"
              sx={{
                ...LINK_SX,
                // Smaller than the answer text (0.95rem), so the sources read as a footnote to it.
                fontSize: "0.875rem",
                lineHeight: 1.43,
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                // In the column the link would stretch to the panel's width; only the words are clickable.
                alignSelf: "flex-start",
                maxWidth: "100%",
                // The new-tab mark shows only while the link is hovered or focused (always on touch screens).
                "& .rwpbot-new-tab": { opacity: 0, transition: "opacity 150ms ease" },
                "&:hover .rwpbot-new-tab, &:focus-visible .rwpbot-new-tab": { opacity: 1 },
                "@media (hover: none)": { "& .rwpbot-new-tab": { opacity: 1 } },
              }}
            >
              <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 300 }}>
                {source.title}
              </Box>
              <OpenInNewRoundedIcon className="rwpbot-new-tab" sx={{ fontSize: 14, flexShrink: 0 }} />
            </Link>
          ))}
        </Stack>
      </Collapse>
    </Box>
  );
}

/** The user's message to start a feedback with: what they wrote, unless it's just "feedback" or similar. */
function feedbackDraft(previous: ChatMessage | undefined): string {
  const text = previous?.role === "user" ? previous.content.trim() : "";
  return text.split(/\s+/).length > 3 ? text : "";
}

/** Shows a message's time and copy button on hover (always on touch screens, which can't hover). */
const showActionsOnHover = {
  "& .rwpbot-message-actions": { opacity: 0 },
  "&:hover .rwpbot-message-actions, &:focus-within .rwpbot-message-actions": { opacity: 1 },
  "@media (hover: none)": { "& .rwpbot-message-actions": { opacity: 1 } },
};

interface MessageProps {
  message: ChatMessage;
  apps: HubApp[];
  config: BotConfig;
  /** The user's message before this answer, to start a feedback message with. */
  draft: string;
  onFeedbackSent: () => void;
  now: number;
  onView: (src: string) => void;
  onViewFile: (file: { name: string; summary: string; text: string }) => void;
  onApprove: (approved: boolean) => void;
  /** The "Show timings" setting: a debug line under each answer that has timings. */
  showTimings?: boolean;
  /** AI Agent's REST config: the image cards save and set images through it. */
  agent?: BotAgentConfig;
  /** Undoes a journaled change from its step's Undo; answers "" or why it couldn't. */
  onUndo?: (changeId: number) => Promise<string>;
}

/** The part of an answer a message replies to: one quiet line with a reply mark. */
function QuoteLine({ text, onRemove }: { text: string; onRemove?: () => void }) {
  return (
    <Stack direction="row" alignItems="flex-start" spacing={0.75} sx={{ mb: 0.75, color: "text.secondary", minWidth: 0 }}>
      <ReplyRoundedIcon sx={{ fontSize: 16, mt: "2px", flexShrink: 0 }} />
      <Typography
        variant="body2"
        sx={{ flexGrow: 1, fontSize: "0.85rem", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        “{text}”
      </Typography>
      {onRemove && (
        <Tooltip title={strings.ask_reply_remove}>
          <IconButton aria-label={strings.ask_reply_remove} onClick={onRemove} size="small" sx={{ p: 0.25, mt: "-1px" }}>
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );
}

function Message({ message, apps, config, draft, onFeedbackSent, now, onView, onViewFile, onApprove, showTimings = false, agent, onUndo }: MessageProps) {
  if (message.role === "user") {
    const quoted = splitQuote(message.content);
    return (
      <Stack alignItems="flex-end" spacing={0.25} sx={showActionsOnHover}>
        <Box sx={{ alignSelf: "flex-end", maxWidth: "85%", px: 1.5, py: 1, borderRadius: 2, bgcolor: "rgba(7, 21, 34, 0.05)" }}>
          {Boolean(message.images?.length) && (
            <Stack direction="row" spacing={0.75} sx={{ mb: message.content ? 0.75 : 0, justifyContent: "flex-end" }}>
              {message.images?.map((src, index) => (
                <Tooltip key={index} title={strings.ask_view_image}>
                  <ButtonBase
                    onClick={() => onView(message.full?.[index] ?? src)}
                    aria-label={strings.ask_view_image}
                    sx={{ borderRadius: 1 }}
                  >
                    <Box
                      component="img"
                      src={src}
                      alt=""
                      sx={{ maxWidth: 120, maxHeight: 90, borderRadius: 1, border: NEUTRAL_BORDER, display: "block" }}
                    />
                  </ButtonBase>
                </Tooltip>
              ))}
            </Stack>
          )}
          {message.file && (
            <Box sx={{ mb: message.content ? 0.75 : 0, display: "flex", justifyContent: "flex-end" }}>
              <FileChip
                name={message.file.name}
                summary={message.file.summary}
                onClick={
                  message.fileText && message.file
                    ? () =>
                        onViewFile({
                          ...(message.file as { name: string; summary: string }),
                          text: message.fileText ?? "",
                        })
                    : undefined
                }
              />
            </Box>
          )}
          {message.retouch && (
            <Typography variant="caption" color="text.secondary" component="p" data-rwpbot-retouch="" sx={{ mb: 0.5, textAlign: "right" }}>
              {[message.retouch.sent ? (message.retouch.picked ? (message.retouch.sent === 1 ? strings.image_retouch_sent_picked_one : strings.image_retouch_sent_picked.replace("%d", String(message.retouch.sent))) : strings.image_retouch_sent.replace("%d", String(message.retouch.sent))) : "", message.retouch.skipped.length ? strings.image_retouch_skipped.replace("%s", message.retouch.skipped.join(", ")) : ""].filter(Boolean).join(" · ")}
            </Typography>
          )}
          {quoted.quote && <QuoteLine text={quoted.quote} />}
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", fontSize: "0.95rem" }}>
            {quoted.text}
          </Typography>
        </Box>
        <MessageActions text={message.content} at={message.at} now={now} align="right" />
      </Stack>
    );
  }
  return (
    <Stack spacing={1} sx={showActionsOnHover} data-rwpbot-answer="">
      {Boolean(message.research?.searches.length) && message.research && <ResearchDetail research={message.research} apps={apps} />}
      {Boolean(message.steps?.length) && <StepLines steps={message.steps ?? []} onUndo={onUndo} />}
      {message.failed ? (
        <Typography variant="body2" color="error.main" sx={{ whiteSpace: "pre-wrap", fontSize: "0.95rem" }}>
          {message.content}
        </Typography>
      ) : (
        message.content && <AnswerMarkdown text={message.content} wpAdmin={config.surface === "wp-admin"} />
      )}
      {message.madeImages?.map((image) =>
        image.lost ? (
          <Typography key={image.key} variant="body2" color="text.secondary" sx={{ fontSize: "0.9rem" }}>
            {strings.image_not_kept.replace("%s", image.title)}
          </Typography>
        ) : (
          image.src && <ImageCard key={image.key} image={image} agent={agent} onView={onView} onUndo={onUndo} />
        ),
      )}
      {message.imageLock && <LockedImageCard lock={message.imageLock} apps={apps} paid={config.paid} />}
      {message.approval && <ApprovalCard text={message.approval.text} kind={message.approval.kind} onAnswer={onApprove} />}
      {!message.working && (
        <Box sx={{ mt: "2px !important", ml: -0.5 }}>
          <MessageActions text={message.content} at={message.at} now={now} align="left" />
        </Box>
      )}
      {showTimings && message.timings && !message.working && (
        <Typography variant="caption" color="text.secondary" component="p" data-rwpbot-timings="" sx={{ mt: "2px !important", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.7rem", lineHeight: 1.5, overflowWrap: "anywhere" }}>
          {timingLine(message.timings)}
        </Typography>
      )}
      {Boolean(message.sources?.length) && (
        <Sources sources={message.sources ?? []} label={strings.ask_sources} wpAdmin={config.surface === "wp-admin"} />
      )}
      {message.form === "feedback" && (
        <FeedbackForm config={config} apps={apps} draft={draft} sent={Boolean(message.feedbackSent)} onSent={onFeedbackSent} />
      )}
      {message.suggestions?.map((suggestion) => (
        <SuggestionCard key={suggestion.slug} suggestion={suggestion} apps={apps} />
      ))}
    </Stack>
  );
}

/**
 * The assistant, docked on the right like a side panel. The page beside it narrows on wide
 * screens; on phones it covers the page.
 */
export default function AssistantPanel({
  apps,
  surface,
  messages,
  loading,
  running,
  live,
  onApprove,
  onSend,
  onReset,
  onClose,
  config,
  onFeedbackSent,
  placement,
  onPlacementChange,
  panelMode,
  onPanelModeChange,
  embedded = false,
  inline = false,
  chats = null,
  chatId = null,
  savedAt = 0,
  onOpenChat,
  onUndo,
  onOpenSettings,
  mode,
  usage = null,
  offline = false,
  besideWidth,
  onBesideResizing,
  readOnly = false,
  showTimings = false,
  agent,
  initialDraft = "",
}: AssistantPanelProps) {
  const [draft, setDraft] = useState(initialDraft);
  // A question a page hands over while the panel is already open (embed.ts ask) goes into the field, unless the
  // admin is writing something.
  useEffect(() => {
    if (initialDraft) setDraft((current) => (current.trim() ? current : initialDraft));
  }, [initialDraft]);
  const last = messages[messages.length - 1];
  const now = useNow();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // In a spot of a page the field takes the focus without the page jumping to it.
    const input = inputRef.current;
    input?.focus({ preventScroll: inline });
    // A question brought from the bar or balloon: the caret goes after it, ready to send or add to.
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [inline]);

  useEffect(() => {
    // In a spot of a page only the conversation scrolls: scrollIntoView would move the page too.
    const list = listRef.current;
    if (inline && list) list.scrollTop = list.scrollHeight;
    else endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, loading, inline]);

  const [attachments, setAttachments] = useState<PreparedImage[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);
  const [file, setFile] = useState<PreparedFile | null>(null);
  const [viewingFile, setViewingFile] = useState<{ name: string; summary: string; text: string } | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The attach menu (wp-admin with AI Agent): a file from the computer, or images from the Media Library (case 59).
  const [attachMenu, setAttachMenu] = useState<HTMLElement | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const restGet = useMemo(() => (agent && surface === "wp-admin" && !readOnly ? restGetter(agent) : null), [agent, surface, readOnly]);

  // Reply to part of an answer (quote.ts): selecting text in an answer shows a Reply button above the selection.
  const listRef = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState("");
  // A streamed answer grows at the bottom: follow it while the admin is down there, not when they scrolled up to read.
  const liveText = live?.text ?? "";
  useEffect(() => {
    const list = listRef.current;
    if (list && liveText && list.scrollHeight - list.scrollTop - list.clientHeight < 160) list.scrollTop = list.scrollHeight;
  }, [liveText]);
  const [replyTip, setReplyTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    const answerOf = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)?.closest("[data-rwpbot-answer]") ?? null;
    const check = () => {
      const selection = window.getSelection();
      const text = selection && !selection.isCollapsed ? selection.toString().trim() : "";
      const answer = text ? answerOf(selection?.anchorNode ?? null) : null;
      if (!selection || !text || !answer || !list.contains(answer) || answer !== answerOf(selection.focusNode)) {
        setReplyTip(null);
        return;
      }
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      setReplyTip({ text, x: rect.left + rect.width / 2, y: rect.top });
    };
    const hide = () => setReplyTip(null);
    const cleared = () => {
      if (window.getSelection()?.isCollapsed) hide();
    };
    list.addEventListener("mouseup", check);
    list.addEventListener("keyup", check);
    list.addEventListener("scroll", hide);
    document.addEventListener("selectionchange", cleared);
    return () => {
      list.removeEventListener("mouseup", check);
      list.removeEventListener("keyup", check);
      list.removeEventListener("scroll", hide);
      document.removeEventListener("selectionchange", cleared);
    };
  }, []);
  useEffect(() => {
    if (!messages.length) setQuote("");
  }, [messages.length]);
  const replyTo = (text: string) => {
    setQuote(quoteText(text));
    setReplyTip(null);
    window.getSelection()?.removeAllRanges();
    inputRef.current?.focus();
  };

  /**
   * Adds pasted, dropped or chosen files: screenshots shrunk (up to MAX_IMAGES), one text file
   * trimmed to its newest lines and masked; anything else is refused.
   */
  const addFiles = async (files: File[]) => {
    const images = files.filter((item) => item.type.startsWith("image/"));
    const texts = files.filter((item) => !item.type.startsWith("image/") && isTextFile(item));
    if (texts.length) {
      setAttachError(texts.length > 1 || file ? strings.ask_file_limit : null);
      if (!file) {
        const prepared = await prepareTextFile(texts[0]).catch(() => null);
        if (prepared) setFile(prepared);
        else setAttachError(strings.ask_image_error);
      }
    }
    if (files.length > images.length + texts.length) setAttachError(strings.ask_image_error);
    if (!images.length) return;
    const room = MAX_IMAGES - attachments.length;
    setAttachError(images.length > room ? strings.ask_image_limit : null);
    const prepared = await Promise.all(images.slice(0, Math.max(room, 0)).map((file) => prepareImage(file).catch(() => null)));
    if (prepared.includes(null)) setAttachError(strings.ask_image_error);
    setAttachments((current) => [...current, ...prepared.filter((image): image is PreparedImage => image !== null)].slice(0, MAX_IMAGES));
  };

  /** Media Library picks: shrunk like a screenshot for the chat, and marked, so a retouch question sends them to retouch. */
  const addLibrary = async (picked: LibraryImage[]) => {
    setLibraryOpen(false);
    const room = MAX_IMAGES - attachments.length;
    const prepared = await Promise.all(
      picked.slice(0, Math.max(room, 0)).map(async (item) => {
        try {
          const response = await fetch(item.url, { credentials: "same-origin" });
          if (!response.ok) return null;
          return { ...(await prepareImage(await response.blob())), library: { id: item.id, url: item.url, title: item.title } };
        } catch {
          return null;
        }
      }),
    );
    setAttachError(prepared.includes(null) ? strings.ask_image_error : null);
    setAttachments((current) => [...current, ...prepared.filter((image): image is NonNullable<typeof image> => image !== null)].slice(0, MAX_IMAGES));
  };

  const onPaste = (event: ClipboardEvent) => {
    const files = Array.from(event.clipboardData.files).filter((item) => item.type.startsWith("image/") || isTextFile(item));
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  };

  const onDrop = (event: DragEvent) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    void addFiles(Array.from(event.dataTransfer.files));
  };

  // The send button shows only when there is something to send, so an empty field stays one clean line.
  const canSend = Boolean(draft.trim() || attachments.length || file);

  // Drag from the header (a docked panel starts floating), resize from 8 handles while floating.
  const isPhone = useMediaQuery("(max-width: 599.95px)");
  const adminTop = surface === "wp-admin" ? (window.innerWidth >= 783 ? 32 : 46) : 0;
  const floating = useFloatingPanel({ floating: !embedded && panelMode === "over" && !isPhone, top: adminTop, onFloat: () => onPanelModeChange("over") });
  const placed = floating.geometry;
  // Beside the page, wide enough for the page to make room (useShift): the left edge sets the width (operator, 12-05).
  // Phones and narrow windows keep the fixed panel.
  const wideBeside = useMediaQuery(`(min-width: ${SHIFT_MIN_WIDTH}px)`);
  const resizableBeside = !embedded && panelMode === "beside" && wideBeside && !placed && Boolean(besideWidth);
  /** An empty chat shows the welcome scene; the header then blends into it. */
  const welcome = messages.length === 0;
  // The border sides of the handle under the pointer (or being dragged) light up, like Claude's app.
  const [hoveredHandle, setHoveredHandle] = useState<Handle | null>(null);
  const litHandle = floating.resizing ?? hoveredHandle;

  // The page's "Try asking" questions (questions.ts), or the assistant's own.
  const pageQuestions = useSyncExternalStore(questionStore.subscribe, questionStore.get, questionStore.get);
  const chips = useMemo(() => chipsOf(pageQuestions), [pageQuestions]);
  const submit = (text: string) => {
    if ((!text.trim() && !attachments.length && !file) || loading) return;
    onSend(withQuote(quote, text), attachments, file);
    setQuote("");
    setDraft("");
    setAttachments([]);
    setFile(null);
    setAttachError(null);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit(draft);
    }
  };

  return (
    <Box
      component="aside"
      ref={floating.panelRef}
      role="dialog"
      aria-label={strings.ask_title}
      // Esc anywhere in the panel: first drops a reply quote, then minimizes (the viewers' own Esc stops at their dialog).
      tabIndex={-1}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Escape" || event.defaultPrevented || embedded) return;
        event.preventDefault();
        setReplyTip(null);
        if (quote) setQuote("");
        else onClose();
      }}
      onDragOver={(event: DragEvent) => event.preventDefault()}
      onDrop={onDrop}
      style={
        placed
          ? { left: placed.x, top: placed.y, width: placed.width, height: placed.height, right: "auto", bottom: "auto" }
          : resizableBeside && besideWidth
            ? { width: besideWidth.width }
            : undefined
      }
      sx={embedded ? EMBEDDED_SX : {
        position: "fixed",
        // Focusable for Esc (tabIndex -1); a click inside shouldn't draw a focus ring around the whole panel.
        outline: "none",
        // Width and height include the border, so a dragged or resized panel fits the window exactly.
        boxSizing: "border-box",
        top: surface === "wp-admin" ? 46 : 0,
        right: 0,
        bottom: 0,
        width: { xs: "100%", sm: PANEL_WIDTH },
        display: "flex",
        flexDirection: "column",
        bgcolor: CHAT_BG,
        borderLeft: NEUTRAL_BORDER,
        // A soft shadow instead of a hard edge beside the page.
        boxShadow: "-6px 0 20px rgba(7, 21, 34, 0.06)",
        overflow: "hidden",
        // Over the page (not on phones, where it fills the screen) it floats as a card: inset from
        // the edges, rounded on all four corners, with a deeper shadow.
        ...(panelMode === "over" && {
          "@media (min-width: 600px)": {
            top: (surface === "wp-admin" ? 46 : 0) + FLOAT_GAP,
            right: FLOAT_GAP,
            bottom: FLOAT_GAP,
            border: NEUTRAL_BORDER,
            borderRadius: "16px",
            boxShadow: "0 12px 40px rgba(7, 21, 34, 0.16)",
          },
        }),
        "@media (min-width: 783px)": { top: (surface === "wp-admin" ? 32 : 0) + (panelMode === "over" ? FLOAT_GAP : 0) },
        // The sides being resized turn blue from the outer edge in: the panel's own border here, ResizeHighlight just inside.
        // "&&" outranks the floating card's border, which is set inside a media query.
        ...(placed && litHandle && { "&&": resizeBorderColors(litHandle) }),
        zIndex: 9989,
        color: "text.primary",
      }}
    >
      {(!embedded || inline) && (
      <Stack
        direction="row"
        alignItems="center"
        spacing={0.5}
        onPointerDown={inline ? undefined : floating.onDragStart}
        title={isPhone || inline ? undefined : strings.ask_drag}
        sx={{
          zIndex: 1,
          px: 2,
          py: 1.25,
          transition: "background-color 0.15s ease",
          cursor: isPhone || inline ? "default" : "grab",
          touchAction: isPhone || inline ? "auto" : "none",
          ...(welcome
            ? {
                // On the welcome the header floats over the scene and blends into it: no strip, no line.
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                ...(!isPhone && !inline && { "&:hover": { bgcolor: "rgba(7, 21, 34, 0.04)" } }),
              }
            : {
                // In a chat it is its own, darker strip.
                position: "relative",
                bgcolor: HEADER_BG,
                borderBottom: NEUTRAL_BORDER,
                // Darker on hover, so the header reads as something you can grab and drag.
                ...(!isPhone && !inline && { "&:hover": { bgcolor: HEADER_BG_HOVER } }),
                // The chat fades in under the header, like it fades out above the composer.
                "&::after": {
                  content: '""',
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: "100%",
                  height: 20,
                  background: `linear-gradient(to top, rgba(255, 255, 255, 0), ${CHAT_BG})`,
                  pointerEvents: "none",
                },
              }),
        }}
      >
        {/* The welcome already says who this is, so the title shows only once a chat has started. */}
        <Typography
          variant="subtitle1"
          component="h2"
          // The title's own width decides between the full name and "AI Agent" (container query below).
          sx={{ fontWeight: 700, flexGrow: 1, minWidth: 0, minHeight: "1.75em", containerType: "inline-size" }}
        >
          {!welcome && (
            <Link
              href={agentPageUrl(surface)}
              target={surface === "website" ? undefined : "_blank"}
              rel={surface === "website" ? undefined : "noopener"}
              underline="hover"
              sx={{
                // The AI Agent tone: a slowly moving blue, violet and cyan gradient, with a blue underline.
                ...AGENT_SHIMMER,
                textDecorationColor: AGENT_BLUE,
                textUnderlineOffset: "0.18em",
                "&:visited, &:hover, &:focus, &:active": { color: "transparent" },
              }}
            >
              {/* A narrow panel shows the short name on one line instead of the full name over two. */}
              <Box component="span" sx={{ "@container (max-width: 12em)": { display: "none" } }}>
                {strings.ask_title}
              </Box>
              <Box component="span" sx={{ display: "none", "@container (max-width: 12em)": { display: "inline" } }}>
                {strings.ask_title_short}
              </Box>
            </Link>
          )}
        </Typography>
        {chats && (
          <ChatHistory config={chats} activeId={chatId ?? null} savedAt={savedAt ?? 0} onOpen={(id) => onOpenChat?.(id)} onActiveGone={onReset} />
        )}
        <ButtonDialog
          title={strings.ask_new_title}
          closeLabel={strings.ask_dialog_close}
          button={(open) => (
            <Tooltip title={strings.ask_new}>
              <span>
                <IconButton aria-label={strings.ask_new} onClick={open} disabled={!messages.length || loading} size="small">
                  <AddRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          )}
        >
          {(close) => (
            <>
              <Typography variant="body2" color="text.secondary">
                {strings.ask_new_text}
              </Typography>
              <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 2.5 }}>
                <Button onClick={close}>{strings.ask_cancel}</Button>
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => {
                    close();
                    onReset();
                    inputRef.current?.focus();
                  }}
                >
                  {strings.ask_new_confirm}
                </Button>
              </Stack>
            </>
          )}
        </ButtonDialog>
        {onOpenSettings && (
          <Tooltip title={strings.ask_settings_title}>
            <IconButton aria-label={strings.ask_settings_title} onClick={onOpenSettings} size="small">
              <SettingsRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {!inline && (
          <Tooltip title={strings.ask_close}>
            <IconButton aria-label={strings.ask_close} onClick={onClose} size="small">
              <KeyboardArrowDownRoundedIcon />
            </IconButton>
          </Tooltip>
        )}
      </Stack>
      )}

      <Stack
        ref={listRef}
        spacing={2}
        sx={{
          flexGrow: 1,
          overflowY: "auto",
          overflowX: "hidden",
          px: 2,
          py: 2,
          // Embedded, the conversation sits in a centred column; the welcome scene still fills the width.
          ...(embedded && { "& > :not(style)": { alignSelf: "center", width: "100%", maxWidth: 760 }, "& > .rwpbot-full-width": { maxWidth: "none" } }),
        }}
        aria-live="polite"
      >
        {!messages.length && (
          <SoulIntro
            title={strings.ask_soul_title}
            phrases={SOUL_PHRASES}
            intro={strings.ask_intro}
            linkLabel={strings.ask_soul_link}
            href={agentPageUrl(surface, "empty_chat")}
            external={surface !== "website"}
            tryLabel={strings.ask_try}
          >
            <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} justifyContent="center">
              {chips.map((example) => (
                <Chip
                  key={example}
                  label={example}
                  variant="outlined"
                  onClick={() => submit(example)}
                  sx={{
                    height: "auto",
                    py: 0.5,
                    bgcolor: "rgba(255, 255, 255, 0.7)",
                    backdropFilter: "blur(6px)",
                    "&:hover, &:focus-visible": { bgcolor: "#FFFFFF", borderColor: "primary.main" },
                    // chipClasses carries the bot's class prefix (rwpbot-MuiChip-label).
                    [`& .${chipClasses.label}`]: { whiteSpace: "normal" },
                  }}
                />
              ))}
            </Stack>
          </SoulIntro>
        )}
        {messages.map((message, index) => (
          <Message
            key={index}
            message={message}
            apps={apps}
            config={config}
            draft={feedbackDraft(messages[index - 1])}
            onFeedbackSent={() => onFeedbackSent(index)}
            now={now}
            onView={setViewing}
            onViewFile={setViewingFile}
            onApprove={onApprove}
            showTimings={showTimings}
            agent={agent}
            onUndo={readOnly ? undefined : onUndo}
          />
        ))}
        {offline && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 1, py: 0.5 }}>
            {strings.ask_offline}
          </Typography>
        )}
        {loading && !last?.approval && live?.text && !running ? (
          // The answer as Services writes it; the finished answer replaces it. A picture being made or retouched after
          // a first sentence still says so under it (run 3, cases 56/58: the text hid "Making the image…").
          <>
            <AnswerMarkdown text={live.text} wpAdmin={surface === "wp-admin"} />
            {live.stage && WORKING_STAGES.includes(live.stage) && <ThinkingIndicator key={`live-${live.stage}`} steps={[stageText(live.stage, live.retouching)]} />}
          </>
        ) : (
          loading &&
          !last?.approval && (
            // While tools run: the one running; else Services' live stage; else "Thinking…" while it decides the next step.
            <ThinkingIndicator
              key={running ?? live?.stage ?? (last?.working ? "working" : "asking")}
              steps={
                running
                  ? [`${running}…`]
                  : live?.stage
                    ? [stageText(live.stage, live.retouching)]
                    : last?.working
                      ? [strings.ask_thinking]
                      : thinkingSteps({ image: Boolean(last?.images?.length), file: Boolean(last?.file), wpAdmin: surface === "wp-admin" })
              }
            />
          )
        )}
        <div ref={endRef} />
      </Stack>

      {replyTip && !readOnly && (
        <Button
          size="small"
          variant="contained"
          disableElevation
          startIcon={<ReplyRoundedIcon sx={{ fontSize: "16px !important" }} />}
          // Keep the selection while pressing.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => replyTo(replyTip.text)}
          sx={{
            position: "fixed",
            left: replyTip.x,
            top: Math.max(replyTip.y - 40, 8),
            transform: "translateX(-50%)",
            zIndex: 2,
            borderRadius: 999,
            px: 1.25,
            py: 0.25,
            minWidth: 0,
            textTransform: "none",
            fontWeight: 600,
            bgcolor: "#1F2328",
            boxShadow: "0 4px 14px rgba(7, 21, 34, 0.25)",
            "&:hover": { bgcolor: "#000000" },
          }}
        >
          {strings.ask_reply}
        </Button>
      )}

      {!readOnly && (
      <Box
        sx={{
          position: "relative",
          px: embedded && !inline ? COLUMN_PADDING : 1.5,
          pb: 1.5,
          pt: 0.5,
          bgcolor: CHAT_BG,
          // The chat fades out above the composer instead of ending on a hard line.
          "&::before": {
            content: '""',
            position: "absolute",
            left: 0,
            right: 0,
            top: -20,
            height: 20,
            background: `linear-gradient(to bottom, rgba(255, 255, 255, 0), ${CHAT_BG})`,
            pointerEvents: "none",
          },
        }}
      >
        <Box
          sx={{
            bgcolor: "#FFFFFF",
            border: "1px solid rgba(7, 21, 34, 0.12)",
            borderRadius: "20px",
            px: 0.75,
            py: 0.75,
            boxShadow: "0 4px 20px rgba(7, 21, 34, 0.05)",
            transition: "box-shadow 0.2s ease, border-color 0.2s ease",
            "&:hover": { borderColor: "rgba(7, 21, 34, 0.2)" },
            "&:focus-within": { borderColor: "rgba(7, 21, 34, 0.24)", boxShadow: "0 6px 28px rgba(7, 21, 34, 0.11)" },
          }}
        >
          {quote && (
            <Box sx={{ px: 1, pt: 0.5 }}>
              <QuoteLine text={quote} onRemove={() => setQuote("")} />
            </Box>
          )}
          <AttachmentStrip
            images={attachments}
            file={file}
            error={attachError}
            onRemoveFile={() => setFile(null)}
            onViewFile={() => file && setViewingFile({ name: file.name, summary: fileSummary(file), text: file.text })}
            onRemove={(index) => setAttachments((current) => current.filter((_image, at) => at !== index))}
            onView={(image) => setViewing(imageSrc(image))}
          />
          <Stack direction="row" alignItems="flex-end" spacing={0.5}>
            <Tooltip title={attachments.length >= MAX_IMAGES && file ? strings.ask_image_limit : strings.ask_attach}>
              <span>
                <IconButton
                  aria-label={strings.ask_attach}
                  aria-haspopup={restGet ? "menu" : undefined}
                  onClick={(event) => (restGet ? setAttachMenu(event.currentTarget) : fileRef.current?.click())}
                  disabled={(attachments.length >= MAX_IMAGES && Boolean(file)) || loading}
                  sx={{ width: 34, height: 34, color: "text.secondary", "&:hover, &:focus": { color: "primary.main" } }}
                >
                  <AddRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            {restGet && (
              <>
                <Menu
                  open={Boolean(attachMenu)}
                  anchorEl={attachMenu}
                  onClose={() => setAttachMenu(null)}
                  anchorOrigin={{ vertical: "top", horizontal: "left" }}
                  transformOrigin={{ vertical: "bottom", horizontal: "left" }}
                  // Above the floating panel (z-index 9989), like the usage ring's popup.
                  sx={{ zIndex: 100000 }}
                  slotProps={{ paper: { sx: { borderRadius: "12px", mt: -1, boxShadow: "0 12px 40px rgba(7, 21, 34, 0.16)" } } }}
                >
                  <MenuItem
                    onClick={() => {
                      setAttachMenu(null);
                      fileRef.current?.click();
                    }}
                    sx={{ fontSize: "0.9rem" }}
                  >
                    {strings.ask_attach_file}
                  </MenuItem>
                  <MenuItem
                    disabled={attachments.length >= MAX_IMAGES}
                    onClick={() => {
                      setAttachMenu(null);
                      setLibraryOpen(true);
                    }}
                    sx={{ fontSize: "0.9rem" }}
                  >
                    {strings.ask_attach_library}
                  </MenuItem>
                </Menu>
                <MediaPicker open={libraryOpen} get={restGet} room={Math.max(MAX_IMAGES - attachments.length, 0)} onClose={() => setLibraryOpen(false)} onPick={(picked) => void addLibrary(picked)} />
              </>
            )}
            <input
              ref={fileRef}
              type="file"
              accept={["image/png,image/jpeg,image/webp,image/gif", ...TEXT_EXTENSIONS, "text/plain,application/json"].join(",")}
              multiple
              hidden
              onChange={(event) => {
                void addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
            <InputBase
              inputRef={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              placeholder={strings.ask}
              multiline
              maxRows={5}
              inputProps={{ maxLength: roomFor(quote), "aria-label": strings.ask }}
              sx={{
                flexGrow: 1,
                alignSelf: "center",
                px: 0.25,
                py: 0.75,
                fontSize: "0.95rem",
                // wp-admin styles every textarea (border, focus ring, padding); this one has its own frame.
                "& textarea, & textarea:focus": {
                  border: 0,
                  boxShadow: "none",
                  outline: 0,
                  background: "transparent",
                  padding: 0,
                  borderRadius: 0,
                  minHeight: 0,
                },
              }}
            />
            {canSend && (
              <Tooltip title={strings.ask_send}>
                <span>
                  <IconButton
                    aria-label={strings.ask_send}
                    onClick={() => submit(draft)}
                    disabled={loading}
                    sx={{
                      // A plain return arrow, like Claude's: no filled button, a soft tint on hover.
                      width: 34,
                      height: 34,
                      borderRadius: "10px",
                      color: "text.primary",
                      "&:hover, &:focus-visible": { bgcolor: "rgba(7, 21, 34, 0.06)", color: "text.primary" },
                      "&.Mui-disabled": { color: "rgba(7, 21, 34, 0.3)" },
                    }}
                  >
                    <KeyboardReturnRoundedIcon sx={{ fontSize: 22 }} />
                  </IconButton>
                </span>
              </Tooltip>
            )}
          </Stack>
        </Box>
        <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={1.5} sx={{ mt: 0.5, px: 0.5, minHeight: 24 }}>
          {mode && <ModeControl mode={mode} />}
          {usage && <UsageRing usage={usage} apps={apps} paid={config.paid} />}
          <ButtonDialog
            title={strings.ask_privacy_title}
            closeLabel={strings.ask_dialog_close}
            button={(open) => (
              <Link
                component="button"
                type="button"
                onClick={open}
                variant="caption"
                underline="always"
                sx={{
                  color: "text.secondary",
                  textDecorationColor: "currentColor",
                  textUnderlineOffset: "0.18em",
                  "&:visited, &:hover, &:focus, &:active": { color: "text.secondary" },
                }}
              >
                {strings.ask_privacy}
              </Link>
            )}
          >
            {() => (
              <>
                <PrivacyStory saved={surface !== "website" && Boolean(chats)} />
                <PrivacyNote surface={surface} saved={Boolean(chats)} apps={apps} />
              </>
            )}
          </ButtonDialog>
        </Stack>
      </Box>
      )}

      {resizableBeside && besideWidth && (
        <BesideEdge width={besideWidth.width} onChange={besideWidth.set} onReset={besideWidth.reset} onResizing={onBesideResizing} />
      )}
      {placed && litHandle && <ResizeHighlight handle={litHandle} />}
      {placed &&
        HANDLES.map((handle) => (
          <ResizeHandle
            key={handle}
            handle={handle}
            onPointerDown={floating.onResizeStart(handle)}
            onPointerEnter={() => setHoveredHandle(handle)}
            onPointerLeave={() => setHoveredHandle((current) => (current === handle ? null : current))}
          />
        ))}

      <ImageViewer src={viewing} onClose={() => setViewing(null)} />
      <TextViewer file={viewingFile} onClose={() => setViewingFile(null)} />
    </Box>
  );
}

/** Width of the grab area on the docked panel's left edge, in px. */
const BESIDE_EDGE = 8;

/**
 * The docked panel's left edge (beside the page): drag it to set the panel's width, and the page narrows with it.
 * Arrow keys move it when focused (Shift: further), Home and End go to the narrowest and widest, and a double-click
 * goes back to the default width. The pointer is captured, so the drag keeps going over the block editor's iframe.
 */
function BesideEdge({
  width,
  onChange,
  onReset,
  onResizing,
}: {
  width: number;
  onChange: (width: number, save?: boolean) => void;
  onReset: () => void;
  onResizing?: (resizing: boolean) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; from: number; latest: number; frame: number; cursor: string; select: string } | null>(null);

  const end = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    if (current.frame) cancelAnimationFrame(current.frame);
    document.body.style.cursor = current.cursor;
    document.body.style.userSelect = current.select;
    onChange(current.latest, true);
    setDragging(false);
    onResizing?.(false);
  };

  return (
    <Box
      role="separator"
      aria-orientation="vertical"
      aria-label={strings.ask_resize}
      aria-valuemin={BESIDE_MIN_WIDTH}
      aria-valuemax={clampBesideWidth(Number.MAX_SAFE_INTEGER, typeof window === "undefined" ? 0 : window.innerWidth)}
      aria-valuenow={width}
      title={strings.ask_resize_tip}
      tabIndex={0}
      onPointerDown={(event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { x: event.clientX, from: width, latest: width, frame: 0, cursor: document.body.style.cursor, select: document.body.style.userSelect };
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
        setDragging(true);
        onResizing?.(true);
      }}
      onPointerMove={(event: React.PointerEvent<HTMLDivElement>) => {
        const current = drag.current;
        if (!current) return;
        // The panel sits on the right: moving the edge left widens it.
        current.latest = clampBesideWidth(current.from + current.x - event.clientX, window.innerWidth);
        if (current.frame) return;
        current.frame = requestAnimationFrame(() => {
          if (drag.current !== current) return;
          current.frame = 0;
          onChange(current.latest);
        });
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={(event: KeyboardEvent) => {
        const next = besideWidthForKey(width, event.key, event.shiftKey, window.innerWidth);
        if (next === null) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(next, true);
      }}
      sx={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        width: BESIDE_EDGE,
        zIndex: 3,
        cursor: "col-resize",
        touchAction: "none",
        outline: "none",
        // A thin line on the edge while hovered, focused or dragged.
        "&::after": {
          content: '""',
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: 2,
          bgcolor: RESIZE_BLUE,
          opacity: dragging ? 0.7 : 0,
          transition: "opacity 0.15s ease",
        },
        "&:hover::after, &:focus-visible::after": { opacity: 0.7 },
      }}
    />
  );
}

/** Size of the grab area along an edge, and of a corner square, in px. */
const EDGE = 6;
const CORNER = 14;

/** Where each handle sits on the floating panel. */
function handlePosition(handle: Handle) {
  const vertical = handle.includes("n") ? { top: 0 } : handle.includes("s") ? { bottom: 0 } : { top: CORNER, bottom: CORNER };
  const horizontal = handle.includes("w") ? { left: 0 } : handle.includes("e") ? { right: 0 } : { left: CORNER, right: CORNER };
  const corner = handle.length === 2;
  return {
    ...vertical,
    ...horizontal,
    width: corner ? CORNER : handle === "e" || handle === "w" ? EDGE : undefined,
    height: corner ? CORNER : handle === "n" || handle === "s" ? EDGE : undefined,
  };
}

/** One of the 8 invisible grab areas that resize the floating panel. */
function ResizeHandle({
  handle,
  onPointerDown,
  onPointerEnter,
  onPointerLeave,
}: {
  handle: Handle;
  onPointerDown: (event: React.PointerEvent) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}) {
  return (
    <Box
      aria-hidden
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      sx={{ position: "absolute", zIndex: 3, touchAction: "none", cursor: HANDLE_CURSOR[handle], ...handlePosition(handle) }}
    />
  );
}

/** Blue used to light up the border sides being resized. */
const RESIZE_BLUE = "#2F80ED";

/**
 * The panel's own border, blue on the sides a handle resizes. The panel clips what lies over its border
 * (overflow: hidden), so the outer pixel of the blue has to be the border itself.
 *
 * @example
 * resizeBorderColors("ne"); // { borderTopColor: "#2F80ED", borderRightColor: "#2F80ED" }
 */
function resizeBorderColors(handle: Handle) {
  return {
    ...(handle.includes("n") && { borderTopColor: RESIZE_BLUE }),
    ...(handle.includes("e") && { borderRightColor: RESIZE_BLUE }),
    ...(handle.includes("s") && { borderBottomColor: RESIZE_BLUE }),
    ...(handle.includes("w") && { borderLeftColor: RESIZE_BLUE }),
  };
}

/**
 * Lights up the border sides a handle resizes: one side for an edge, the two sides that meet for a
 * corner. It is a rounded border laid over the panel's own, so the blue follows the corner curves.
 */
function ResizeHighlight({ handle }: { handle: Handle }) {
  const blue = (side: "n" | "e" | "s" | "w") => (handle.includes(side) ? RESIZE_BLUE : "transparent");
  return (
    <Box
      aria-hidden
      sx={{
        position: "absolute",
        inset: 0,
        zIndex: 2,
        pointerEvents: "none",
        // Inside the panel's 1px border (blue too while resizing), so one less than its 16px radius: 2px of blue in all.
        borderRadius: "15px",
        border: "1px solid transparent",
        borderTopColor: blue("n"),
        borderRightColor: blue("e"),
        borderBottomColor: blue("s"),
        borderLeftColor: blue("w"),
      }}
    />
  );
}

/**
 * What the privacy link says. In WordPress it depends on AI Agent: with it active the chats are
 * saved in this site's database; without it they aren't, with a link to install or activate it.
 */
function PrivacyNote({ surface, saved, apps }: { surface: BotConfig["surface"]; saved: boolean; apps: HubApp[] }) {
  if (surface === "website") {
    return (
      <Typography variant="body2" color="text.secondary">
        {strings.ask_notice_website}
      </Typography>
    );
  }
  if (saved) {
    return (
      <Typography variant="body2" color="text.secondary">
        {strings.ask_notice_saved}
      </Typography>
    );
  }
  // Activate when it's installed, install when it isn't, else its page on WordPress.org.
  const link = agentLink(apps);
  return (
    <Typography variant="body2" color="text.secondary">
      {strings.ask_notice_unsaved}{" "}
      <Link href={link.href} target={link.external ? "_blank" : undefined} rel={link.external ? "noopener" : undefined} underline="always" sx={LINK_SX}>
        {link.label}
      </Link>
      .
    </Typography>
  );
}
