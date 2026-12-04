import { describe, expect, it } from "vitest";
import { board, nodesById } from "../src/game/board";
import {
  boardLayout,
  buildBoardEdges,
  layoutById,
  layoutViewBox,
} from "../src/game/boardLayout";

describe("spatial board layout", () => {
  it("covers every flight-map node", () => {
    const coords = layoutById();
    expect(boardLayout).toHaveLength(91);
    for (const id of nodesById().keys()) {
      expect(coords.has(id), id).toBe(true);
    }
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