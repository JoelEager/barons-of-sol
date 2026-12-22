import { describe, expect, it } from "vitest";
import { FLARE_DECK_SIZE } from "../../src/config";
import {
  DEED_NODES,
  LANDABLE_NODES,
  createGameExtras,
  currentTurnPlayerHasShip,
  grantDeedArgs,
  parseSeedSource,
  placeShipArgs,
  tuneSeatArgs,
} from "../../src/dev/devTools";
import type { PublicState } from "../../src/api";

const baseState = (overrides: Partial<PublicState> = {}): PublicState =>
  ({
    phase: "pre_roll",
    currentPlayerId: "ada",
    players: [
      {
        id: "ada",
        name: "Ada",
        credits: 0,
        fuel: 10,
        node_id: "Earth",
        eliminated: false,
        is_ai: false,
      },
    ],
    deeds: {},
    log: [],
    pending: null,
    ...overrides,
  }) as PublicState;

describe("currentTurnPlayerHasShip", () => {
  it("is false when the current player has no node or is eliminated", () => {
    expect(currentTurnPlayerHasShip(baseState())).toBe(true);
    expect(
      currentTurnPlayerHasShip(
        baseState({
          players: [{ ...baseState().players[0], node_id: null }],
        }),
      ),
    ).toBe(false);
    expect(
      currentTurnPlayerHasShip(
        baseState({
          players: [{ ...baseState().players[0], eliminated: true }],
        }),
      ),
    ).toBe(false);
  });
});

describe("tuneSeatArgs", () => {
  it("omits fields the user left empty", () => {
    expect(
      tuneSeatArgs({ playerId: "", credits: "", fuel: "", unplacedStations: "", nodeId: "" }),
    ).toEqual({});
    expect(
      tuneSeatArgs({ playerId: "", credits: "500", fuel: "", unplacedStations: "", nodeId: "" }),
    ).toEqual({
      credits: 500,
    });
    expect(
      tuneSeatArgs({ playerId: "", credits: "", fuel: "12", unplacedStations: "", nodeId: "Mars" }),
    ).toEqual({
      fuel: 12,
      node_id: "Mars",
    });
    expect(
      tuneSeatArgs({ playerId: "", credits: "", fuel: "", unplacedStations: "0", nodeId: "" }),
    ).toEqual({ unplaced_stations: 0 });
    expect(
      tuneSeatArgs({ playerId: "bea", credits: "7", fuel: "", unplacedStations: "", nodeId: "" }),
    ).toEqual({ player_id: "bea", credits: 7 });
  });

  it("rejects non-integer and negative numbers", () => {
    expect(
      tuneSeatArgs({ playerId: "", credits: "-5", fuel: "1.5", unplacedStations: "", nodeId: "" }),
    ).toEqual({});
  });
});

describe("placeShipArgs", () => {
  it("requires both a node and fuel", () => {
    expect(placeShipArgs("", "10")).toBeNull();
    expect(placeShipArgs("Earth", "")).toBeNull();
    expect(placeShipArgs("Earth", "10")).toEqual({ node_id: "Earth", fuel: 10 });
  });
});

describe("grantDeedArgs", () => {
  it("omits owner_id when unset so the server defaults to the current player", () => {
    expect(grantDeedArgs("Mercury", "", false)).toEqual({
      node_id: "Mercury",
      has_station: false,
    });
  });

  it("sends owner and station when set", () => {
    expect(grantDeedArgs("Mercury", "bea", true)).toEqual({
      node_id: "Mercury",
      owner_id: "bea",
      has_station: true,
    });
  });

  it("requires a deed node", () => {
    expect(grantDeedArgs("", "bea", false)).toBeNull();
  });
});

describe("createGameExtras", () => {
  it("returns an empty object when nothing is set", () => {
    expect(createGameExtras({ firstPlayer: "", flareCard: "", stateJson: "" })).toEqual({});
  });

  it("repeats the fixed flare card to fill the deck", () => {
    const extras = createGameExtras({ firstPlayer: "", flareCard: "SF_DISC_400", stateJson: "" });
    expect(extras.flareDeck).toHaveLength(FLARE_DECK_SIZE);
    expect(extras.flareDeck?.every((id) => id === "SF_DISC_400")).toBe(true);
  });

  it("passes firstPlayer and parses the seed state document", () => {
    const extras = createGameExtras({
      firstPlayer: "bea",
      flareCard: "",
      stateJson: ' {"phase": "pre_roll"} ',
    });
    expect(extras.firstPlayer).toBe("bea");
    expect(extras.devState).toEqual({ phase: "pre_roll" });
  });
});

describe("parseSeedSource", () => {
  it("extracts the code and origin from a prod join link", () => {
    expect(parseSeedSource("https://d1234.cloudfront.net/?game=abc123")).toEqual({
      gameId: "abc123",
      baseUrl: "https://d1234.cloudfront.net",
    });
    expect(
      parseSeedSource("  http://localhost:4173/play?game=prod42&seat=bea  "),
    ).toEqual({ gameId: "prod42", baseUrl: "http://localhost:4173" });
  });

  it("rejects bare codes, empty input, and URLs without a game param", () => {
    expect(parseSeedSource("")).toBeNull();
    expect(parseSeedSource("   ")).toBeNull();
    expect(parseSeedSource("abc123")).toBeNull();
    expect(parseSeedSource("https://d1234.cloudfront.net/")).toBeNull();
    expect(parseSeedSource("ftp://x/?game=abc123")).toBeNull();
    expect(parseSeedSource("not a code!")).toBeNull();
    expect(parseSeedSource("example.com/?game=abc123")).toBeNull();
  });
});

describe("node lists", () => {
  it("offers only deed-bearing nodes for grants", () => {
    expect(DEED_NODES.length).toBeGreaterThan(0);
    expect(DEED_NODES.every((node) => node.deed)).toBe(true);
  });

  it("excludes transit-only wells from ship placement", () => {
    expect(LANDABLE_NODES.length).toBeGreaterThan(0);
    expect(
      LANDABLE_NODES.every(
        (node) => node.kind !== "well_orbit" && node.kind !== "well_pull",
      ),
    ).toBe(true);
  });
});
