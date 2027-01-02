// Copied from Media Cleanup's entry film (components/entry/useContentArea.ts).
import { useLayoutEffect, useState } from "react";

/**
 * Where the page's own area is, next to the WordPress menu and under the admin bar, in px from the edges of the browser.
 * Follows the menu when it folds, and when it opens on a phone, where WordPress slides the page aside.
 */
export default function useContentArea() {
  const [area, setArea] = useState({ left: 0, right: 0, top: 0 });

  useLayoutEffect(() => {
    const content = document.getElementById("wpcontent");
    const bar = document.getElementById("wpadminbar");
    const wrap = document.getElementById("wpwrap");
    const menu = document.getElementById("adminmenuback");
    const measure = () => {
      const { clientWidth } = document.documentElement;
      const page = content?.getBoundingClientRect();
      let left = page?.left ?? 0;
      let right = page ? clientWidth - page.right : 0;
      // On a phone the open menu lies over the page: on the left, or on the right in a right-to-left language.
      if (wrap?.classList.contains("wp-responsive-open") && menu) {
        const open = menu.getBoundingClientRect();
        if (open.left <= 0) left = Math.max(left, open.right);
        else right = Math.max(right, clientWidth - open.left);
      }
      setArea({
        left: Math.max(0, Math.round(left)),
        right: Math.max(0, Math.round(right)),
        top: Math.max(0, Math.round(bar?.getBoundingClientRect().bottom ?? 0)),
      });
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    if (content) observer.observe(content);
    const menuObserver = new MutationObserver(measure);
    if (wrap) menuObserver.observe(wrap, { attributes: true, attributeFilter: ["class"] });
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
      menuObserver.disconnect();
    };
  }, []);

  return area;
}
