import strings from "../strings";

/**
 * The image card's tooltip (task #1246): it says the picture drags into the post only where it does (the block
 * editor), otherwise only that a click shows it full size.
 */
export const imageTooltip = (canDrag: boolean): string => (canDrag ? strings.image_view_drag : strings.image_view_click);
