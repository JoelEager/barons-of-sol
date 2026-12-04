export interface Viewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_WIDTH = 120;
const MAX_WIDTH = 8000;

export function parseViewBox(raw: string): Viewport {
  const parts = raw.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`invalid viewBox: ${raw}`);
  }
  return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
}

export function viewBoxString(viewport: Viewport): string {
  return `${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`;
}

export function clampViewport(viewport: Viewport): Viewport {
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, viewport.width));
  const height = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, viewport.height));
  return { ...viewport, width, height };
}

/** Zoom toward a point in SVG element pixel coordinates. */
export function zoomViewportAt(
  viewport: Viewport,
  factor: number,
  px: number,
  py: number,
  elementWidth: number,
  elementHeight: number,
): Viewport {
  if (elementWidth <= 0 || elementHeight <= 0) return viewport;
  const focusX = viewport.x + (px / elementWidth) * viewport.width;
  const focusY = viewport.y + (py / elementHeight) * viewport.height;
  const next = clampViewport({
    width: viewport.width / factor,
    height: viewport.height / factor,
    x: focusX - (px / elementWidth) * (viewport.width / factor),
    y: focusY - (py / elementHeight) * (viewport.height / factor),
  });
  return next;
}

export function panViewport(
  viewport: Viewport,
  dxPixels: number,
  dyPixels: number,
  elementWidth: number,
  elementHeight: number,
): Viewport {
  if (elementWidth <= 0 || elementHeight <= 0) return viewport;
  return {
    ...viewport,
    x: viewport.x - (dxPixels / elementWidth) * viewport.width,
    y: viewport.y - (dyPixels / elementHeight) * viewport.height,
  };
}

export const DRAG_CLICK_THRESHOLD_PX = 6;

export function exceededDragThreshold(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= DRAG_CLICK_THRESHOLD_PX;
}