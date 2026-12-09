import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PREVIEW_AFTER_BREAKUP_MS,
  PREVIEW_AFTER_SHEET_CLOSE_MS,
  runShipBreakupPreview,
  shipBreakupPreviewSchedule,
} from "../../src/board/shipBreakupPreview";
import { BREAKUP_DURATION_MS } from "../../src/board/eliminationBreakupAnimation";

describe("shipBreakupPreviewSchedule", () => {
  it("waits for the sheet close, breakup duration, then a post-hold before restore", () => {
    const schedule = shipBreakupPreviewSchedule();
    expect(schedule.breakupStartMs).toBe(PREVIEW_AFTER_SHEET_CLOSE_MS);
    expect(schedule.restoreMs).toBe(
      PREVIEW_AFTER_SHEET_CLOSE_MS + BREAKUP_DURATION_MS + PREVIEW_AFTER_BREAKUP_MS,
    );
  });
});

describe("runShipBreakupPreview", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides and plays breakup after the sheet-close delay, then restores after breakup and hold", () => {
    const onHideShipAndBreakup = vi.fn();
    const onRestoreShip = vi.fn();
    runShipBreakupPreview({ onHideShipAndBreakup, onRestoreShip });

    expect(onHideShipAndBreakup).not.toHaveBeenCalled();
    expect(onRestoreShip).not.toHaveBeenCalled();

    vi.advanceTimersByTime(PREVIEW_AFTER_SHEET_CLOSE_MS - 1);
    expect(onHideShipAndBreakup).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onHideShipAndBreakup).toHaveBeenCalledTimes(1);
    expect(onRestoreShip).not.toHaveBeenCalled();

    vi.advanceTimersByTime(BREAKUP_DURATION_MS + PREVIEW_AFTER_BREAKUP_MS - 1);
    expect(onRestoreShip).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onRestoreShip).toHaveBeenCalledTimes(1);
  });

  it("cancel clears pending restore so the ship is not shown twice", () => {
    const onHideShipAndBreakup = vi.fn();
    const onRestoreShip = vi.fn();
    const cancel = runShipBreakupPreview({ onHideShipAndBreakup, onRestoreShip });

    vi.advanceTimersByTime(PREVIEW_AFTER_SHEET_CLOSE_MS);
    cancel();
    vi.advanceTimersByTime(BREAKUP_DURATION_MS + PREVIEW_AFTER_BREAKUP_MS + 100);

    expect(onHideShipAndBreakup).toHaveBeenCalledTimes(1);
    expect(onRestoreShip).not.toHaveBeenCalled();
  });
});