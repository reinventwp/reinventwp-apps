import GlobalStyles from "@mui/material/GlobalStyles";
import { ThemeProvider } from "@mui/material/styles";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { darkStyles, darkTheme } from "./darkTheme";
import { embedStore } from "./embed";
import type { ChatMessage } from "./useAssistant";
import strings from "../strings";
import { barOf, pageBarOf, questionStore } from "./questions";
import QuestionBalloon from "./QuestionBalloon";
import theme from "../theme";
import AskBar from "./AskBar";
import ChatLauncher from "./ChatLauncher";
import StartChat from "./StartChat";
import AssistantPanel from "./AssistantPanel";
import SettingsDialog from "./SettingsDialog";
import StaleSaveDialog from "./StaleSaveDialog";
import useDisplay from "./useDisplay";
import useHostDark from "./useHostDark";
import useAgentMode from "./useAgentMode";
import type { BotAgentConfig, BotConfig } from "./types";
import useApps from "./useApps";
import useAssistant from "./useAssistant";
import useAvailability from "./useAvailability";
import useStoredFlag, { OPEN_KEY, readFlag, writeFlag } from "./storedFlag";
import { isDevSite, TIMINGS_KEY } from "./timings";
import usePlacement, { useBesideWidth, usePanelMode } from "./placement";
import usePageAllows from "./usePageAllows";
import { useAnchor, useShift } from "./useShift";

/**
 * The Reinvent WP assistant on any page: the "Describe a problem…" field at the bottom centre,
 * and the side panel it opens. On the website it shows only once Reinvent WP Services says it's on. In wp-admin it
 * shows without asking: Services is first contacted when the admin opens it (WordPress.org guideline 7), with one
 * call, the usage, which also says whether the assistant is on; one that turns out to be off says so in the panel.
 */
/** The visitor hid the round button's question balloon (QuestionBalloon) for this visit. */
const BALLOON_HIDDEN_KEY = "reinventwp-assistant-balloon-hidden";

const sessionStore = (): Storage | undefined => {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
};

export default function Bot({ config, agent }: { config: BotConfig; agent?: BotAgentConfig }) {
  const apps = useApps(config);
  const pageAllows = usePageAllows();
  // Both remembered across reloads and pages: whether the panel is open, and where the closed assistant sits.
  const [asking, setAsking] = useStoredFlag(OPEN_KEY);
  const [placement, setPlacement] = usePlacement();
  const [panelMode, setPanelMode] = usePanelMode();
  // The panel's width beside the page: the admin drags its left edge (operator, 12-05); the page narrows with it.
  const besideWidth = useBesideWidth();
  const [resizingBeside, setResizingBeside] = useState(false);
  // Debug: a timing line under each answer (SettingsDialog's "Show timings"), kept in this browser.
  // Offered on development sites only (localhost and the like); customers never see it, even if the flag was stored.
  const devSite = isDevSite();
  const [storedTimings, setShowTimings] = useStoredFlag(TIMINGS_KEY);
  const showTimings = devSite && storedTimings;
  // A host page (AI Agent's admin) can draw the chat inside its own layout; see embed.ts.
  const host = useSyncExternalStore(embedStore.subscribe, embedStore.host, () => null);
  const hosted = useSyncExternalStore(embedStore.subscribe, embedStore.hosted, () => false);
  // A host that only shows conversations (reinventwp.com's chat log): never asks Services anything.
  const readOnly = useSyncExternalStore(embedStore.subscribe, embedStore.readOnly, () => false);
  // wp-admin waits for the admin: Services hears nothing until the assistant is opened (or a host page shows the chat).
  const waits = config.surface === "wp-admin";
  // A host's spot may ask to wait (the Apps page's receptionist): an empty chat stays behind "Start chatting", and
  // Services hears nothing until it's pressed. An assistant the admin already opened doesn't wait.
  const hostWaits = useSyncExternalStore(embedStore.subscribe, embedStore.waitForStart, () => false);
  // A spot inside a normal page (the Apps page's front desk): the chat brings its own header there.
  const inline = useSyncExternalStore(embedStore.subscribe, embedStore.inline, () => false);
  // The Apps page's spot after dark. Dialogs and menus opened from it are dark too: they share the theme.
  const dark = useHostDark(host);
  const [started, setStarted] = useState(false);
  const gated = hosted && hostWaits && !started && !(pageAllows && asking);
  const engaged = !readOnly && (!waits || (hosted && !gated) || (pageAllows && asking));
  // A host page may hand over the agent config (the AI Agent dev server has no printed one).
  const hostAgent = useSyncExternalStore(embedStore.subscribe, embedStore.agent, () => undefined);
  // The page's questions for the minimized bar (questions.ts): the website changes them with each page.
  const questions = useSyncExternalStore(questionStore.subscribe, questionStore.get, questionStore.get);
  const barLines = useMemo(() => barOf(questions), [questions]);
  const barPhrases = useMemo(() => barLines.map((line) => line.text), [barLines]);
  const barHolds = useMemo(() => barLines.map((line) => line.holdMs), [barLines]);
  // With the assistant minimized to the round button, the page's own questions (none: no balloon) show in a balloon
  // over it; hidden with its × for the rest of the visit (sessionStorage), so it doesn't follow the visitor around.
  const balloon = useMemo(() => {
    const lines = pageBarOf(questions);
    return lines && { phrases: lines.map((line) => line.text), holds: lines.map((line) => line.holdMs) };
  }, [questions]);
  const [balloonHidden, setBalloonHidden] = useState(() => readFlag(sessionStore(), BALLOON_HIDDEN_KEY));
  // A page question clicked in the bar or balloon goes into the chat field, ready to send (operator, 12-06). The
  // assistant's own lines ("Describe a problem with your site…") are prompts, not questions: they open an empty field.
  const [prefill, setPrefill] = useState("");
  const openWith = (question: string) => {
    setPrefill(question);
    setAsking(true);
  };
  const openEmpty = () => {
    setPrefill("");
    setAsking(true);
  };
  const hideBalloon = () => {
    setBalloonHidden(true);
    writeFlag(sessionStore(), BALLOON_HIDDEN_KEY, true);
  };
  const assistant = useAssistant(config, strings.ask_error, apps, agent ?? hostAgent, engaged, !readOnly);
  // A conversation kept from before the reload goes on without asking again.
  const waiting = gated && assistant.messages.length === 0;
  useEffect(() => {
    if (gated && assistant.messages.length > 0) setStarted(true);
  }, [gated, assistant.messages.length]);
  // The website asks /status before showing anything; wp-admin reads it from the usage (null until that answers).
  const statusOn = useAvailability(waits || readOnly ? null : `${config.url}/status`);
  const serviceOn = waits ? (assistant.usage?.available === false ? false : null) : statusOn;
  // Before it is asked, wp-admin shows the assistant; once Services says it's off, the closed assistant goes away.
  const available = pageAllows && (waits ? serviceOn !== false : serviceOn === true);
  const open = pageAllows && asking && (waits || serviceOn === true);
  const anchor = useAnchor(config.shift);
  // The closed assistant always shows as the admin chose it (bar or round button) and stays on top of the page, even
  // over a page control: it can be dragged aside (operator, 12-05: "keep the chat icon of our bot in top of
  // everything"; the bar had turned into a button because it sat over the Dashboard's Activity links).
  const barWanted = !hosted && available && !asking && placement === "bar";
  const launcherWanted = available && !asking && placement !== "bar";
  // The page moves in by exactly the panel's width: wp-admin's own 20px right margin is the gap (operator, 12-06: an
  // extra 20px here made a double gap).
  useShift(config.shift, !hosted && open && panelMode === "beside", besideWidth.width, resizingBeside);
  // A plugin's "Ask the assistant" button (embed.ts ask): the floating chat opens with its question in the field.
  const canBeAsked = available && !host;
  useEffect(() => {
    embedStore.setAskable(canBeAsked);
    return () => embedStore.setAskable(false);
  }, [canBeAsked]);
  useEffect(
    () =>
      embedStore.onAsk((question) => {
        setPrefill(question);
        setAsking(true);
      }),
    [setAsking],
  );
  useEffect(() => embedStore.onNewChat(assistant.reset), [assistant.reset]);
  useEffect(() => embedStore.onLoad((saved) => assistant.loadSaved(saved as ChatMessage[])), [assistant.loadSaved]);
  useEffect(() => embedStore.onOpenChat((id) => void assistant.openChat(id)), [assistant.openChat]);
  // The settings dialog lives here, not in the panel, so a host page can open it too (embed.ts openSettings).
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = () => setSettingsOpen(true);
  const display = useDisplay();
  // Read while the panel is open: its footer shows the mode ("Changes to your site") before the usage ring.
  const agentMode = useAgentMode(config.surface === "wp-admin" ? (agent ?? hostAgent) : undefined, open || Boolean(host && !waiting));
  useEffect(() => embedStore.onOpenSettings(() => openSettings()), []);
  // The settings dialog, and the dialog that holds a page's Save over a value the assistant has since saved.
  const settings = (
    <>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        surface={config.surface}
        apps={apps}
        display={display}
        panelMode={panelMode}
        onPanelModeChange={setPanelMode}
        placement={placement}
        onPlacementChange={setPlacement}
        showTimings={showTimings}
        onShowTimingsChange={devSite ? setShowTimings : undefined}
      />
      {config.surface === "wp-admin" && <StaleSaveDialog />}
    </>
  );
  // Tell a host page about every change, so it can save the chat (screenshots full size and file texts stay in memory).
  useEffect(() => {
    if (!hosted) return;
    embedStore.emitChange({
      messages: assistant.messages.map(({ full: _full, fileText: _fileText, ...message }) => message),
      busy: assistant.loading,
      chatId: assistant.chatId,
      savedAt: assistant.savedAt,
    });
  }, [hosted, assistant.messages, assistant.loading, assistant.chatId, assistant.savedAt]);

  if (hosted) {
    // On a host page the floating ask bar and panel stay hidden; the chat lives in the host's layout.
    return (
      <ThemeProvider theme={dark ? darkTheme : theme}>
        {dark ? <GlobalStyles styles={darkStyles} /> : null}
        {settings}
        {host &&
          waiting &&
          createPortal(
            <StartChat
              calm={inline}
              onStart={() => setStarted(true)}
              agentUrl="https://reinventwp.com/ai-agent?utm_source=wp_admin&utm_medium=plugin_ui&utm_campaign=reinventwp_assistant&utm_content=reception"
            />,
            host,
          )}
        {host &&
          !waiting &&
          createPortal(
            <AssistantPanel
              embedded
              inline={inline}
              onOpenSettings={inline ? () => openSettings() : undefined}
              mode={agentMode}
              readOnly={readOnly}
              apps={apps}
              agent={readOnly ? undefined : (agent ?? hostAgent)}
              config={config}
              surface={config.surface}
              messages={assistant.messages}
              loading={assistant.loading}
              running={assistant.running}
              live={assistant.live}
              showTimings={showTimings}
              onApprove={assistant.answerApproval}
              onSend={assistant.send}
              onReset={assistant.reset}
              onClose={() => undefined}
              placement={placement}
              onPlacementChange={setPlacement}
              panelMode={panelMode}
              onPanelModeChange={setPanelMode}
              onFeedbackSent={assistant.markFeedbackSent}
              chats={assistant.chats}
              chatId={assistant.chatId}
              usage={assistant.usage}
              savedAt={assistant.savedAt}
              onOpenChat={(id) => void assistant.openChat(id)}
              onUndo={assistant.undoChange}
            />,
            host,
          )}
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      {settings}
      {barWanted && (
        <AskBar
          // A new page's questions start typing from the first one.
          key={barPhrases.join("\n")}
          placeholder={strings.ask}
          phrases={barPhrases}
          holds={barHolds}
          anchor={anchor}
          onOpen={(phrase) => (balloon ? openWith(phrase) : openEmpty())}
          onMinimize={() => setPlacement("right")}
          minimizeLabel={strings.ask_minimize}
        />
      )}
      {launcherWanted && (
        <ChatLauncher
          side={placement as "left" | "right"}
          label={strings.ask_launcher}
          restoreLabel={strings.ask_restore}
          onOpen={openEmpty}
          onRestore={() => setPlacement("bar")}
          balloon={
            balloon &&
            !balloonHidden && (
              <QuestionBalloon
                key={balloon.phrases.join("\n")}
                side={placement as "left" | "right"}
                phrases={balloon.phrases}
                holds={balloon.holds}
                label={strings.ask}
                onOpen={openWith}
                onHide={hideBalloon}
                hideLabel={strings.ask_balloon_hide}
              />
            )
          }
        />
      )}
      {open && (
        <AssistantPanel
          apps={apps}
          agent={readOnly ? undefined : (agent ?? hostAgent)}
          config={config}
          surface={config.surface}
          messages={assistant.messages}
          loading={assistant.loading}
          running={assistant.running}
          live={assistant.live}
          showTimings={showTimings}
          onApprove={assistant.answerApproval}
          onSend={assistant.send}
          onReset={assistant.reset}
          onClose={() => {
            setAsking(false);
            setPrefill("");
          }}
          placement={placement}
          onPlacementChange={setPlacement}
          panelMode={panelMode}
          onPanelModeChange={setPanelMode}
          onFeedbackSent={assistant.markFeedbackSent}
          chats={assistant.chats}
          chatId={assistant.chatId}
          usage={assistant.usage}
          savedAt={assistant.savedAt}
          onOpenChat={(id) => void assistant.openChat(id)}
          onUndo={assistant.undoChange}
          onOpenSettings={() => openSettings()}
          mode={agentMode}
          offline={serviceOn === false}
          besideWidth={besideWidth}
          onBesideResizing={setResizingBeside}
          initialDraft={prefill}
        />
      )}
    </ThemeProvider>
  );
}
