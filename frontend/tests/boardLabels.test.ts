import { describe, expect, it } from "vitest";
import { shouldShowNodeLabel } from "../src/game/boardLabels";
import { parseViewBox } from "../src/game/boardViewport";

describe("boardLabels", () => {
  const base = parseViewBox("0 0 2000 1500");

  it("hides labels when zoomed out", () => {
    const wide = { ...base, width: base.width * 1.2 };
    expect(shouldShowNodeLabel(wide, base)).toBe(false);
  });

  it("shows labels when zoomed in past threshold", () => {
    const tight = { ...base, width: base.width * 0.6 };
    expect(shouldShowNodeLabel(tight, base)).toBe(true);
  });

  it("shows labels for landable or occupied nodes", () => {
    const wide = { ...base, width: base.width * 1.2 };
    expect(shouldShowNodeLabel(wide, base, { landable: true })).toBe(true);
    expect(shouldShowNodeLabel(wide, base, { hasShips: true })).toBe(true);
  });
});