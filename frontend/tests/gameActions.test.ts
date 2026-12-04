// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import ActionPanel from "../src/game/ActionPanel.svelte";
import type { PublicState } from "../src/game/api";
import {
  canBuyStationTokens,
  canEndTurn,
  canRefuel,
  canRoll,
  canSellDeed,
  canSellTokens,
  deedsGroupedByPlayer,
  fusionPelletPrice,
  ownedDeedIds,
  placeStationTargets,
  placedStationCount,
  stealTargets,
  unownedDeedIds,
} from "../src/game/actions";
import type { DeedRow, PlayerRow } from "../src/game/api";

function player(overrides: Partial<PlayerRow> = {}): PlayerRow {
  return {
    id: "ada",
    name: "Ada",
    credits: 10_000,
    fuel: 10,
    node_id: "Earth",
    unplaced_stations: 0,
    eliminated: false,
    ...overrides,
  };
}

const deeds: Record<string, DeedRow> = {
  Mars: { owner_id: "ada", has_station: false },
  Venus: { owner_id: "ada", has_station: true },
  Jupiter_Io: { owner_id: "bea", has_station: false },
};

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

function renderActionPanel(phase: string, pending?: PublicState["pending"]): void {
  const state: PublicState = {
    phase,
    currentPlayerId: "ada",
    players: [player({ fuel: 11, unplaced_stations: 1 })],
    deeds,
    pending,
    station_supply: 10,
  };
  rendered = mount(ActionPanel, {
    target: document.body,
    props: {
      gameState: state,
      playerId: "ada",
      myTurn: true,
      hasToken: true,
      showDiceInputs: false,
      dieA: 1,
      dieB: 1,
      pickDice: () => [1, 1] as [number, number],
      act: () => {},
    },
  });
  flushSync();
}

describe("game action affordances", () => {
  it("buy tokens only on Trader Station with supply and credits", () => {
    expect(canBuyStationTokens(player({ node_id: "Earth" }), 5).ok).toBe(false);
    expect(canBuyStationTokens(player({ node_id: "Station_1" }), 0).ok).toBe(false);
    expect(canBuyStationTokens(player({ node_id: "Station_1", credits: 100 }), 3).ok).toBe(
      false,
    );
    expect(canBuyStationTokens(player({ node_id: "Station_1" }), 3).ok).toBe(true);
  });

  it("refuels only with tank space, a fuel seller, and sufficient credits", () => {
    expect(canRefuel(player({ fuel: 25 }), {}).ok).toBe(false);
    expect(canRefuel(player({ node_id: "Space_Earth_Jupiter_1" }), {}).ok).toBe(false);
    expect(canRefuel(player({ node_id: "Venus" }), deeds).ok).toBe(true);
    expect(canRefuel(player({ credits: 0 }), {}).ok).toBe(false);
    expect(canRefuel(player({ node_id: "Venus" }), { Venus: { owner_id: null, has_station: true } }).ok).toBe(true);
    expect(canRefuel(player({ node_id: "Venus" }), { Venus: { owner_id: "bea", has_station: true } }).ok).toBe(true);
  });

  it("prices a Fusion pellet using the seller and ownership tier", () => {
    expect(fusionPelletPrice(player({ fuel: 11 }), deeds)).toBe(25);
    expect(fusionPelletPrice(player({ node_id: "Venus" }), deeds)).toBe(0);
    expect(fusionPelletPrice(player({ node_id: "Venus" }), {
      Venus: { owner_id: null, has_station: true },
    })).toBe(25);
    expect(fusionPelletPrice(player({ node_id: "Venus" }), {
      Venus: { owner_id: "bea", has_station: true },
    })).toBe(25);
    expect(fusionPelletPrice(player({ node_id: "Mars" }), deeds)).toBeNull();
    expect(fusionPelletPrice(player({ node_id: "missing" }), deeds)).toBeNull();
  });

  it("allows ending a turn only after rolling on your joined turn", () => {
    expect(canEndTurn("post_roll", true, true).ok).toBe(true);
    expect(canEndTurn("pre_roll", true, true).ok).toBe(false);
    expect(canEndTurn("choose_move", true, true).ok).toBe(false);
    expect(canEndTurn("post_roll", false, true).ok).toBe(false);
    expect(canEndTurn("post_roll", true, false).ok).toBe(false);
  });

  it("sell tokens on Trader Station in free-action phases, anywhere in debt", () => {
    expect(canSellTokens("pre_roll", player({ unplaced_stations: 1, node_id: "Earth" })).ok).toBe(
      false,
    );
    expect(
      canSellTokens("pre_roll", player({ unplaced_stations: 1, node_id: "Station_2" })).ok,
    ).toBe(true);
    expect(canSellTokens("debt", player({ unplaced_stations: 2, node_id: "Mars" })).ok).toBe(true);
    expect(canSellTokens("choose_move", player({ unplaced_stations: 1, node_id: "Station_1" })).ok)
      .toBe(false);
  });

  it("sell deed blocked in debt while unplaced tokens remain", () => {
    expect(canSellDeed("post_roll", player()).ok).toBe(true);
    expect(canSellDeed("debt", player({ unplaced_stations: 1 })).ok).toBe(false);
    expect(canSellDeed("debt", player({ unplaced_stations: 0 })).ok).toBe(true);
  });

  it("gates rolling to pre_roll on your turn with a token", () => {
    expect(
      canRoll("pre_roll", player(), deeds, { myTurn: true, hasToken: true }).ok,
    ).toBe(true);
    const postRoll = canRoll("post_roll", player(), deeds, { myTurn: true, hasToken: true });
    expect(postRoll.ok).toBe(false);
    expect(postRoll.ok === false && postRoll.reason).toMatch(/start of your turn/i);
    expect(
      canRoll("pre_roll", player(), deeds, { myTurn: false, hasToken: true }).ok,
    ).toBe(false);
    expect(
      canRoll("pre_roll", player(), deeds, { myTurn: true, hasToken: false }).ok,
    ).toBe(false);
  });

  it("shows the pellet price, removes remote wording, and gates end turn", () => {
    renderActionPanel("pre_roll");
    expect(document.body.textContent).toContain("Place a fuel station:");
    expect(document.body.textContent).not.toContain("Place a fuel station (remote):");

    const buttons = [...document.querySelectorAll("button")];
    const pelletButton = buttons.find((button) => button.textContent?.includes("Buy 1 pellet"));
    const endTurnButton = buttons.find((button) => button.textContent === "End turn");
    expect(pelletButton?.textContent).toBe("Buy 1 pellet (25 Credits)");
    expect(pelletButton?.disabled).toBe(false);
    expect(endTurnButton?.disabled).toBe(true);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel("post_roll");
    const enabledEndTurn = [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "End turn");
    expect(enabledEndTurn?.disabled).toBe(false);
  });

  it("shows the offered price on the buy deed button", () => {
    renderActionPanel("buy", { kind: "buy", node_id: "Mercury", price: 375 });
    const buyButton = [...document.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Buy deed"));
    expect(buyButton?.textContent).toBe("Buy deed (375 Credits)");
  });

  it("groups owned deeds by player", () => {
    const rows = deedsGroupedByPlayer(
      [
        player(),
        { ...player({ id: "bea", name: "Bea" }), node_id: "Earth" },
      ],
      deeds,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].nodeIds).toContain("Mars");
    expect(rows[1].nodeIds).toEqual(["Jupiter_Io"]);
    const withEmpty = deedsGroupedByPlayer(
      [player(), { ...player({ id: "cy", name: "Cy" }), node_id: "Earth" }],
      deeds,
    );
    expect(withEmpty).toHaveLength(2);
    expect(withEmpty[1].nodeIds).toEqual([]);
  });

  it("lists place targets and deed helpers", () => {
    expect(placeStationTargets("ada", deeds)).toEqual(["Mars"]);
    expect(ownedDeedIds("ada", deeds).sort()).toEqual(["Mars", "Venus"]);
    expect(unownedDeedIds({ Mars: deeds.Mars, Venus: deeds.Venus }).length).toBeGreaterThan(40);
    expect(stealTargets("ada", deeds)).toEqual([{ victimId: "bea", nodeId: "Jupiter_Io" }]);
    expect(placedStationCount("ada", deeds)).toBe(1);
  });
});