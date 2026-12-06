import { describe, expect, it } from "vitest";
import { board, type GroupId } from "../../src/board/board";
import { GROUP_NAMES } from "../../src/config";
import { NODE_NAMES } from "../../src/board/nodeNames";

describe("display names", () => {
  it("names exactly the board's nodes", () => {
    expect(Object.keys(NODE_NAMES).sort()).toEqual(board.nodes.map((node) => node.id).sort());
    for (const name of Object.values(NODE_NAMES)) {
      expect(typeof name).toBe("string");
      expect(name.length).toBeGreaterThan(0);
    }
  });

  it("names every group", () => {
    expect(Object.keys(GROUP_NAMES).sort()).toEqual([...board.groups].sort());
    for (const group of board.groups) {
      expect(GROUP_NAMES[group as GroupId].length).toBeGreaterThan(0);
    }
  });
});
