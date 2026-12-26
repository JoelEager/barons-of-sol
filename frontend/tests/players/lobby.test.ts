// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import LobbyScreen from "../../src/layout/LobbyScreen.svelte";
import {
  aiSeatIds,
  hotseatSeatIds,
  lobbySeats,
  setSeatKind,
} from "../../src/players/lobby";
import { SEAT_IDS } from "../../src/players/seats";
import { SPECTATOR_ID } from "../../src/players/spectator";

const seats = ["ada", "bea", "cy", "dee"] as const;

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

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

  it("offers player counts from two up to the full seat roster", () => {
    rendered = mount(LobbyScreen, {
      target: document.body,
      props: {
        gameId: "",
        playerId: SPECTATOR_ID,
        hostCount: 2,
        aiSeats: [],
        hotseatSeats: [],
        devFirstPlayer: "",
        devFlareCard: "",
        devStateText: "",
        allSeats: SEAT_IDS,
        configuredSeats: lobbySeats(SEAT_IDS, []),
        busy: false,
        error: "",
        devToolsAvailable: false,
        recentGames: [],
        onChangeSeat: () => {},
        onResumeGame: () => {},
        onResumeRecent: () => {},
        onHostGame: () => {},
        onSeedGame: () => {},
      },
    });
    flushSync();

    const startSection = [...document.querySelectorAll("section")].find(
      (section) => section.querySelector("h2")?.textContent === "Start a game",
    )!;
    const options = [
      ...startSection.querySelectorAll<HTMLOptionElement>(".row select option"),
    ];
    expect(options.map((option) => option.value)).toEqual(
      SEAT_IDS.slice(1).map((_, i) => String(i + 2)),
    );
    expect(options.map((option) => option.textContent)).toEqual(
      SEAT_IDS.slice(1).map((_, i) => String(i + 2)),
    );
  });

  it("labels configured seats", () => {
    expect(lobbySeats(seats.slice(0, 3), ["bea"], ["cy"])).toEqual([
      { id: "ada", name: "Ada", kind: "human" },
      { id: "bea", name: "Bea", kind: "ai" },
      { id: "cy", name: "Cy", kind: "hotseat" },
    ]);
  });
});
