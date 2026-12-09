import { describe, expect, it } from "vitest";
import {
  MAP_LABEL_FONT_SVG,
  MIN_MAP_LABEL_SCREEN_PX,
  mapLabelScreenPx,
  shouldShowNodeLabel,
  showsMapLabel,
} from "../../src/board/boardLabels";
import { parseViewBox } from "../../src/board/boardViewport";

describe("boardLabels", () => {
  const base = parseViewBox("0 0 2000 1500");
  const mapWidthPx = 800;

  it("hides labels when they would render below the screen minimum", () => {
    const zoomedOut = { ...base, width: 700 };
    expect(mapLabelScreenPx(zoomedOut, mapWidthPx)).toBeLessThan(MIN_MAP_LABEL_SCREEN_PX);
    expect(shouldShowNodeLabel(zoomedOut, mapWidthPx)).toBe(false);
  });

  it("shows labels when they meet the screen minimum", () => {
    const zoomedIn = { ...base, width: 550 };
    expect(mapLabelScreenPx(zoomedIn, mapWidthPx)).toBeGreaterThanOrEqual(MIN_MAP_LABEL_SCREEN_PX);
    expect(shouldShowNodeLabel(zoomedIn, mapWidthPx)).toBe(true);
  });

  it("uses the same threshold at different map widths once zoom matches screen size", () => {
    const viewport = { ...base, width: 600 };
    expect(mapLabelScreenPx(viewport, 400)).toBe(MAP_LABEL_FONT_SVG * (400 / 600));
    expect(mapLabelScreenPx(viewport, 1200)).toBe(MAP_LABEL_FONT_SVG * (1200 / 600));
    expect(shouldShowNodeLabel(viewport, 400)).toBe(false);
    expect(shouldShowNodeLabel(viewport, 1200)).toBe(true);
  });

  it("leaves space lanes and gravity wells unlabeled", () => {
    expect(showsMapLabel("space")).toBe(false);
    expect(showsMapLabel("well_orbit")).toBe(false);
    expect(showsMapLabel("well_pull")).toBe(false);
    expect(showsMapLabel("space_bar")).toBe(true);
    expect(showsMapLabel("body")).toBe(true);
    expect(showsMapLabel("station")).toBe(true);
  });

  it("shows labels for landable or occupied nodes", () => {
    const zoomedOut = { ...base, width: 1200 };
    expect(shouldShowNodeLabel(zoomedOut, mapWidthPx, { landable: true })).toBe(true);
    expect(shouldShowNodeLabel(zoomedOut, mapWidthPx, { hasShips: true })).toBe(true);
  });
});