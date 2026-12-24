import { Box } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import strings from "./strings";
import { useSun } from "./sun/sun";
import { tokens } from "./sun/tokens";

/*
 * The dashboard's second column on a wide page: the site's front desk. The assistant (bot.js, a separate bundle) draws its chat
 * into this spot through its page API, so the chat is the same code as the floating one, with its own header once
 * a chat has started. The spot asks it to wait behind "Start chatting": opening the dashboard sends nothing to
 * Reinvent WP Services.
 *
 * After dark the card asks for the dark chat with data-rwpbot-theme (src/bot/darkTheme.ts). The floating chat stays light.
 */

/** The part of bot.js's page API used here (src/bot/embed.ts). */
interface BotApi {
  mount: (element: HTMLElement, options?: { waitForStart?: boolean; inline?: boolean }) => () => void;
}

const READY_EVENT = "reinventwp-bot:ready";
/** The chat moves into the spot once this much of it is on screen, and back out to float when none of it is. */
const IN_VIEW = 0.3;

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

export default function Receptionist() {
  const api = useBotApi();
  const { dark } = useSun();
  const spot = useRef<HTMLDivElement>(null);

  // The chat lives in the spot while the spot is on screen, and floats as usual without it.
  useEffect(() => {
    const element = spot.current;
    if (!api || !element) return undefined;
    let unmount: (() => void) | null = null;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.intersectionRatio >= IN_VIEW) unmount ??= api.mount(element, { inline: true, waitForStart: true });
        else if (!entry.isIntersecting) {
          unmount?.();
          unmount = null;
        }
      },
      { threshold: [0, IN_VIEW] },
    );
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      unmount?.();
    };
  }, [api]);

  // bot.js draws the chat into this card.
  return (
    <Box
      aria-label={strings.ask_title}
      component="aside"
      data-rwpbot-theme={dark ? "dark" : undefined}
      ref={spot}
      sx={{ bgcolor: dark ? tokens.color.group : "#FFFFFF", border: `1px solid ${tokens.color.separator}`, borderRadius: 3, boxShadow: tokens.sun.shadow, height: "100%", overflow: "hidden", position: "relative" }}
    />
  );
}
