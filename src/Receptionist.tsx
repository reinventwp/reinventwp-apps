import { Box } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { asset } from "./intro/asset";
import strings from "./strings";
import { useSun } from "./sun/sun";
import { cardShadow, contrastEdge, tokens } from "./sun/tokens";

/*
 * The dashboard's second column on a wide page: the site's front desk. The assistant (bot.js, a separate bundle) draws its chat
 * into this spot through its page API, so the chat is the same code as the floating one, with its own header once
 * a chat has started. The spot asks it to wait behind "Start chatting": opening the dashboard sends nothing to
 * Reinvent WP Services. Until then the spot shows the entry page (src/bot/StartChat.tsx) with this page's picture of
 * the receptionist and its greeting.
 *
 * After dark the card asks for the dark chat with data-rwpbot-theme (src/bot/darkTheme.ts). The floating chat stays light.
 */

/** The part of bot.js's page API used here (src/bot/embed.ts). */
interface BotApi {
  mount: (element: HTMLElement, options?: { waitForStart?: boolean; inline?: boolean; welcome?: { picture?: string; greeting?: string } }) => () => void;
}

const READY_EVENT = "reinventwp-bot:ready";
/** The dashboard's entrance (App.tsx) is over by then. */
const AFTER_ENTRANCE_MS = 900;

const botApi = (): BotApi | null => (window as unknown as { reinventwpBotApi?: BotApi }).reinventwpBotApi ?? null;

/** Whether the page loads the assistant at all (PHP prints its config for admins only). */
export const hasAssistant = (): boolean => Boolean((window as unknown as { reinventwpBot?: unknown }).reinventwpBot);

/** bot.js's page API, once it has loaded (it may run before or after this page's script). */
function useBotApi(): BotApi | null {
  const [api, setApi] = useState<BotApi | null>(botApi);
  useEffect(() => {
    if (api) return undefined;
    const ready = () => setApi(botApi());
    window.addEventListener(READY_EVENT, ready);
    ready();
    return () => window.removeEventListener(READY_EVENT, ready);
  }, [api]);
  return api;
}

/** The receptionist at her desk, for the chat's entry page (images/front-desk, drawn for us on 2 Jan 2027). */
const RECEPTIONIST = "images/front-desk/receptionist.webp";

/** `greeting` is the page's own, such as "Good afternoon, Anna." */
export default function Receptionist({ greeting }: { greeting: string }) {
  const api = useBotApi();
  const { dark } = useSun();
  const spot = useRef<HTMLDivElement>(null);

  // Drawing the chat is heavy, so it happens once: in a quiet moment after the entrance, not while the page scrolls
  // (it made the page stop for a moment), and it stays in the spot as long as the page has one.
  useEffect(() => {
    const element = spot.current;
    if (!api || !element) return undefined;
    let unmount: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      unmount = api.mount(element, { inline: true, waitForStart: true, welcome: { picture: asset(RECEPTIONIST), greeting } });
    }, AFTER_ENTRANCE_MS);
    return () => {
      window.clearTimeout(timer);
      unmount?.();
    };
  }, [api, greeting]);

  // bot.js draws the chat into this card.
  return (
    <Box
      aria-label={strings.ask_title}
      component="aside"
      data-rwpbot-theme={dark ? "dark" : undefined}
      ref={spot}
      sx={{ bgcolor: dark ? tokens.color.group : "#FFFFFF", borderRadius: 3, boxShadow: cardShadow, ...contrastEdge, height: "100%", overflow: "hidden", position: "relative" }}
    />
  );
}
