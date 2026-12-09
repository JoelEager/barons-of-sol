import { describe, expect, it } from "vitest";
import { deedStateBeforeArrival, moveEventIndex, sortMovesByEventOrder } from "../../src/deeds/deedPlayback";

const move = {
  playerId: "bea",
  from: "Earth",
  to: "Station_1",
};

const moveEvent = {
  kind: "moved",
  player_id: "bea",
  node_id: "Station_1",
  path: ["Earth", "Well_Earth_1", "Station_1"],
};

describe("deedPlayback", () => {
  it("finds the latest movement event matching the animated route", () => {
    const events = [
      { ...moveEvent, node_id: "Mars", path: ["Earth", "Mars"] },
      moveEvent,
    ];
    expect(moveEventIndex(events, move)).toBe(1);
    expect(moveEventIndex(events, { ...move, from: "Mars" })).toBe(-1);
  });

  it("orders simultaneous ship changes by their movement events", () => {
    const beaMove = { playerId: "bea", from: "Earth", to: "Mars" };
    const cyMove = { playerId: "cy", from: "Venus", to: "Mercury" };
    const events = [
      { kind: "moved", player_id: "cy", node_id: "Mercury", path: ["Venus", "Mercury"] },
      { kind: "moved", player_id: "bea", node_id: "Mars", path: ["Earth", "Mars"] },
    ];

    expect(sortMovesByEventOrder([beaMove, cyMove], events)).toEqual([cyMove, beaMove]);
  });

  it("rewinds deed purchases and depot placements that occur after movement", () => {
    const replayed = deedStateBeforeArrival(
      {
        Station_1: { owner_id: "bea", has_station: false },
        Mars: { owner_id: "bea", has_station: true },
      },
      [
        moveEvent,
        { kind: "bought", player_id: "bea", node_id: "Station_1" },
        { kind: "ai_action", player_id: "bea", detail: "buy_deed" },
        { kind: "placed_station", player_id: "bea", node_id: "Mars" },
      ],
      move,
    );

    expect(replayed).toEqual({
      Station_1: { owner_id: null, has_station: false },
      Mars: { owner_id: "bea", has_station: false },
    });
  });

  it("restores the prior owner when rewinding a takeover", () => {
    const replayed = deedStateBeforeArrival(
      { Mars: { owner_id: "bea", has_station: true } },
      [
        moveEvent,
        { kind: "takeover", player_id: "bea", other_id: "ada", node_id: "Mars" },
      ],
      move,
    );

    expect(replayed?.Mars).toEqual({ owner_id: "ada", has_station: true });
  });

  it("rewinds a completed trade using the event terms", () => {
    const replayed = deedStateBeforeArrival(
      {
        Mars: { owner_id: "bea", has_station: true },
        Venus: { owner_id: "ada", has_station: false },
      },
      [
        moveEvent,
        {
          kind: "trade_completed",
          player_id: "ada",
          other_id: "bea",
          terms: {
            opener_id: "ada",
            partner_id: "bea",
            give_deeds: ["Mars"],
            give_credits: 0,
            get_deeds: ["Venus"],
            get_credits: 10,
          },
        },
      ],
      move,
    );

    expect(replayed).toEqual({
      Mars: { owner_id: "ada", has_station: true },
      Venus: { owner_id: "bea", has_station: false },
    });
  });

  it("leaves pre-movement deed changes visible", () => {
    const replayed = deedStateBeforeArrival(
      { Mars: { owner_id: "bea", has_station: true } },
      [
        { kind: "placed_station", player_id: "bea", node_id: "Mars" },
        moveEvent,
      ],
      move,
    );

    expect(replayed?.Mars).toEqual({ owner_id: "bea", has_station: true });
  });
});
