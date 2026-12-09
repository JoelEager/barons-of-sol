import { BREAKUP_DURATION_MS } from "./eliminationBreakupAnimation";

export const PREVIEW_AFTER_SHEET_CLOSE_MS = 400;
export const PREVIEW_AFTER_BREAKUP_MS = 600;

export const PREVIEW_BREAKUP_START_MS = PREVIEW_AFTER_SHEET_CLOSE_MS;
export const PREVIEW_RESTORE_MS =
  PREVIEW_AFTER_SHEET_CLOSE_MS + BREAKUP_DURATION_MS + PREVIEW_AFTER_BREAKUP_MS;

export interface ShipBreakupPreviewSchedule {
  sheetCloseDelayMs: number;
  breakupStartMs: number;
  restoreMs: number;
  breakupDurationMs: number;
  postBreakupHoldMs: number;
}

export function shipBreakupPreviewSchedule(): ShipBreakupPreviewSchedule {
  return {
    sheetCloseDelayMs: PREVIEW_AFTER_SHEET_CLOSE_MS,
    breakupStartMs: PREVIEW_BREAKUP_START_MS,
    restoreMs: PREVIEW_RESTORE_MS,
    breakupDurationMs: BREAKUP_DURATION_MS,
    postBreakupHoldMs: PREVIEW_AFTER_BREAKUP_MS,
  };
}

export interface ShipBreakupPreviewCallbacks {
  onHideShipAndBreakup: () => void;
  onRestoreShip: () => void;
}

export interface PreviewTimerScheduler {
  setTimeout(handler: () => void, delayMs: number): ReturnType<typeof setTimeout>;
  clearTimeout(id: ReturnType<typeof setTimeout>): void;
}

const defaultScheduler: PreviewTimerScheduler = {
  setTimeout: (handler, delayMs) => setTimeout(handler, delayMs),
  clearTimeout: (id) => clearTimeout(id),
};

/** Dev-only local preview: no game state changes; callers hide/show the ship around this timeline. */
export function runShipBreakupPreview(
  callbacks: ShipBreakupPreviewCallbacks,
  scheduler: PreviewTimerScheduler = defaultScheduler,
): () => void {
  const { breakupStartMs, restoreMs } = shipBreakupPreviewSchedule();
  const timers: ReturnType<typeof setTimeout>[] = [];

  const startTimer = scheduler.setTimeout(() => {
    callbacks.onHideShipAndBreakup();
  }, breakupStartMs);
  timers.push(startTimer);

  const restoreTimer = scheduler.setTimeout(() => {
    callbacks.onRestoreShip();
  }, restoreMs);
  timers.push(restoreTimer);

  return () => {
    for (const timer of timers) scheduler.clearTimeout(timer);
  };
}