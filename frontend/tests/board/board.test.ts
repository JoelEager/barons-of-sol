import { describe, expect, it } from "vitest";
import {
  board,
  consumesFuel,
  isLandable,
  nodesById,
  parseBoard,
} from "../../src/board/board";

describe("flight map", () => {
  it("parses the canonical file", () => {
    expect(parseBoard(board)).toBe(board);
    expect(board.nodes.filter((node) => node.start).map((node) => node.id)).toEqual(["Earth"]);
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
  });

  it("rejects a document that is not the map", () => {
    expect(() => parseBoard({})).toThrow(/schema/);
  });
});
