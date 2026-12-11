import { describe, expect, it } from "vitest";
import { hotseatFollowSeat } from "../../src/players/hotseat";
import type { PlayerRow } from "../../src/api";

function seat(id: string, is_hotseat = false): PlayerRow {
  return {
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    node_id: "Earth",
    credits: 1995,
    fuel: 25,
    unplaced_stations: 3,
    eliminated: false,
    is_hotseat,
  };
}

const players = [seat("ada"), seat("bea", true), seat("cy")];

describe("hot seat following", () => {
  it("hands the view to a hot seat player on their turn", () => {
    expect(hotseatFollowSeat(players, "ada", "bea", true)).toBe("bea");
  });

  it("hands the view back to the host when the hot seat turn ends", () => {
    expect(hotseatFollowSeat(players, "bea", "ada", true)).toBe("ada");
  });

  it("does not follow turns between controlled seats for remote players", () => {
    expect(hotseatFollowSeat(players, "cy", "bea", true)).toBeNull();
    expect(hotseatFollowSeat(players, "cy", "ada", true)).toBeNull();
  });

  it("does not follow remote players' turns", () => {
    expect(hotseatFollowSeat(players, "ada", "cy", true)).toBeNull();
    expect(hotseatFollowSeat(players, "bea", "cy", true)).toBeNull();
  });

  it("needs a token and an actual seat change", () => {
    expect(hotseatFollowSeat(players, "ada", "bea", false)).toBeNull();
    expect(hotseatFollowSeat(players, "bea", "bea", true)).toBeNull();
    expect(hotseatFollowSeat(players, "ada", "", true)).toBeNull();
  });
});
