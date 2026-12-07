import { describe, expect, it } from "vitest";
import { layoutById, orreryMoonClusters } from "../../src/board/boardLayout";
import { gasGiantMarkers } from "../../src/board/gasGiants";

describe("gas giant markers", () => {
  const positions = layoutById();
  const markers = gasGiantMarkers(positions);

  it("uses cluster centers with consistent relative disk sizes", () => {
    const uranus = markers.find((marker) => marker.id === "Uranus")!;
    const neptune = markers.find((marker) => marker.id === "Neptune")!;
    expect(neptune.r).toBe(uranus.r);
    const jupiter = markers.find((marker) => marker.id === "Jupiter")!;
    expect(jupiter.r).toBeGreaterThan(markers.find((marker) => marker.id === "Saturn")!.r);
    expect(jupiter.cx).toBeCloseTo(orreryMoonClusters!.Jupiter.cx, 0);
  });

  it("accepts cluster overrides for the layout editor", () => {
    const overrides = {
      ...orreryMoonClusters!,
      Jupiter: { ...orreryMoonClusters!.Jupiter, cx: 12, cy: -34 },
    };
    const jupiter = gasGiantMarkers(positions, overrides).find((marker) => marker.id === "Jupiter")!;
    expect(jupiter.cx).toBe(12);
    expect(jupiter.cy).toBe(-34);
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
