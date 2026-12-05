import { describe, expect, it } from "vitest";
import { board } from "../src/game/board";
import {
  LOCATION_KINDS,
  locationIconPath,
  nodeImportanceRadius,
  usesDeedMarker,
} from "../src/game/nodeMarkers";

describe("nodeMarkers", () => {

  it("assigns icons only to nodes without deeds", () => {
    for (const node of board.nodes) {
      const path = locationIconPath(node.kind, node);
      if (usesDeedMarker(node)) {
        expect(path).toBeNull();
      } else {
        expect(path).toBeTruthy();
        expect(LOCATION_KINDS).toContain(node.kind);
      }
    }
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