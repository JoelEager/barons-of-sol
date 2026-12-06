import { describe, expect, it } from "vitest";
import {
  board,
  consumesFuel,
  isLandable,
  nodesById,
  parseBoard,
  startNode,
} from "../../src/board/board";

describe("flight map", () => {
  it("parses the canonical file", () => {
    expect(parseBoard(board)).toBe(board);
    expect(startNode().id).toBe("Earth");
  });

  it("has the canonical census", () => {
    expect(board.nodes).toHaveLength(91);
    const deeds = board.nodes.filter((node) => node.deed);
    expect(deeds).toHaveLength(48);
    expect(deeds.reduce((sum, node) => sum + (node.deed?.price ?? 0), 0)).toBe(8810);
    expect(board.nodes.filter((node) => node.kind === "station")).toHaveLength(9);
    expect(board.rules.landEarthCredits).toBe(1000);
    expect(board.rules.passEarthCredits).toBe(500);
    expect(board.rules.maxFuel).toBe(25);

    const byId = nodesById();
    expect(byId.size).toBe(91);
    const tethys = byId.get("Saturn_Tethys");
    expect(tethys?.deed?.fuel.at(-1)).toBe(90);
    expect(byId.get("Jupiter_Sinope")?.arrivalMinFuel).toBe(5);
    expect(byId.get("Station_4")?.bonus).toEqual({ type: "free_station", amount: 1 });
  });

  it("connects every successor and agrees on which nodes burn fuel", () => {
    const byId = nodesById();
    for (const node of board.nodes) {
      expect(consumesFuel(node.kind)).toBe(node.kind === "body");
      expect(isLandable(node.kind)).toBe(node.kind !== "well_orbit" && node.kind !== "well_pull");
      for (const nextId of node.next) {
        expect(byId.has(nextId), `${node.id} -> ${nextId}`).toBe(true);
      }
    }
    const branches = board.nodes.filter((node) => node.next.length === 2).map((node) => node.id);
    expect(branches.sort()).toEqual([
      "Jupiter_Ganymede",
      "Saturn_Hyperion",
      "Space_Neptune_4",
      "Uranus_Ariel",
    ]);
  });

  it("rejects a document that is not the map", () => {
    expect(() => parseBoard({})).toThrow(/schema/);
  });
});
