import { describe, expect, it } from "vitest";
import { layoutById } from "../../src/board/boardLayout";
import { gasGiantMarkers, SOL_MARKER } from "../../src/board/gasGiants";

describe("gas giant markers", () => {
  const positions = layoutById();
  const markers = gasGiantMarkers(positions);

  it("places one disk inside each gas-giant orbit", () => {
    expect(markers.map((marker) => marker.name)).toEqual([
      "Jupiter",
      "Saturn",
      "Uranus",
      "Neptune",
    ]);
    for (const marker of markers) {
      expect(marker.r).toBeGreaterThan(48);
    }
    const uranus = markers.find((marker) => marker.id === "Uranus")!;
    const neptune = markers.find((marker) => marker.id === "Neptune")!;
    expect(neptune.r).toBe(uranus.r);
    expect(neptune.r).toBeLessThan(markers.find((marker) => marker.id === "Saturn")!.r);
    expect(gasGiantMarkers().find((marker) => marker.id === "Saturn")!.r).toBe(80.13548687383707);
    const jupiter = markers.find((marker) => marker.id === "Jupiter")!;
    expect(jupiter.r).toBeLessThan(SOL_MARKER.r);
    expect(jupiter.r).toBeGreaterThan(markers.find((marker) => marker.id === "Saturn")!.r);
  });

  it("keeps each disk clear of its orbit nodes", () => {
    for (const marker of markers) {
      const prefix = marker.id;
      const nearby = [...positions.values()].filter(
        (point) =>
          point.id.startsWith(`${prefix}_`) ||
          point.id === `Dock_${prefix}` ||
          point.id === `Lab_${prefix}`,
      );
      for (const point of nearby) {
        const distance = Math.hypot(point.x - marker.cx, point.y - marker.cy);
        expect(distance).toBeGreaterThan(marker.r + 16);
      }
    }
  });
});
