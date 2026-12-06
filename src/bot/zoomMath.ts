/**
 * Zoom maths for the full-size image view (ImageViewer.tsx, task #1246). The image is drawn at its fitted size and
 * moved with `translate(x, y) scale(scale)` around its centre: scale 1 is "fit", at most MAX_ZOOM.
 */

export interface Zoom {
  scale: number;
  x: number;
  y: number;
}

export const MAX_ZOOM = 4;
export const FIT: Zoom = { scale: 1, x: 0, y: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A scale within fit (1) … MAX_ZOOM. */
export const clampScale = (scale: number): number => clamp(Number.isFinite(scale) ? scale : 1, 1, MAX_ZOOM);

/**
 * Keeps the zoomed image covering its frame: it can move at most half of what it grew on each side.
 *
 * @example
 * clampPan({ scale: 2, x: 500, y: 0 }, { width: 400, height: 300 }); // { scale: 2, x: 200, y: 0 }
 */
export function clampPan(zoom: Zoom, size: { width: number; height: number }): Zoom {
  const maxX = ((zoom.scale - 1) * size.width) / 2;
  const maxY = ((zoom.scale - 1) * size.height) / 2;
  return { scale: zoom.scale, x: clamp(zoom.x, -maxX, maxX), y: clamp(zoom.y, -maxY, maxY) };
}

/**
 * Zooms by `factor` keeping the point under the pointer still. `point` is the pointer's offset from the frame's
 * centre, in screen pixels; `size` is the fitted image size. Back at fit, the image is centred again.
 *
 * @example
 * zoomAt(FIT, 2, { x: 100, y: 0 }, { width: 400, height: 300 }); // { scale: 2, x: -100, y: 0 }
 */
export function zoomAt(zoom: Zoom, factor: number, point: { x: number; y: number }, size: { width: number; height: number }): Zoom {
  const scale = clampScale(zoom.scale * factor);
  if (scale === 1) return FIT;
  const ratio = scale / zoom.scale;
  return clampPan({ scale, x: point.x - (point.x - zoom.x) * ratio, y: point.y - (point.y - zoom.y) * ratio }, size);
}

/**
 * The zoom factor for one wheel event: a mouse wheel or a two-finger scroll (`pinch` false: gentle, about 1.2× per
 * mouse-wheel notch), or a trackpad pinch (Chrome and Firefox send it as a wheel with ctrlKey and small deltas, so it
 * is more sensitive). Lines and pages count as pixels; one event changes the zoom by at most e^0.5 (≈ 1.65×).
 *
 * @example
 * wheelFactor(-100, 0); // ≈ 1.22 (one mouse-wheel notch in)
 * wheelFactor(-10, 0, true); // ≈ 1.11 (a pinch step)
 */
export function wheelFactor(deltaY: number, deltaMode: number, pinch = false): number {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(clamp(-pixels * (pinch ? 0.01 : 0.002), -0.5, 0.5));
}

/**
 * Double-click: zoomed in → back to fit; at fit → the image's real size (100%) when that is bigger than fit, at least
 * 2× so a double-click always does something, at most MAX_ZOOM.
 *
 * @example
 * doubleClickScale(1, 1024, 512); // 2 (1024px image fitted at 512px: 100% is 2×)
 * doubleClickScale(2.5, 1024, 512); // 1
 */
export function doubleClickScale(current: number, naturalWidth: number, fittedWidth: number): number {
  if (current > 1.01) return 1;
  const real = fittedWidth > 0 && naturalWidth > 0 ? naturalWidth / fittedWidth : 2;
  return clampScale(Math.max(2, real));
}
