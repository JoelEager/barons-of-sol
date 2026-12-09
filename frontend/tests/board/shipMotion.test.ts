import { describe, expect, it, vi } from "vitest";
import {
  bobDelayForPlayer,
  detectPositionChanges,
  hopDurationMs,
  hopPath,
  reserveShipOrigins,
  shouldSnapMoves,
  sleepWhileVisible,
} from "../../src/board/shipMotion";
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
  it("accelerates long movement animations without dropping below a readable hop speed", () => {
    expect(hopDurationMs(1)).toBe(250);
    expect(hopDurationMs(7)).toBe(250);
    expect(hopDurationMs(8)).toBe(225);
    expect(hopDurationMs(18)).toBe(100);
    expect(hopDurationMs(30)).toBe(70);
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

  it("flies the server's orbit path exactly", () => {
    const flown = [
      "Jupiter_Ganymede",
      "Jupiter_Sinope",
      "Well_Jupiter_1",
      "Well_Jupiter_2",
      "Well_Jupiter_3",
      "Well_Jupiter_4",
      "Station_3",
    ];
    expect(hopPath("Jupiter_Ganymede", "Station_3", flown)).toEqual(flown);
  });

  it("hops straight to the destination when the event has no path", () => {
    expect(hopPath("Earth", "Earth_Moon", null)).toEqual(["Earth", "Earth_Moon"]);
  });

  it("reserves the origin before a new destination can be drawn", () => {
    const known = { ada: "Earth" };
    const reserved = reserveShipOrigins({}, [player("ada", "Station_1")], known, false);
    expect(reserved.poses.ada).toEqual({ nodeId: "Earth", hopping: true });
    expect(reserved.moves).toEqual([{ playerId: "ada", from: "Earth", to: "Station_1" }]);
    // Known still holds the origin: the pose remains reserved on re-renders
    // until the animation reaches its destination.
    expect(known.ada).toBe("Earth");
    expect(reserveShipOrigins(reserved.poses, [player("ada", "Station_1")], known, false).poses.ada)
      .toEqual({ nodeId: "Earth", hopping: true });
  });

  it("settles immediately when asked to skip animation", () => {
    const known = { ada: "Earth" };
    const reserved = reserveShipOrigins({}, [player("ada", "Station_1")], known, true);
    expect(reserved.poses.ada).toEqual({ nodeId: "Station_1", hopping: false });
    expect(reserved.moves).toEqual([]);
    expect(known.ada).toBe("Station_1");
  });

  it("skips sleepWhileVisible while hidden", async () => {
    vi.useFakeTimers();
    try {
      const hidden = true;
      const done = sleepWhileVisible(60000, () => hidden).then(() => "done");
      await vi.runAllTimersAsync();
      await expect(done).resolves.toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sleeps the full duration while visible", async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      void sleepWhileVisible(100, () => false).then(() => {
        done = true;
      });
      await vi.advanceTimersByTimeAsync(99);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("staggers bob delay per player id", () => {
    expect(bobDelayForPlayer("ada")).not.toBe(bobDelayForPlayer("bea"));
  });
});