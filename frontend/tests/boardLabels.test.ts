import { describe, expect, it } from "vitest";
import { shouldShowNodeLabel, showsMapLabel } from "../src/game/boardLabels";
import { parseViewBox } from "../src/game/boardViewport";

describe("boardLabels", () => {
  const base = parseViewBox("0 0 2000 1500");

  it("hides labels when zoomed far out", () => {
    const wide = { ...base, width: base.width * 2 };
    expect(shouldShowNodeLabel(wide, base)).toBe(false);
  });

  it("shows labels just inside the adjusted font-size threshold", () => {
    const wide = { ...base, width: base.width * 1.1 };
    expect(shouldShowNodeLabel(wide, base)).toBe(true);
  });

  it("hides labels just beyond the adjusted font-size threshold", () => {
    const wider = { ...base, width: base.width * 1.2 };
    expect(shouldShowNodeLabel(wider, base)).toBe(false);
  });

  it("leaves space lanes and gravity wells unlabeled", () => {
    expect(showsMapLabel("space")).toBe(false);
    expect(showsMapLabel("well_orbit")).toBe(false);
    expect(showsMapLabel("well_pull")).toBe(false);
    expect(showsMapLabel("body")).toBe(true);
    expect(showsMapLabel("station")).toBe(true);
  });

  it("shows labels for landable or occupied nodes", () => {
    const wide = { ...base, width: base.width * 1.2 };
    expect(shouldShowNodeLabel(wide, base, { landable: true })).toBe(true);
    expect(shouldShowNodeLabel(wide, base, { hasShips: true })).toBe(true);
  });
});