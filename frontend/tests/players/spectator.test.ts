import { describe, expect, it } from "vitest";
import { isSpectator, SPECTATOR_ID } from "../../src/players/spectator";
import { shouldPollGame } from "../../src/polling";
import type { GameSnapshot } from "../../src/api";

describe("spectator mode", () => {
  it("identifies the spectator seat id", () => {
    expect(isSpectator(SPECTATOR_ID)).toBe(true);
    expect(isSpectator("ada")).toBe(false);
  });

  it("polls while spectating without a token", () => {
    const snapshot: GameSnapshot = {
      gameId: "g1",
      version: 1,
      state: {
        phase: "pre_roll",
        currentPlayerId: "ada",
        players: [{ id: "ada", name: "Ada", node_id: "Earth", credits: 0, fuel: 0, unplaced_stations: 0, eliminated: false }],
        deeds: {},
      },
    };
    expect(shouldPollGame(snapshot, SPECTATOR_ID, false)).toBe(true);
  });
});