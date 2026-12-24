import LockRoundedIcon from "@mui/icons-material/LockRounded";
import { Box, Button, ButtonBase, Link, Stack, Tooltip, Typography } from "@mui/material";
import { useEffect, useRef, useState, type DragEvent } from "react";
import hubApps from "../apps";
import strings from "../strings";
import { NEUTRAL_BORDER } from "../theme";
import type { HubApp } from "../types";
import { UNDO_TOOL } from "./agent";
import { ApprovalCard, FailedText } from "./AgentSteps";
import { suitePassStep } from "./agentLink";
import { imageTooltip } from "./imageTooltip";
import ImageViewer from "./ImageViewer";
import { safePageContext } from "./pageContext";
import {
  armDrop,
  cardMemory,
  dragPayload,
  dragRegistry,
  insertIntoEditor,
  openEditor,
  replaceInEditor,
  replaceOnSite,
  saveToLibrary,
  setClassicFeaturedField,
  setFeaturedInEditor,
  setFeaturedOnSite,
  type ChatImage,
  type EditorWin,
  type ImageLock,
  type SavedImage,
} from "./chatImages";
import { PAPER, ink } from "./colors";
import type { BotAgentConfig } from "./types";

const SUITE_URL = "https://reinventwp.com/suite";

type Done = "saved" | "featured" | "featured_editor" | "inserted" | "replaced" | "replaced_editor";

/** One picture, clickable to view full size; the chat's images can be dragged into the post. */
function Picture({ src, alt, label, onView, onDragStart }: { src: string; alt: string; label?: string; onView: (src: string) => void; onDragStart?: (event: DragEvent<HTMLImageElement>) => void }) {
  return (
    <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
      {label && (
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
          {label}
        </Typography>
      )}
      <Tooltip title={imageTooltip(Boolean(onDragStart))}>
        <ButtonBase onClick={() => onView(src)} aria-label={imageTooltip(Boolean(onDragStart))} sx={{ borderRadius: 1.5, display: "block" }}>
          <Box
            component="img"
            src={src}
            alt={alt}
            draggable={Boolean(onDragStart)}
            onDragStart={onDragStart}
            sx={{ display: "block", width: "100%", maxHeight: 320, objectFit: "contain", borderRadius: 1.5, border: NEUTRAL_BORDER, bgcolor: ink(0.03), cursor: onDragStart ? "grab" : "zoom-in" }}
          />
        </ButtonBase>
      </Tooltip>
    </Stack>
  );
}

/**
 * An image the assistant made or retouched (chatImages.ts): the picture (a retouch shows before and after side by
 * side), and Save to Media Library, Set as featured image and Insert into post. It can be dragged into the editor.
 */
export function ImageCard({
  image,
  agent,
  postId,
  onUndo,
}: {
  image: ChatImage;
  agent?: BotAgentConfig;
  postId?: number;
  /** Kept for callers; since task #1246 the card opens its own full-size view (it can drag into the post from there). */
  onView?: (src: string) => void;
  /** Undoes a journaled change in the chat (the step's Undo); answers "" or why it couldn't. */
  onUndo?: (changeId: number) => Promise<string>;
}) {
  // What the card did outlives it: collapsing and reopening the panel draws it again (run 3, case 57).
  const [kept] = useState(() => cardMemory.get(image.key));
  const [saved, setSaved] = useState<SavedImage | undefined>(image.saved ?? kept.saved);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done[]>((kept.done.length || !image.saved ? kept.done : ["saved"]) as Done[]);
  const [undo, setUndo] = useState(kept.undo);
  // The card's last journaled change: its Undo runs here, in the chat, like a step's (run 4, case 59: the link went to
  // the MCP page, which had no Undo for it).
  const [changeId, setChangeId] = useState<number | undefined>(kept.changeId);
  const [undone, setUndone] = useState(Boolean(kept.undone));
  const [undoing, setUndoing] = useState(false);
  const [error, setErrorText] = useState("");
  /** The tool switched off on the MCP page (REST `tool_off`) behind the error: the line links there. */
  const [offTool, setOffTool] = useState<string | undefined>();
  const setError = (text: string, toolOff?: string) => {
    setErrorText(text);
    setOffTool(text ? toolOff : undefined);
  };
  /** An outcome's error, keeping which tool was switched off. */
  const failedWith = (outcome: { error?: string; toolOff?: string }) => setError(outcome.error ?? "", outcome.toolOff);
  /** Keeps the latest change's Undo (address and journal id) from an outcome. */
  const tookUndo = (outcome: { undo?: string; changeId?: number }) => {
    if (outcome.undo) setUndo(outcome.undo);
    if (outcome.undo || outcome.changeId) {
      setChangeId(outcome.changeId);
      setUndone(false);
    }
  };
  const undoHere = async () => {
    if (!changeId || !onUndo || undoing) return;
    setUndoing(true);
    setError("");
    const why = await onUndo(changeId);
    setUndoing(false);
    if (why) setError(why, why === strings.ask_tool_off ? UNDO_TOOL : undefined);
    else setUndone(true);
  };
  /** Replace waits for the admin's Approve on the card (spec: replacing goes through Approve). */
  const [confirming, setConfirming] = useState(false);
  const win = window as unknown as EditorWin;
  const editor = openEditor(win);
  // The post open in an editor, else the one this screen is about (an edit screen read from the page).
  // Task #1246: the card opens its own full-size view, so its picture can be dragged into the post from there too.
  const [viewing, setViewing] = useState<string | null>(null);
  const [pagePost] = useState(() => postId ?? image.postId ?? safePageContext()?.post?.id ?? 0);
  // A retouch of a post the question named comes back to that post, even from another post's editor.
  const post = image.postId ?? editor?.postId ?? pagePost;

  useEffect(() => {
    dragRegistry.add({ ...image, ...(saved && { saved }) });
  }, [image, saved]);
  useEffect(() => {
    cardMemory.set(image.key, { done, undo, ...(saved && { saved }), ...(changeId && { changeId }), ...(undone && { undone: true }) });
  }, [image.key, saved, done, undo, changeId, undone]);

  const run = async (action: "save" | "featured" | "insert" | "replace") => {
    if (!agent || busy) return;
    setBusy(true);
    setError("");
    const kept = await saveToLibrary(agent, { ...image, ...(saved && { saved }) }, post || undefined);
    if (!kept.saved) {
      setBusy(false);
      failedWith(kept);
      return;
    }
    setSaved(kept.saved);
    tookUndo(kept);
    const marks: Done[] = ["saved"];
    if (action === "featured") {
      if (setFeaturedInEditor(win, kept.saved)) {
        marks.push("featured_editor");
      } else if (post) {
        const set = await setFeaturedOnSite(agent, post, kept.saved);
        if (set.error) failedWith(set);
        else {
          setClassicFeaturedField(document, kept.saved);
          marks.push("featured");
          tookUndo(set);
        }
      }
    }
    if (action === "insert" && insertIntoEditor(win, kept.saved)) marks.push("inserted");
    if (action === "replace" && image.before?.id && post) {
      // Open in the block editor: swapped in its blocks, so its next save keeps it (a change behind its back would be
      // overwritten); its own Undo takes it back. Elsewhere: AI Agent's tool, journaled, with Undo.
      if (editor?.kind === "block" && editor.postId === post) {
        if (replaceInEditor(win, image.before.id, kept.saved, image.newAlt)) marks.push("replaced_editor");
        else setError(strings.image_replace_none);
      } else {
        const replaced = await replaceOnSite(agent, post, image.before.id, kept.saved);
        if (replaced.error) failedWith(replaced);
        else {
          marks.push("replaced");
          tookUndo(replaced);
        }
      }
    }
    setDone((current) => [...new Set([...current, ...marks])]);
    setBusy(false);
  };

  const disarm = useRef<(() => void) | null>(null);
  useEffect(() => () => disarm.current?.(), []);
  const onDragStart = (event: DragEvent<HTMLImageElement>) => {
    if (!agent) return;
    dragRegistry.add({ ...image, ...(saved && { saved }) });
    for (const [type, value] of Object.entries(dragPayload(image))) event.dataTransfer.setData(type, value);
    event.dataTransfer.effectAllowed = "copy";
    disarm.current?.();
    disarm.current = armDrop(window as Window & EditorWin, agent, (outcome) => {
      if (outcome.saved) setSaved(outcome.saved);
      tookUndo(outcome);
      if (outcome.error) failedWith(outcome);
      else setDone((current) => [...new Set([...current, "saved" as Done, ...(outcome.inserted ? ["inserted" as Done] : [])])]);
    });
    // The drop's own handler runs before dragend; disarm after it, so a drop elsewhere leaves nothing behind.
    event.currentTarget.addEventListener("dragend", () => window.setTimeout(() => { disarm.current?.(); disarm.current = null; }, 0), { once: true });
  };

  const dragOK = editor?.kind === "block";
  const said: Record<Done, string> = {
    saved: strings.image_saved,
    featured: strings.image_featured_done,
    featured_editor: strings.image_featured_editor,
    inserted: strings.image_inserted,
    replaced: strings.image_replaced,
    replaced_editor: strings.image_replaced_editor,
  };
  const before = image.kind === "retouched" ? image.before : undefined;
  return (
    <Box role="group" aria-label={image.title} data-rwpbot-image={image.kind} sx={{ border: NEUTRAL_BORDER, borderRadius: 2, p: 1.5, bgcolor: PAPER }}>
      <Stack direction="row" spacing={1}>
        {before && <Picture src={before.src} alt={before.title ?? ""} label={strings.image_before} onView={setViewing} />}
        <Picture src={image.src} alt={image.alt} label={before ? strings.image_after : undefined} onView={setViewing} onDragStart={dragOK ? onDragStart : undefined} />
      </Stack>
      <ImageViewer src={viewing} onClose={() => setViewing(null)} onDragStart={dragOK && viewing === image.src ? onDragStart : undefined} />
      {/* What it will be saved as (the save tool's title and alt): the admin sees it before pressing anything. */}
      <Typography variant="body2" component="p" sx={{ mt: 1, fontWeight: 600, overflowWrap: "anywhere" }} data-rwpbot-image-title="">
        {image.title}
      </Typography>
      {image.alt && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25, lineHeight: 1.45, overflowWrap: "anywhere" }} data-rwpbot-image-alt="">
          {strings.image_alt_line.replace("%s", image.alt)}
        </Typography>
      )}
      {agent && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1.25, flexWrap: "wrap" }}>
          <Button size="small" variant="contained" disableElevation disabled={busy || Boolean(saved)} onClick={() => void run("save")}>
            {busy ? strings.image_working : strings.image_save}
          </Button>
          {post > 0 && (
            <Button size="small" variant="outlined" disabled={busy || done.includes("featured") || done.includes("featured_editor")} onClick={() => void run("featured")}>
              {strings.image_featured}
            </Button>
          )}
          {editor && (
            <Button size="small" variant="outlined" disabled={busy} onClick={() => void run("insert")}>
              {strings.image_insert}
            </Button>
          )}
          {before?.id && post > 0 && (
            <Button size="small" variant="outlined" disabled={busy || confirming || done.includes("replaced") || done.includes("replaced_editor")} onClick={() => setConfirming(true)}>
              {strings.image_replace}
            </Button>
          )}
        </Stack>
      )}
      {confirming && (
        <Box sx={{ mt: 1.25 }}>
          <ApprovalCard
            text={strings.image_replace_text.replace("%s", `"${before?.title || "the old image"}"`).replace("%s", `"${image.title}"`)}
            onAnswer={(yes) => {
              setConfirming(false);
              if (yes) void run("replace");
            }}
          />
        </Box>
      )}
      {editor?.kind === "block" && !done.length && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75 }}>
          {strings.image_drag_hint}
        </Typography>
      )}
      {done.length > 0 && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75 }} data-rwpbot-image-done="">
          {done.map((mark) => said[mark]).join(" · ")}
          {undone ? (
            <>
              {" · "}
              {strings.ask_agent_undone}
            </>
          ) : changeId && onUndo && !done.includes("replaced_editor") ? (
            <>
              {" · "}
              <Link
                component="button"
                type="button"
                underline="always"
                title={strings.ask_agent_undo_here_title}
                disabled={undoing}
                onClick={() => void undoHere()}
                sx={{ fontSize: "inherit", verticalAlign: "baseline" }}
                data-rwpbot-image-undo={changeId}
              >
                {undoing ? strings.ask_agent_undoing : strings.image_undo}
              </Link>
            </>
          ) : (
            undo &&
            !done.includes("replaced_editor") && (
              <>
                {" · "}
                <Link href={undo} underline="always">
                  {strings.image_undo}
                </Link>
              </>
            )
          )}
        </Typography>
      )}
      {error && (
        <Typography variant="caption" color="error.main" component="p" sx={{ mt: 0.75 }}>
          {offTool ? <FailedText text={strings.ask_tool_off} toolOff={offTool} /> : strings.image_failed.replace("%s", error)}
        </Typography>
      )}
    </Box>
  );
}

/**
 * Why no image came (CHATBOT:IMAGE_TOOLS `image_lock`): a free site sees what the Suite Pass gives, with where to get
 * it (never for a site that already pays) and where to enter its key; the other codes only say why.
 */
export function LockedImageCard({ lock, apps, paid = false }: { lock?: ImageLock; apps: HubApp[]; paid?: boolean }) {
  const code = lock?.code ?? "suite_pass_required";
  const step = suitePassStep(apps);
  const title = { suite_pass_required: strings.image_locked_title, image_quota_used: strings.image_locked_quota_title, images_off: strings.image_locked_off_title, images_unavailable: strings.image_locked_unavailable_title }[code];
  const suite = code === "suite_pass_required";
  return (
    <Box role="group" aria-label={title} data-rwpbot-image="locked" data-rwpbot-lock={code} sx={{ border: NEUTRAL_BORDER, borderRadius: 2, p: 1.5, bgcolor: PAPER }}>
      <Stack direction="row" spacing={0.75} alignItems="center">
        <LockRoundedIcon sx={{ fontSize: 16, color: "text.secondary" }} />
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
      </Stack>
      <Typography variant="body2" sx={{ mt: 0.5, fontSize: "0.95rem" }}>
        {lock?.message || (suite ? strings.image_locked_text : title)}
      </Typography>
      {suite && (
        <Stack direction="row" spacing={1.5} useFlexGap sx={{ mt: 1, flexWrap: "wrap" }}>
          {!paid && (
            <Link variant="body2" href={hubApps.siteLink(SUITE_URL, "assistant", "image_lock")} target="_blank" rel="noopener" underline="always">
              {strings.image_locked_get}
            </Link>
          )}
          <Link variant="body2" href={step.href} target={step.external ? "_blank" : undefined} rel={step.external ? "noopener" : undefined} underline="always">
            {step.label.charAt(0).toUpperCase() + step.label.slice(1)}
          </Link>
        </Stack>
      )}
    </Box>
  );
}
