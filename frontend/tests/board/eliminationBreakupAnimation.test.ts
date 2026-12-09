import { describe, expect, it } from "vitest";
import {
  breakupAnimationCss,
  breakupPieceMotions,
  BREAKUP_DURATION_MS,
  BREAKUP_SPLIT_MS,
} from "../../src/board/eliminationBreakupAnimation";

describe("breakupPieceMotions", () => {
  it("drifts each piece 10–18 units deterministically", () => {
    const motions = breakupPieceMotions(42);
    expect(motions).toHaveLength(5);
    for (const motion of motions) {
      const distance = Math.hypot(motion.dx, motion.dy);
      expect(distance).toBeGreaterThanOrEqual(10);
      expect(distance).toBeLessThanOrEqual(18.01);
    }
    expect(breakupPieceMotions(42)).toEqual(motions);
  });
});

describe("breakupAnimationCss", () => {
  it("anchors the split at 400ms of a 1600ms timeline", () => {
    const css = breakupAnimationCss("brk-test", "#ff0000", 9);
    expect(css).toContain("@keyframes brk-test-hull");
    expect(css).toContain(`${(BREAKUP_SPLIT_MS / BREAKUP_DURATION_MS) * 100}%`);
  });
});