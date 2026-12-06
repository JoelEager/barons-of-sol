import { describe, expect, it } from "vitest";
import { board, nodesById } from "../../src/board/board";
import {
  boardLayout,
  buildBoardEdges,
  groupColor,
  layoutById,
  layoutViewBox,
} from "../../src/board/boardLayout";

describe("spatial board layout", () => {
  it("covers every flight-map node", () => {
    const coords = layoutById();
    expect(boardLayout).toHaveLength(91);
    for (const id of nodesById().keys()) {
      expect(coords.has(id), id).toBe(true);
    }
  });

  it("paints Mercury as a gray-brown, apart from Saturn and Jupiter", () => {
    expect(groupColor("Mercury")).toBe("#8d7355");
    expect(groupColor("Saturn")).not.toBe(groupColor("Mercury"));
    expect(groupColor("Jupiter")).not.toBe(groupColor("Mercury"));
  });

  it("builds unique edges from next links", () => {
    const edges = buildBoardEdges();
    expect(edges.length).toBeGreaterThan(80);
    const keys = new Set(edges.map((edge) => [edge.from, edge.to].sort().join("\0")));
    expect(keys.size).toBe(edges.length);
    for (const edge of edges) {
      const from = nodesById().get(edge.from);
      const to = nodesById().get(edge.to);
      expect(from?.next).toContain(edge.to);
      expect(to).toBeTruthy();
    }
  });

  it("has a finite viewBox", () => {
    const box = layoutViewBox();
    expect(box.split(" ").every((part) => Number.isFinite(Number(part)))).toBe(true);
  });
});