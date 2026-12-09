import { describe, expect, it } from "vitest";
import type { GameSnapshot } from "../src/api";
import { shouldPollGame, shouldReplaceSnapshot } from "../src/polling";

function game(currentPlayerId: string, phase = "pre_roll", isAi = false): GameSnapshot {
  return {
    gameId: "game-1",
    version: 1,
    state: {
      phase,
      currentPlayerId,
      players: [
        {
          id: "ada",
          name: "Ada",
          node_id: "Earth",
          credits: 1995,
          fuel: 25,
          unplaced_stations: 3,
          eliminated: false,
          is_ai: isAi,
        },
      ],
      deeds: {},
    },
  };
}

describe("game polling", () => {
  it("does not poll without a game, on the selected player's turn, or after game over", () => {
    expect(shouldPollGame(null, "ada")).toBe(false);
    expect(shouldPollGame(game("ada"), "ada")).toBe(false);
    expect(shouldPollGame(game("ada", "game_over"), "bea")).toBe(false);
  });

  it("polls while another player or an AI can advance the game", () => {
    expect(shouldPollGame(game("bea"), "ada")).toBe(true);
    expect(shouldPollGame(game("ada", "pre_roll", true), "ada")).toBe(true);
  });

  it("follows the acting seat when a trade is open", () => {
    const snapshot = game("ada");
    snapshot.state.actingPlayerId = "bea";
    expect(shouldPollGame(snapshot, "ada")).toBe(true);
    snapshot.state.actingPlayerId = "ada";
    expect(shouldPollGame(snapshot, "ada")).toBe(false);
    snapshot.state.players[0].is_ai = true;
    expect(shouldPollGame(snapshot, "ada")).toBe(true);
  });

  it("keeps retrying for unjoined spectators and failed refreshes", () => {
    expect(shouldPollGame(game("ada"), "ada", false)).toBe(true);
    expect(shouldPollGame(game("ada"), "ada", true, true)).toBe(true);
    expect(shouldPollGame(game("ada", "game_over"), "ada", false)).toBe(false);
  });

  it("only replaces the snapshot when the game version changes", () => {
    const current = { gameId: "game-1", version: 2 };
    expect(shouldReplaceSnapshot(null, current)).toBe(true);
    expect(shouldReplaceSnapshot(current, { gameId: "game-1", version: 2 })).toBe(false);
    expect(shouldReplaceSnapshot(current, { gameId: "game-1", version: 3 })).toBe(true);
    expect(shouldReplaceSnapshot(current, { gameId: "game-2", version: 2 })).toBe(true);
  });
});
