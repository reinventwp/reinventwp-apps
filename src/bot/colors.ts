/*
 * The chat's own colours as CSS variables. Each fallback is the colour the assistant has everywhere; only darkTheme.ts
 * sets the variables, for a host's spot that asks for the dark chat (the Apps page after dark).
 */

/** The chat's surface: panel, cards, buttons on a picture. */
export const PAPER = "rgb(var(--rwpbot-paper, 255, 255, 255))";

/** The surface, see-through. @example paper(0.7) */
export const paper = (alpha: number) => `rgba(var(--rwpbot-paper, 255, 255, 255), ${alpha})`;

/** The ink of tints, lines and bubbles on the surface. Shadows stay dark and don't use it. @example ink(0.05) */
export const ink = (alpha: number) => `rgba(var(--rwpbot-ink, 7, 21, 34), ${alpha})`;

/** Reinvent WP blue on the surface: selected options, the drawn stories. */
export const BRAND = "rgb(var(--rwpbot-brand, 0, 73, 132))";
export const brand = (alpha: number) => `rgba(var(--rwpbot-brand, 0, 73, 132), ${alpha})`;
