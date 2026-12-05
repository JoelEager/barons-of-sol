import type { NodeKind } from "./board";
import type { Viewport } from "./boardViewport";

/** Space lanes and gravity wells stay unmarked; the icons carry their meaning. */
export function showsMapLabel(kind: NodeKind): boolean {
  return kind !== "space" && kind !== "well_orbit" && kind !== "well_pull";
}

/** SVG user units for `.label` in BoardMap — keep in sync with the stylesheet. */
export const MAP_LABEL_FONT_SVG = 7.5;

/** Minimum on-screen label size (CSS px) before zoom-based labels appear. */
export const MIN_MAP_LABEL_SCREEN_PX = 10;

/** Rendered label height in CSS pixels for the current viewBox and map width. */
export function mapLabelScreenPx(viewport: Viewport, mapWidthPx: number): number {
  if (mapWidthPx <= 0 || viewport.width <= 0) return 0;
  return MAP_LABEL_FONT_SVG * (mapWidthPx / viewport.width);
}

export function shouldShowNodeLabel(
  viewport: Viewport,
  mapWidthPx: number,
  options: {
    landable?: boolean;
    hasShips?: boolean;
    hovered?: boolean;
  } = {},
): boolean {
  if (options.landable || options.hasShips || options.hovered) return true;
  return mapLabelScreenPx(viewport, mapWidthPx) >= MIN_MAP_LABEL_SCREEN_PX;
}