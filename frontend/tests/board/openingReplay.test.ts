import { describe, expect, it } from "vitest";
import type { GameEvent } from "../../src/api";
import { openingMoveOrigins } from "../../src/board/openingReplay";

const ai = (id: string) => ({ id, is_ai: true });
const human = (id: string) => ({ id, is_ai: false });

function ev(event: { kind: string; player_id: string } & Partial<GameEvent>): GameEvent {
  return event;
}

describe("openingMoveOrigins", () => {
  it("replays a log containing only opening AI turns", () => {
    const events = [
      ev({ kind: "game_started", player_id: "ada" }),
      ev({ kind: "ai_action", player_id: "ada", detail: "roll" }),
      ev({
        kind: "moved",
        player_id: "ada",
        node_id: "Mercury",
        path: ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury"],
      }),
      ev({ kind: "bought", player_id: "ada", node_id: "Mercury" }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
      // A turn-ending AI step is credited to the next seat, even a human one.
      ev({ kind: "ai_action", player_id: "bea", detail: "end_turn" }),
    ];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toEqual({
      ada: "Earth",
    });
  });

  it("returns null once a human seat has moved", () => {
    const events = [
      ev({ kind: "game_started", player_id: "ada" }),
      ev({ kind: "moved", player_id: "ada", node_id: "Mercury", path: ["Earth", "Mercury"] }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
      ev({ kind: "moved", player_id: "bea", node_id: "Venus", path: ["Earth", "Venus"] }),
    ];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toBeNull();
  });

  it("returns null once a human seat has ended a turn", () => {
    const events = [
      ev({ kind: "moved", player_id: "bea", node_id: "Venus", path: ["Earth", "Venus"] }),
      ev({ kind: "turn_ended", player_id: "bea", other_id: "ada" }),
      ev({ kind: "moved", player_id: "ada", node_id: "Mercury", path: ["Earth", "Mercury"] }),
    ];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toBeNull();
  });

  it("still replays when a human renamed mid-opening", () => {
    const events = [
      ev({ kind: "game_started", player_id: "ada" }),
      ev({ kind: "moved", player_id: "ada", node_id: "Mercury", path: ["Earth", "Mercury"] }),
      ev({ kind: "renamed", player_id: "bea" }),
    ];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toEqual({
      ada: "Earth",
    });
  });

  it("uses the first move's origin for seats that moved more than once", () => {
    const events = [
      ev({ kind: "moved", player_id: "ada", node_id: "Mercury", path: ["Earth", "Mercury"] }),
      ev({ kind: "flare_advance", player_id: "ada", node_id: "Mars", path: ["Mercury", "Mars"] }),
    ];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toEqual({
      ada: "Earth",
    });
  });

  it("falls back to the start node when a move has no recorded path", () => {
    const events = [ev({ kind: "moved", player_id: "ada", node_id: "Mercury" })];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toEqual({
      ada: "Earth",
    });
  });

  it("returns an empty map for a log with no moves", () => {
    const events = [ev({ kind: "game_started", player_id: "bea" })];
    expect(openingMoveOrigins(events, [ai("ada"), human("bea")], "Earth")).toEqual({});
    expect(openingMoveOrigins([], [ai("ada"), human("bea")], "Earth")).toEqual({});
  });
});
