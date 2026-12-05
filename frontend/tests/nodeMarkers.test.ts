import { describe, expect, it } from "vitest";
import { board } from "../src/game/board";
import {
  LOCATION_ICON_SCALE,
  LOCATION_KINDS,
  bodyDiskRadius,
  locationIconPath,
  nodeImportanceRadius,
  usesDeedMarker,
} from "../src/game/nodeMarkers";

describe("nodeMarkers", () => {

  it("uses spheres for deed bodies and category icons for facilities", () => {
    for (const node of board.nodes) {
      const path = locationIconPath(node.kind, node);
      if (usesDeedMarker(node)) {
        expect(node.kind).toBe("body");
        expect(path).toBeNull();
      } else {
        expect(path).toBeTruthy();
        expect(LOCATION_KINDS).toContain(node.kind);
      }
    }
    for (const kind of ["dock", "lab"] as const) {
      const facility = board.nodes.find((n) => n.kind === kind)!;
      expect(facility.deed).toBeTruthy();
      expect(usesDeedMarker(facility)).toBe(false);
      expect(locationIconPath(kind, facility)).toBeTruthy();
    }
  });

  it("distinguishes space lanes from both kinds of gravity well", () => {
    const space = board.nodes.find((n) => n.kind === "space")!;
    const lane = locationIconPath(space.kind, space)!;
    expect(lane).not.toContain("M-6,6");
    for (const kind of ["well_orbit", "well_pull"] as const) {
      const well = board.nodes.find((n) => n.kind === kind)!;
      const marker = locationIconPath(kind, well)!;
      expect(marker).toBe(`${lane} M-5.8,-4.2 L-4.2,-5.8 L5.8,4.2 L4.2,5.8 Z`);
    }
  });

  it("swaps the Earth and Moon disk sizes", () => {
    const earth = board.nodes.find((node) => node.id === "Earth");
    const moon = board.nodes.find((node) => node.id === "Earth_Moon");
    expect(earth && moon).toBeTruthy();
    if (!earth || !moon) return;
    expect(bodyDiskRadius(earth)).toBe(14);
    expect(bodyDiskRadius(moon)).toBe(8 * LOCATION_ICON_SCALE);
    expect(bodyDiskRadius(earth)).toBeGreaterThan(bodyDiskRadius(moon));
  });

  it("scales deed and start nodes larger than space hops", () => {
    const earth = board.nodes.find((n) => n.start);
    const space = board.nodes.find((n) => n.kind === "space");
    expect(earth && space).toBeTruthy();
    if (earth && space) {
      expect(nodeImportanceRadius(earth)).toBeGreaterThan(nodeImportanceRadius(space));
    }
  });
});