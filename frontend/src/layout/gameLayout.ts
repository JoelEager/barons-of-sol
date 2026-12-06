import type { Viewport } from "../board/boardViewport";
import { EVENT_LOG_OPEN_KEY } from "../config";

export { EVENT_LOG_OPEN_KEY };

export const MOBILE_MAX_WIDTH_PX = 900;
export const EVENT_LOG_DRAWER_WIDTH_REM = 22;
export const EVENT_LOG_TAB_WIDTH_REM = 2.75;

export interface MapInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Size2d {
  width: number;
  height: number;
}

/** Width reserved on the left for the event log drawer (open or collapsed tab). */
export function eventLogLaneWidthPx(logOpen: boolean, remPx = 16): number {
  return (logOpen ? EVENT_LOG_DRAWER_WIDTH_REM : EVENT_LOG_TAB_WIDTH_REM) * remPx;
}

export function readLogOpenPreference(storage: Storage | undefined): boolean {
  if (!storage) return true;
  try {
    const raw = storage.getItem(EVENT_LOG_OPEN_KEY);
    if (raw === "0") return false;
    if (raw === "1") return true;
  } catch {
    // ignore
  }
  return true;
}

export function writeLogOpenPreference(storage: Storage | undefined, open: boolean): void {
  if (!storage) return;
  try {
    storage.setItem(EVENT_LOG_OPEN_KEY, open ? "1" : "0");
  } catch {
    // ignore
  }
}

/** Obstructed map overlays (menu, players, action card, zoom) in CSS pixels. */
export function desktopOverlayInsets(remPx = 16): MapInsets {
  return {
    left: 0.5 * remPx,
    right: 14 * remPx,
    top: 3.25 * remPx,
    bottom: 12 * remPx,
  };
}

export function mobileOverlayInsets(sheetPeekPx: number): MapInsets {
  return {
    left: 0,
    right: 0,
    top: 48,
    bottom: sheetPeekPx,
  };
}

export function availableMapArea(mapSize: Size2d, insets: MapInsets): Size2d {
  return {
    width: Math.max(0, mapSize.width - insets.left - insets.right),
    height: Math.max(0, mapSize.height - insets.top - insets.bottom),
  };
}

/** Fit the full base board inside the unobstructed map area; centered on the board baseline. */
export function viewportFitInArea(
  base: Viewport,
  mapSize: Size2d,
  insets: MapInsets,
  paddingRatio = 0.03,
): Viewport {
  const area = availableMapArea(mapSize, insets);
  if (area.width <= 0 || area.height <= 0) return { ...base };

  const padX = base.width * paddingRatio;
  const padY = base.height * paddingRatio;
  const needW = base.width + padX * 2;
  const needH = base.height + padY * 2;

  const k = Math.max(needW / area.width, needH / area.height);
  const width = k * area.width;
  const height = k * area.height;

  const baseCx = base.x + base.width / 2;
  const baseCy = base.y + base.height / 2;
  return {
    x: baseCx - width / 2,
    y: baseCy - height / 2,
    width,
    height,
  };
}

export function isMobileLayout(viewportWidth: number): boolean {
  return viewportWidth <= MOBILE_MAX_WIDTH_PX;
}

/** SVG coordinate width for the default mobile “follow ship” zoom (see orrery mockup mobile-focus). */
export const MOBILE_MAP_FOCUS_WIDTH_SVG = 300;

/** Center the viewport on a board point with a fixed SVG width (mobile follow mode). */
export function viewportFocusOnPoint(
  point: { x: number; y: number },
  mapSize: Size2d,
  insets: MapInsets,
  focusWidthSvg = MOBILE_MAP_FOCUS_WIDTH_SVG,
): Viewport {
  const area = availableMapArea(mapSize, insets);
  if (area.width <= 0 || area.height <= 0) {
    return { x: point.x - focusWidthSvg / 2, y: point.y - focusWidthSvg / 2, width: focusWidthSvg, height: focusWidthSvg };
  }
  const height = focusWidthSvg * (area.height / area.width);
  return {
    x: point.x - focusWidthSvg / 2,
    y: point.y - height / 2,
    width: focusWidthSvg,
    height,
  };
}