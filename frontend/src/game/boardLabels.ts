import type { Viewport } from "./boardViewport";

/** Show node labels when zoomed in past this ratio (viewport narrower than baseline × ratio). */
export const LABEL_ZOOM_RATIO = 1.15;

export function shouldShowNodeLabel(
  viewport: Viewport,
  baseViewport: Viewport,
  options: {
    landable?: boolean;
    hasShips?: boolean;
    hovered?: boolean;
  } = {},
): boolean {
  if (options.landable || options.hasShips || options.hovered) return true;
  if (baseViewport.width <= 0) return false;
  return viewport.width < baseViewport.width * LABEL_ZOOM_RATIO;
}