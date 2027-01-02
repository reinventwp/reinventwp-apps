// Copied from Media Cleanup's entry film (components/entry/useMenuInUse.ts).
import { useEffect, useState } from "react";

/**
 * Whether the pointer or the focus is in WordPress' own menu or admin bar, whose drop-downs open over the page.
 */
export default function useMenuInUse() {
  const [inUse, setInUse] = useState(false);

  useEffect(() => {
    const follow = ({ target }: Event) => setInUse(target instanceof Element && target.closest("#adminmenumain, #wpadminbar") !== null);
    document.addEventListener("pointerover", follow);
    document.addEventListener("focusin", follow);
    return () => {
      document.removeEventListener("pointerover", follow);
      document.removeEventListener("focusin", follow);
    };
  }, []);

  return inUse;
}
