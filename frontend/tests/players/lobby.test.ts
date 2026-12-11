import { describe, expect, it } from "vitest";
import {
  aiSeatIds,
  hotseatSeatIds,
  lobbySeats,
  setSeatKind,
} from "../../src/players/lobby";

const seats = ["ada", "bea", "cy", "dee"] as const;

describe("lobby seat configuration", () => {
  it("supports every non-host seat as AI", () => {
    expect(aiSeatIds(seats, ["bea", "cy", "dee"], 4)).toEqual(["bea", "cy", "dee"]);
  });

  it("never lets the host seat leave the human kind", () => {
    const empty = { aiSeats: [], hotseatSeats: [] };
    expect(setSeatKind(seats, [], [], "ada", "ai")).toEqual(empty);
    expect(setSeatKind(seats, [], [], "ada", "hotseat")).toEqual(empty);
    expect(setSeatKind(seats, [], [], "bea", "ai")).toEqual({
      aiSeats: ["bea"],
      hotseatSeats: [],
    });
  });

  it("marks seats as hot seat", () => {
    expect(setSeatKind(seats, [], [], "bea", "hotseat")).toEqual({
      aiSeats: [],
      hotseatSeats: ["bea"],
    });
    expect(hotseatSeatIds(seats, ["bea", "cy"], 4)).toEqual(["bea", "cy"]);
  });

  it("moves a seat between AI and hot seat without duplicating it", () => {
    const asAi = setSeatKind(seats, [], [], "bea", "ai");
    const asHotseat = setSeatKind(seats, asAi.aiSeats, asAi.hotseatSeats, "bea", "hotseat");
    expect(asHotseat).toEqual({ aiSeats: [], hotseatSeats: ["bea"] });
    expect(setSeatKind(seats, asHotseat.aiSeats, asHotseat.hotseatSeats, "bea", "ai")).toEqual({
      aiSeats: ["bea"],
      hotseatSeats: [],
    });
  });

  it("returns a seat to human", () => {
    expect(setSeatKind(seats, ["bea"], ["cy"], "bea", "human")).toEqual({
      aiSeats: [],
      hotseatSeats: ["cy"],
    });
  });

  it("omits AI and hot seat seats removed when reducing the player count", () => {
    expect(aiSeatIds(seats, ["bea", "cy", "dee"], 2)).toEqual(["bea"]);
    expect(hotseatSeatIds(seats, ["bea", "cy", "dee"], 2)).toEqual(["bea"]);
  });

  it("labels configured seats", () => {
    expect(lobbySeats(seats.slice(0, 3), ["bea"], ["cy"])).toEqual([
      { id: "ada", name: "Ada", kind: "human" },
      { id: "bea", name: "Bea", kind: "ai" },
      { id: "cy", name: "Cy", kind: "hotseat" },
    ]);
  });
});
