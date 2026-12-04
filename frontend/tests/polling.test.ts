import { describe, expect, it } from "vitest";
import type { GameSnapshot } from "../src/game/api";
import { shouldPollGame } from "../src/game/polling";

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

  it("keeps retrying for unjoined spectators and failed refreshes", () => {
    expect(shouldPollGame(game("ada"), "ada", false)).toBe(true);
    expect(shouldPollGame(game("ada"), "ada", true, true)).toBe(true);
    expect(shouldPollGame(game("ada", "game_over"), "ada", false)).toBe(false);
  });
});
