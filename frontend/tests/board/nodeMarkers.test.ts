import { describe, expect, it } from "vitest";
import { board } from "../../src/board/board";
import {
  LOCATION_KINDS,
  MOON_BODY_DISK_RADIUS,
  bodyDiskRadius,
  locationIconPath,
  nodeImportanceRadius,
  usesDeedMarker,
} from "../../src/board/nodeMarkers";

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

  it("draws the space bar as a lone horizontal bar", () => {
    const bars = board.nodes.filter((n) => n.kind === "space_bar");
    expect(bars).toHaveLength(2);
    for (const bar of bars) {
      const icon = locationIconPath("space_bar", bar)!;
      expect(icon).toBe(
        "M-8.2,-2.2 H8.2 A0.8,0.8 0 0 1 9,-1.4 V1.4 A0.8,0.8 0 0 1 8.2,2.2 H-8.2 A0.8,0.8 0 0 1 -9,1.4 V-1.4 A0.8,0.8 0 0 1 -8.2,-2.2 Z",
      );
    }
  });

  it("emphasizes Earth, Venus, and Mars and shrinks their moons equally", () => {
    const earth = board.nodes.find((node) => node.id === "Earth");
    const venus = board.nodes.find((node) => node.id === "Venus");
    const mars = board.nodes.find((node) => node.id === "Mars");
    const earthMoon = board.nodes.find((node) => node.id === "Earth_Moon");
    const phobos = board.nodes.find((node) => node.id === "Mars_Phobos");
    const deimos = board.nodes.find((node) => node.id === "Mars_Deimos");
    const charon = board.nodes.find((node) => node.id === "Pluto_Charon");
    expect(earth && venus && mars && earthMoon && phobos && deimos && charon).toBeTruthy();
    if (!earth || !venus || !mars || !earthMoon || !phobos || !deimos || !charon) return;

    expect(bodyDiskRadius(earth)).toBe(bodyDiskRadius(venus));
    expect(bodyDiskRadius(earth)).toBe(bodyDiskRadius(mars));
    expect(bodyDiskRadius(earth)).toBeGreaterThan(bodyDiskRadius(earthMoon));

    expect(bodyDiskRadius(earthMoon)).toBe(MOON_BODY_DISK_RADIUS);
    expect(bodyDiskRadius(phobos)).toBe(MOON_BODY_DISK_RADIUS);
    expect(bodyDiskRadius(deimos)).toBe(MOON_BODY_DISK_RADIUS);
    expect(bodyDiskRadius(charon)).toBe(MOON_BODY_DISK_RADIUS);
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