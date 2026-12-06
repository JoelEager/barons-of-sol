import { describe, expect, it } from "vitest";
import { aiSeatIds, lobbySeats, setSeatAi } from "../../src/players/lobby";

const seats = ["ada", "bea", "cy", "dee"] as const;

describe("AI lobby configuration", () => {
  it("supports every non-host seat as AI", () => {
    expect(aiSeatIds(seats, ["bea", "cy", "dee"], 4)).toEqual(["bea", "cy", "dee"]);
  });

  it("never allows the host seat to become AI", () => {
    expect(setSeatAi(seats, [], "ada", true)).toEqual([]);
    expect(setSeatAi(seats, [], "bea", true)).toEqual(["bea"]);
  });

  it("omits AI seats removed when reducing the player count", () => {
    expect(aiSeatIds(seats, ["bea", "cy", "dee"], 2)).toEqual(["bea"]);
  });

  it("labels configured seats", () => {
    expect(lobbySeats(seats.slice(0, 2), ["bea"])).toEqual([
      { id: "ada", name: "Ada", isAi: false },
      { id: "bea", name: "Bea", isAi: true },
    ]);
  });
});
