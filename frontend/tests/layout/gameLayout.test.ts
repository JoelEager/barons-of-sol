import { describe, expect, it } from "vitest";
import {
  availableMapArea,
  desktopOverlayInsets,
  viewportFitInArea,
  viewportFocusOnPoint,
  SHIP_FOCUS_WIDTH_SVG,
} from "../../src/layout/gameLayout";
import { parseViewBox } from "../../src/board/boardViewport";

describe("gameLayout", () => {
  it("subtracts overlay insets from the map area", () => {
    const area = availableMapArea(
      { width: 1000, height: 800 },
      desktopOverlayInsets(16),
    );
    expect(area.width).toBeLessThan(1000);
    expect(area.height).toBeLessThan(800);
  });

  it("fits the baseline board inside the unobstructed rect", () => {
    const base = parseViewBox("0 0 2000 1500");
    const fitted = viewportFitInArea(
      base,
      { width: 800, height: 600 },
      { left: 0, right: 200, top: 50, bottom: 180 },
    );
    expect(fitted.width).toBeGreaterThanOrEqual(base.width);
    expect(fitted.height).toBeGreaterThanOrEqual(base.height);
    const baseCx = base.x + base.width / 2;
    const baseCy = base.y + base.height / 2;
    expect(fitted.x + fitted.width / 2).toBeCloseTo(baseCx, 0);
    expect(fitted.y + fitted.height / 2).toBeCloseTo(baseCy, 0);
  });

  it("centers the ship-focus zoom on a node", () => {
    const focus = viewportFocusOnPoint(
      { x: 100, y: 50 },
      { width: 390, height: 844 },
      { left: 0, right: 0, top: 48, bottom: 140 },
      SHIP_FOCUS_WIDTH_SVG,
    );
    expect(focus.width).toBe(SHIP_FOCUS_WIDTH_SVG);
    expect(focus.x + focus.width / 2).toBeCloseTo(100, 5);
    expect(focus.y + focus.height / 2).toBeCloseTo(50, 5);
  });
});