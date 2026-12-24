import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether the host's spot asks for the dark chat (data-rwpbot-theme="dark", embed.ts), followed while it changes.
 * Always false for the floating chat, which has no host.
 */
export default function useHostDark(host: HTMLElement | null): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!host) return () => undefined;
      const watcher = new MutationObserver(listener);
      watcher.observe(host, { attributes: true, attributeFilter: ["data-rwpbot-theme"] });
      return () => watcher.disconnect();
    },
    [host],
  );
  return useSyncExternalStore(subscribe, () => host?.dataset.rwpbotTheme === "dark", () => false);
}
