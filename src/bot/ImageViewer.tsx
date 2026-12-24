import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { Box, Dialog, IconButton, Tooltip } from "@mui/material";
import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent } from "react";
import strings from "../strings";
import { bindZoomInput } from "./zoomInput";
import { clampPan, doubleClickScale, FIT, zoomAt, type Zoom } from "./zoomMath";
import { PAPER } from "./colors";

/**
 * An image shown full size; closes on the button, Escape or a click outside (task #1246):
 * - zoom: pinch and plain scroll (mouse wheel or two-finger scroll, no key held), centred on the pointer; Safari's
 *   gesture events; two-finger pinch on touch screens; double-click for the real size and back; fit … 4×, no animation
 *   (nothing to reduce for reduced motion);
 * - zoomed in, dragging pans the picture (drag only; scrolling zooms);
 * - at fit, with `onDragStart` (the chat's images in the block editor), the picture drags into the post like the card:
 *   the view hides as the drag starts so the editor takes the drop, and closes when the drag ends.
 */
export default function ImageViewer({ src, onClose, onDragStart }: { src: string | null; onClose: () => void; onDragStart?: (event: DragEvent<HTMLImageElement>) => void }) {
  const [zoom, setZoom] = useState<Zoom>(FIT);
  const [dragging, setDragging] = useState(false);
  const [panning, setPanning] = useState(false);
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef<{ x: number; y: number; distance: number } | null>(null);

  // A new picture opens at fit.
  useEffect(() => {
    setZoom(FIT);
    setDragging(false);
  }, [src]);

  /** The fitted image size (its box without the zoom) and the pointer's offset from its centre. */
  const frame = (clientX: number, clientY: number) => {
    const element = frameEl ?? image.current?.parentElement;
    if (!element) return null;
    const box = element.getBoundingClientRect();
    return { size: { width: box.width, height: box.height }, point: { x: clientX - box.left - box.width / 2, y: clientY - box.top - box.height / 2 } };
  };
  const zoomBy = (factor: number, clientX: number, clientY: number) => {
    const at = frame(clientX, clientY);
    if (at) setZoom((current) => zoomAt(current, factor, at.point, at.size));
  };

  // Wheel and Safari pinch: bound to the frame through a callback ref (state), so the effect runs when the Dialog's
  // portal mounts it; a plain ref was still null on the first open and zoom only worked after a double-click.
  const latestZoomBy = useRef(zoomBy);
  latestZoomBy.current = zoomBy;
  useEffect(() => {
    if (!frameEl) return;
    return bindZoomInput(frameEl, { zoomBy: (factor, x, y) => latestZoomBy.current(factor, x, y) });
  }, [frameEl]);

  const onDoubleClick = (event: MouseEvent<HTMLImageElement>) => {
    const element = event.currentTarget;
    const at = frame(event.clientX, event.clientY);
    if (!at) return;
    const target = doubleClickScale(zoom.scale, element.naturalWidth, at.size.width);
    setZoom(zoomAt(zoom, target / zoom.scale, at.point, at.size));
  };

  // Pointer events: one pointer pans a zoomed picture, two pinch (touch screens).
  const onPointerDown = (event: PointerEvent<HTMLImageElement>) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1 && zoom.scale === 1 && event.pointerType === "mouse") return; // the native drag
    event.currentTarget.setPointerCapture(event.pointerId);
    last.current = null;
    setPanning(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLImageElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...pointers.current.values()];
    const centre = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
    const distance = b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    const previous = last.current;
    last.current = { ...centre, distance };
    if (!previous) return;
    if (b && previous.distance > 0) zoomBy(distance / previous.distance, centre.x, centre.y);
    else if (!b && zoomRef.current.scale > 1) {
      const at = frame(centre.x, centre.y);
      if (at) setZoom((current) => clampPan({ ...current, x: current.x + centre.x - previous.x, y: current.y + centre.y - previous.y }, at.size));
    }
  };
  const onPointerUp = (event: PointerEvent<HTMLImageElement>) => {
    pointers.current.delete(event.pointerId);
    last.current = null;
    if (!pointers.current.size) setPanning(false);
  };

  const canDrag = Boolean(onDragStart) && zoom.scale === 1;
  const dragOut = (event: DragEvent<HTMLImageElement>) => {
    if (!canDrag || !onDragStart) {
      event.preventDefault();
      return;
    }
    onDragStart(event);
    // Hidden on the next tick (hiding the source during dragstart can cancel the drag), closed when it ends.
    window.setTimeout(() => setDragging(true), 0);
    event.currentTarget.addEventListener("dragend", () => window.setTimeout(onClose, 0), { once: true });
  };

  return (
    <Dialog
      open={Boolean(src)}
      onClose={onClose}
      maxWidth={false}
      // While dragging into the post, the view (and its backdrop) lets the editor underneath take the drop.
      sx={dragging ? { visibility: "hidden", pointerEvents: "none" } : undefined}
      PaperProps={{ sx: { m: 2, bgcolor: "transparent", boxShadow: "none", overflow: "visible" } }}
    >
      <Tooltip title={strings.ask_close}>
        <IconButton
          aria-label={strings.ask_close}
          onClick={onClose}
          size="small"
          sx={{ position: "absolute", top: -14, right: -14, zIndex: 1, bgcolor: PAPER, boxShadow: 2, "&:hover, &:focus": { bgcolor: PAPER, color: "primary.main" } }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      {src && (
        <Box ref={setFrameEl} sx={{ overflow: "hidden", borderRadius: 2, bgcolor: "#FFFFFF", touchAction: "none" }} data-rwpbot-viewer="">
          <Box
            component="img"
            ref={image}
            src={src}
            alt=""
            title={canDrag ? strings.image_viewer_drag_hint : strings.image_viewer_zoom_hint}
            draggable={canDrag}
            onDragStart={dragOut}
            onDoubleClick={onDoubleClick}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            data-rwpbot-zoom={zoom.scale.toFixed(2)}
            sx={{
              display: "block",
              maxWidth: "calc(100vw - 64px)",
              maxHeight: "calc(100vh - 96px)",
              transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
              transformOrigin: "center",
              cursor: zoom.scale > 1 ? (panning ? "grabbing" : "grab") : canDrag ? "grab" : "zoom-in",
              userSelect: "none",
            }}
          />
        </Box>
      )}
    </Dialog>
  );
}
