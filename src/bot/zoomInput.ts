import { wheelFactor } from "./zoomMath";

/** What the full-size view does with the wheel and Safari's pinch (ImageViewer.tsx, task #1246). */
export interface ZoomInputHandlers {
  /** Zoom by a factor around a screen point. */
  zoomBy: (factor: number, clientX: number, clientY: number) => void;
}

type WheelLike = Event & { ctrlKey?: boolean; deltaY?: number; deltaMode?: number; clientX?: number; clientY?: number };
type GestureLike = Event & { scale?: number; clientX?: number; clientY?: number };

/**
 * Binds the zoom input to the view's frame and returns the unbind (operator 12-06: no key to hold). Every wheel zooms,
 * centred on the pointer: a mouse wheel, a two-finger scroll, and a trackpad pinch (Chrome and Firefox send it as a
 * wheel with ctrlKey, handled the same way). The listener is non-passive so the page itself never scrolls or zooms.
 * Safari sends pinch as gesture events. Panning a zoomed picture is by drag only (ImageViewer's pointer events).
 * ImageViewer binds it to the frame element through a callback ref, so it works on the first open even though the
 * Dialog's portal mounts the picture after the viewer renders.
 */
export function bindZoomInput(element: EventTarget, handlers: ZoomInputHandlers): () => void {
  const onWheel = (event: WheelLike) => {
    event.preventDefault();
    handlers.zoomBy(wheelFactor(event.deltaY ?? 0, event.deltaMode ?? 0, Boolean(event.ctrlKey)), event.clientX ?? 0, event.clientY ?? 0);
  };
  let gestureScale = 1;
  const onGestureStart = (event: GestureLike) => {
    event.preventDefault();
    gestureScale = 1;
  };
  const onGestureChange = (event: GestureLike) => {
    event.preventDefault();
    const scale = event.scale ?? 1;
    handlers.zoomBy(scale / gestureScale, event.clientX ?? 0, event.clientY ?? 0);
    gestureScale = scale;
  };
  element.addEventListener("wheel", onWheel as EventListener, { passive: false });
  element.addEventListener("gesturestart", onGestureStart as EventListener);
  element.addEventListener("gesturechange", onGestureChange as EventListener);
  return () => {
    element.removeEventListener("wheel", onWheel as EventListener);
    element.removeEventListener("gesturestart", onGestureStart as EventListener);
    element.removeEventListener("gesturechange", onGestureChange as EventListener);
  };
}
