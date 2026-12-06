import { describe, expect, it } from "vitest";
import { buildAdjacency, shortestPath } from "../../src/board/shipGraph";

describe("shipGraph", () => {
  const adj = buildAdjacency([
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "a", to: "d" },
    { from: "d", to: "c" },
  ]);

  it("finds shortest path", () => {
    expect(shortestPath(adj, "a", "c")).toEqual(["a", "b", "c"]);
    expect(shortestPath(adj, "a", "a")).toEqual(["a"]);
  });

  it("returns direct hop when unreachable", () => {
    const lone = buildAdjacency([{ from: "x", to: "y" }]);
    expect(shortestPath(lone, "x", "z")).toEqual(["x", "z"]);
  });
});