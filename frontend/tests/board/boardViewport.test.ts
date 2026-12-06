import { describe, expect, it } from "vitest";
import {
  exceededDragThreshold,
  panViewport,
  parseViewBox,
  viewBoxString,
  zoomViewportAt,
} from "../../src/board/boardViewport";

describe("board viewport", () => {
  it("round-trips viewBox strings", () => {
    const v = parseViewBox("10 20 800 600");
    expect(viewBoxString(v)).toBe("10 20 800 600");
  });

  it("zooms in toward a focal point", () => {
    const start = parseViewBox("0 0 1000 1000");
    const zoomed = zoomViewportAt(start, 2, 500, 500, 1000, 1000);
    expect(zoomed.width).toBe(500);
    expect(zoomed.height).toBe(500);
    expect(zoomed.x).toBeCloseTo(250);
    expect(zoomed.y).toBeCloseTo(250);
  });

  it("pans by pixel delta", () => {
    const start = parseViewBox("0 0 1000 500");
    const panned = panViewport(start, 100, 50, 500, 250);
    expect(panned.x).toBe(-200);
    expect(panned.y).toBe(-100);
  });

  it("detects drag vs click", () => {
    expect(exceededDragThreshold(2, 2)).toBe(false);
    expect(exceededDragThreshold(8, 0)).toBe(true);
  });
});