import { describe, expect, it } from "vitest";
import { shipRingOffset } from "../../src/board/shipPlacement";

describe("shipRingOffset", () => {
  it("places one ship to the side of its node", () => {
    expect(shipRingOffset(0, 1, true)).toEqual({ dx: 26, dy: 0 });
    expect(shipRingOffset(0, 1, false)).toEqual({ dx: 22, dy: 0 });
  });

  it("alternates four ships outward on both sides of a deed node", () => {
    const offsets = [0, 1, 2, 3].map((index) => shipRingOffset(index, 4, true));
    expect(offsets).toEqual([
      { dx: -26, dy: 0 },
      { dx: 26, dy: 0 },
      { dx: -40, dy: 0 },
      { dx: 40, dy: 0 },
    ]);
  });

  it("uses the tighter lane spacing for non-deed nodes", () => {
    const offsets = [0, 1, 2, 3].map((index) => shipRingOffset(index, 4, false));
    expect(offsets.map(({ dx }) => dx)).toEqual([-22, 22, -36, 36]);
  });
});
