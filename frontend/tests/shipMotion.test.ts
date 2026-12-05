import { describe, expect, it } from "vitest";
import {
  HOP_MS,
  bobDelayForPlayer,
  detectPositionChanges,
  shouldSnapMoves,
} from "../src/game/shipMotion";

function player(id: string, node_id: string) {
  return {
    id,
    name: id,
    node_id,
    credits: 0,
    fuel: 10,
    unplaced_stations: 0,
    eliminated: false,
  };
}

describe("shipMotion", () => {
  it("exports hop timing", () => {
    expect(HOP_MS).toBe(250);
  });

  it("detects single position changes", () => {
    const known = { ada: "Mars" };
    const players = [player("ada", "Venus")];
    expect(detectPositionChanges(known, players)).toEqual([
      { playerId: "ada", from: "Mars", to: "Venus" },
    ]);
  });

  it("snap when multiple moves at once", () => {
    expect(shouldSnapMoves(2, false, 0)).toBe(true);
    expect(shouldSnapMoves(1, false, 0)).toBe(false);
  });

  it("staggers bob delay per player id", () => {
    expect(bobDelayForPlayer("ada")).not.toBe(bobDelayForPlayer("bea"));
  });
});