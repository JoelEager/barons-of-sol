import { describe, expect, it } from "vitest";
import type { GameEvent, PlayerRow } from "../../src/api";
import {
  eliminationBreakupTriggersForEvents,
  isEliminationBreakupEvent,
  shipIdsAtEliminationNode,
  shouldAnimateEliminationBreakup,
} from "../../src/board/eliminationBreakupModel";

function event(kind: string, extra: Partial<GameEvent> = {}): GameEvent {
  return { kind, player_id: "ada", ...extra };
}

describe("isEliminationBreakupEvent", () => {
  it("covers elimination and bankruptcy", () => {
    expect(isEliminationBreakupEvent(event("eliminated"))).toBe(true);
    expect(isEliminationBreakupEvent(event("bankrupt"))).toBe(true);
    expect(isEliminationBreakupEvent(event("moved"))).toBe(false);
  });
});

describe("eliminationBreakupTriggersForEvents", () => {
  it("records node_id and shares hop delay with elimination sound", () => {
    const triggers = eliminationBreakupTriggersForEvents(
      [
        event("moved", { player_id: "ada", path: ["Earth", "Luna", "Mars"] }),
        event("eliminated", { node_id: "Mars", detail: "camping" }),
      ],
      "ada",
    );
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toMatchObject({
      playerId: "ada",
      nodeId: "Mars",
      logIndex: 1,
    });
    expect(triggers[0].delayMs).toBeGreaterThan(0);
  });

  it("ignores eliminations with no node_id", () => {
    const triggers = eliminationBreakupTriggersForEvents([
      event("eliminated", { node_id: null }),
    ]);
    expect(triggers).toEqual([]);
  });
});

describe("shouldAnimateEliminationBreakup", () => {
  it("plays only for a single live append on a visible tab", () => {
    expect(shouldAnimateEliminationBreakup(1, false)).toBe(true);
    expect(shouldAnimateEliminationBreakup(0, false)).toBe(false);
    expect(shouldAnimateEliminationBreakup(2, false)).toBe(false);
    expect(shouldAnimateEliminationBreakup(1, true)).toBe(false);
  });
});

describe("shipIdsAtEliminationNode", () => {
  const row = (id: string, node_id: string, eliminated = false): PlayerRow => ({
    id,
    name: id,
    node_id,
    credits: 0,
    fuel: 0,
    unplaced_stations: 0,
    eliminated,
  });

  it("includes the eliminated seat for stacking", () => {
    expect(
      shipIdsAtEliminationNode(
        [row("ada", "Mars", true), row("bea", "Mars"), row("cy", "Earth")],
        "Mars",
        "ada",
      ),
    ).toEqual(["ada", "bea"]);
  });
});