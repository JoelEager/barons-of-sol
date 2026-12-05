import type { NodeKind } from "./board";
import type { Viewport } from "./boardViewport";

/** Space lanes and gravity wells stay unmarked; the icons carry their meaning. */
export function showsMapLabel(kind: NodeKind): boolean {
  return kind !== "space" && kind !== "well_orbit" && kind !== "well_pull";
}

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