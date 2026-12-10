// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import ActionPanel from "../../src/actions/ActionPanel.svelte";
import PlayerCards from "../../src/players/PlayerCards.svelte";
import type { PublicState } from "../../src/api";
import {
  canBuyDeed,
  canBuyStationTokens,
  canEndTurn,
  canRefuel,
  canRoll,
  canSellDeed,
  canSellTokens,
  deedSaleValue,
  deedsGroupedByPlayer,
  flareEffectText,
  fusionPelletPrice,
  ownedDeedIds,
  pelletsToFillTank,
  placeStationTargets,
  placedStationCount,
  stealTargets,
  unownedDeedIds,
} from "../../src/actions/actions";
import type { DeedRow, PlayerRow } from "../../src/api";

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

interface ActionPanelFixture {
  phase?: string;
  pending?: PublicState["pending"];
  player?: PlayerRow;
  deeds?: Record<string, DeedRow>;
  act?: (action: string, args?: Record<string, unknown>) => void;
  pickDice?: () => [number, number] | null;
}

function renderActionPanel({
  phase = "pre_roll",
  pending,
  player: currentPlayer = player({ fuel: 11, unplaced_stations: 1 }),
  deeds: currentDeeds = deeds,
  act = () => {},
  pickDice = () => null,
}: ActionPanelFixture = {}): void {
  const state: PublicState = {
    phase,
    currentPlayerId: "ada",
    players: [currentPlayer],
    deeds: currentDeeds,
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
      pickDice,
      act,
    },
  });
  flushSync();
}

function actionButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll("button")]
    .find((button) => button.textContent?.startsWith(label));
}

describe("player cards", () => {
  it("shows stats, fuel gauge, and readable card text", () => {
    rendered = mount(PlayerCards, {
      target: document.body,
      props: {
        gameState: {
          phase: "pre_roll",
          currentPlayerId: "ada",
          players: [player({ credits: 1825, fuel: 14, node_id: "Mars", unplaced_stations: 2 })],
          deeds,
        },
        viewerId: "ada",
        deeds,
      },
    });
    flushSync();
    const meta = document.querySelector(".meta")!;
    expect(meta.textContent).toContain("2 Depots");
    expect(meta.textContent).not.toContain("Pellets");
    const meter = document.querySelector('[role="meter"]')!;
    expect(meter.getAttribute("aria-valuenow")).toBe("14");
    expect(meter.querySelectorAll(".fuel-segment.filled")).toHaveLength(14);
    expect(document.querySelector(".fuel-value")!.textContent).toBe("14");
    expect(Number.parseFloat(getComputedStyle(meta).fontSize)).toBeGreaterThan(12);
    expect(Number.parseFloat(getComputedStyle(document.querySelector(".name")!).fontSize))
      .toBeGreaterThan(14);
  });

  it("focuses the map on a player's rocket from the location row", () => {
    const focused: string[] = [];
    rendered = mount(PlayerCards, {
      target: document.body,
      props: {
        gameState: {
          phase: "pre_roll",
          currentPlayerId: "ada",
          players: [player()],
          deeds,
        },
        viewerId: "ada",
        deeds,
        onFocusShip: (id: string) => focused.push(id),
      },
    });
    flushSync();
    const locate = document.querySelector<HTMLButtonElement>(".locate-btn")!;
    expect(locate.getAttribute("aria-label")).toContain("Ada");
    locate.click();
    expect(focused).toEqual(["ada"]);
    expect(document.querySelector(".card")!.classList.contains("expanded")).toBe(false);
  });

  it("allows multiple player cards to be expanded at once", () => {
    rendered = mount(PlayerCards, {
      target: document.body,
      props: {
        gameState: {
          phase: "pre_roll",
          currentPlayerId: "ada",
          players: [
            player(),
            { ...player({ id: "cy", name: "Cy" }), node_id: "Earth" },
          ],
          deeds: {},
        },
        viewerId: "ada",
        deeds: {},
      },
    });
    flushSync();

    const heads = [...document.querySelectorAll<HTMLButtonElement>(".card-head")];
    heads[0].click();
    heads[1].click();
    flushSync();
    expect(document.querySelectorAll(".empty-deeds")).toHaveLength(2);

    heads[0].click();
    flushSync();
    expect(document.querySelectorAll(".empty-deeds")).toHaveLength(1);
  });

  it("uses the presented player override for the current-turn indicator", () => {
    rendered = mount(PlayerCards, {
      target: document.body,
      props: {
        gameState: {
          phase: "pre_roll",
          currentPlayerId: "ada",
          players: [
            player(),
            { ...player({ id: "cy", name: "Cy" }), node_id: "Earth" },
          ],
          deeds: {},
        },
        viewerId: "ada",
        deeds: {},
        currentPlayerId: "cy",
      },
    });
    flushSync();

    const cards = [...document.querySelectorAll(".card")];
    expect(cards[0].classList.contains("turn")).toBe(false);
    expect(cards[1].classList.contains("turn")).toBe(true);
  });
});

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

  it("enables filling the tank only when its total cost is affordable", () => {
    const needsFuel = player({ fuel: 11, credits: 350 });
    expect(pelletsToFillTank(needsFuel)).toBe(14);
    expect(canRefuel(needsFuel, deeds, 14).ok).toBe(true);
    expect(canRefuel(player({ fuel: 11, credits: 349 }), deeds, 14).ok).toBe(false);
    expect(canRefuel(player({ fuel: 25 }), deeds, 0).ok).toBe(false);
    expect(canRefuel(player({ fuel: 11, node_id: "Space_Earth_Jupiter_1" }), deeds, 14).ok)
      .toBe(false);
  });

  it("allows buying a deed only with a valid affordable offer", () => {
    expect(canBuyDeed(375, 375).ok).toBe(true);
    expect(canBuyDeed(374, 375).ok).toBe(false);
    expect(canBuyDeed(10_000, undefined).ok).toBe(false);
  });

  it("allows ending a turn only after rolling on your joined turn", () => {
    expect(canEndTurn("post_roll", true).ok).toBe(true);
    expect(canEndTurn("pre_roll", true).ok).toBe(false);
    expect(canEndTurn("choose_move", true).ok).toBe(false);
    expect(canEndTurn("post_roll", false).ok).toBe(false);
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

  it("sell deed allowed in free-action phases and in debt", () => {
    expect(canSellDeed("post_roll").ok).toBe(true);
    expect(canSellDeed("debt").ok).toBe(true);
    expect(canSellDeed("choose_move").ok).toBe(false);
  });

  it("prices deed buyback with the placed Fuel Depot premium", () => {
    expect(deedSaleValue("Mars", deeds)).toBe(295);
    expect(deedSaleValue("Venus", deeds)).toBe(975);
    expect(deedSaleValue("Space_Neptune_5", deeds)).toBeNull();
  });

  it("shows each deed's sale value in the sell dropdown, during debt too", () => {
    renderActionPanel({
      phase: "debt",
      pending: { kind: "debt", amount: 900, creditor_id: "bea", node_id: "Jupiter_Io" },
      player: player({ unplaced_stations: 0 }),
    });
    const debtLabels = [...document.querySelectorAll("option")].map(
      (option) => option.textContent,
    );
    expect(debtLabels).toEqual(["Pick deed to sell", "Mars (+295 Cr)", "Venus (+975 Cr)"]);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({});
    const labels = [...document.querySelectorAll("option")].map(
      (option) => option.textContent,
    );
    expect(labels).toContain("Mars (+295 Cr)");
    expect(labels).toContain("Venus (+975 Cr)");
  });

  it("omits dice from roll actions unless the dev override picks dice", () => {
    const actions: { action: string; args?: Record<string, unknown> }[] = [];
    renderActionPanel({
      act: (action, args) => actions.push({ action, args }),
      pickDice: () => null,
    });
    actionButton("Roll")?.click();
    expect(actions).toEqual([{ action: "roll", args: {} }]);

    if (rendered) unmount(rendered);
    rendered = undefined;
    actions.length = 0;
    renderActionPanel({
      pickDice: () => [3, 4],
      act: (action, args) => actions.push({ action, args }),
    });
    actionButton("Roll")?.click();
    expect(actions).toEqual([{ action: "roll", args: { dice: [3, 4] } }]);
  });

  it("gates rolling to pre_roll on your turn with a token", () => {
    expect(canRoll("pre_roll", player(), deeds, true).ok).toBe(true);
    const postRoll = canRoll("post_roll", player(), deeds, true);
    expect(postRoll.ok).toBe(false);
    expect(postRoll.ok === false && postRoll.reason).toMatch(/start of your turn/i);
    expect(canRoll("pre_roll", player(), deeds, false).ok).toBe(false);
  });

  it("shows the pellet price, removes remote wording, and gates end turn", () => {
    renderActionPanel({ phase: "pre_roll" });
    expect(document.body.textContent).toContain("Place a Fuel Depot:");
    expect(document.body.textContent).not.toContain("Place a Fuel Depot (remote):");

    const buttons = [...document.querySelectorAll("button")];
    const pelletButton = buttons.find((button) => button.textContent?.includes("Buy 1 Fusion Pellet"));
    const endTurnButton = buttons.find((button) => button.textContent === "End turn");
    expect(pelletButton?.textContent).toBe("Buy 1 Fusion Pellet (25 Cr)");
    expect(pelletButton?.disabled).toBe(false);
    expect(endTurnButton?.disabled).toBe(true);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({ phase: "post_roll" });
    const enabledEndTurn = [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "End turn");
    expect(enabledEndTurn?.disabled).toBe(false);
  });

  it("fills the tank with the exact pellet count and displays its total cost", () => {
    const actions: { action: string; args?: Record<string, unknown> }[] = [];
    renderActionPanel({
      player: player({ fuel: 11, credits: 350 }),
      act: (action, args) => actions.push({ action, args }),
    });
    expect(actionButton("Buy 1 Fusion Pellet")?.textContent).toBe("Buy 1 Fusion Pellet (25 Cr)");
    expect(actionButton("Buy 1 Fusion Pellet")?.disabled).toBe(false);
    expect(actionButton("Fill Tank")?.textContent).toBe("Fill Tank (350 Cr)");
    expect(actionButton("Fill Tank")?.disabled).toBe(false);

    actionButton("Fill Tank")?.click();
    expect(actions).toEqual([{ action: "refuel", args: { pellets: 14 } }]);
  });

  it("keeps both fuel prices visible when the player cannot afford them", () => {
    renderActionPanel({ player: player({ fuel: 11, credits: 100 }) });
    expect(actionButton("Buy 1 Fusion Pellet")?.textContent).toBe("Buy 1 Fusion Pellet (25 Cr)");
    expect(actionButton("Buy 1 Fusion Pellet")?.disabled).toBe(false);
    expect(actionButton("Fill Tank")?.textContent).toBe("Fill Tank (350 Cr)");
    expect(actionButton("Fill Tank")?.disabled).toBe(true);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({ player: player({ fuel: 11, credits: 0 }) });
    expect(actionButton("Buy 1 Fusion Pellet")?.textContent).toBe("Buy 1 Fusion Pellet (25 Cr)");
    expect(actionButton("Buy 1 Fusion Pellet")?.disabled).toBe(true);
    expect(actionButton("Fill Tank")?.textContent).toBe("Fill Tank (350 Cr)");
    expect(actionButton("Fill Tank")?.disabled).toBe(true);
  });

  it("hides fuel costs only for a full tank or unavailable fuel and supports free fills", () => {
    renderActionPanel({ player: player({ fuel: 25, credits: 0 }) });
    expect(actionButton("Buy 1 Fusion Pellet")?.textContent).toBe("Buy 1 Fusion Pellet");
    expect(actionButton("Fill Tank")?.textContent).toBe("Fill Tank");
    expect(actionButton("Fill Tank")?.disabled).toBe(true);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({ player: player({ fuel: 11, node_id: "Space_Earth_Jupiter_1" }) });
    expect(actionButton("Buy 1 Fusion Pellet")?.textContent).toBe("Buy 1 Fusion Pellet");
    expect(actionButton("Fill Tank")?.textContent).toBe("Fill Tank");

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({ player: player({ fuel: 11, node_id: "Venus", credits: 0 }) });
    expect(actionButton("Fill Tank")?.textContent).toBe("Fill Tank (0 Cr)");
    expect(actionButton("Fill Tank")?.disabled).toBe(false);
  });

  it("shows the offered deed price only in the compact deed preview", () => {
    renderActionPanel({
      phase: "buy",
      pending: { kind: "buy", node_id: "Mercury", price: 375 },
    });
    const buyButton = actionButton("Buy deed");
    expect(buyButton?.textContent).toBe("Buy deed");
    expect(document.querySelector(".deed-compact")?.textContent).toContain("375");
    expect(buyButton?.disabled).toBe(false);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({
      phase: "buy",
      player: player({ credits: 374 }),
      pending: { kind: "buy", node_id: "Mercury", price: 375 },
    });
    const unaffordableButton = actionButton("Buy deed");
    expect(unaffordableButton?.textContent).toBe("Buy deed");
    expect(unaffordableButton?.disabled).toBe(true);
    expect(document.querySelector(".action-help")?.textContent).toContain("Not enough Credits");
    expect(actionButton("Decline")?.disabled).toBe(false);
  });

  it("adds the Fuel Depot price to the compact deed price when one is installed", () => {
    renderActionPanel({
      phase: "buy",
      deeds: { Mars: { owner_id: null, has_station: true } },
      pending: { kind: "buy", node_id: "Mars", price: 795 },
    });
    expect(document.querySelector(".deed-compact")?.textContent).toContain("795");
  });

  it("gates declaring bankruptcy on whether assets can cover the debt", () => {
    const pending = { kind: "debt", amount: 1035, creditor_id: "bea", node_id: "Mercury" };
    // 30 + 975 for Venus with its depot falls short of the 1035 rent.
    renderActionPanel({
      phase: "debt",
      pending,
      player: player({ credits: 30, unplaced_stations: 0 }),
      deeds: { Venus: { owner_id: "ada", has_station: true } },
    });
    expect(actionButton("Declare bankruptcy")?.disabled).toBe(false);
    expect(document.body.textContent).toContain("get a better price");

    if (rendered) unmount(rendered);
    rendered = undefined;
    // 100 + 975 covers the debt — sell or trade instead.
    renderActionPanel({
      phase: "debt",
      pending,
      player: player({ credits: 100, unplaced_stations: 0 }),
      deeds: { Venus: { owner_id: "ada", has_station: true } },
    });
    expect(actionButton("Declare bankruptcy")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("cover the deficit");
  });

  it("disables accepting a takeover when its price is unaffordable", () => {
    const pending = { kind: "takeover", node_id: "Mars", price: 180, owner_id: "bea" };
    renderActionPanel({ phase: "takeover", pending, player: player({ credits: 180 }) });
    expect(actionButton("Accept takeover")?.textContent).toBe("Accept takeover");
    expect(document.body.textContent).toContain("Takeover offer: Mars for 180 Credits");
    expect(document.querySelector(".deed-compact")).toBeNull();
    expect(actionButton("Accept takeover")?.disabled).toBe(false);

    if (rendered) unmount(rendered);
    rendered = undefined;
    renderActionPanel({ phase: "takeover", pending, player: player({ credits: 179 }) });
    const acceptButton = actionButton("Accept takeover");
    expect(acceptButton?.textContent).toBe("Accept takeover");
    expect(acceptButton?.disabled).toBe(true);
    expect(document.querySelector(".action-help")?.textContent).toContain("Not enough Credits");
    expect(actionButton("Decline (pay rent)")?.disabled).toBe(false);
  });

  it("offers landing choices with a hint per destination", () => {
    const actions: { action: string; args?: Record<string, unknown> }[] = [];
    renderActionPanel({
      phase: "choose_move",
      pending: {
        kind: "choose_move",
        destinations: ["SpaceBar_Uranus", "Station_4"],
      },
      act: (action, args) => actions.push({ action, args }),
    });
    expect(document.body.textContent).toContain("Choose where to land");
    expect(document.body.textContent).toContain("Land at Uranus Space Bar");
    expect(document.body.textContent).toContain(
      "Draws Solar Flare cards until a card moves you",
    );
    expect(document.body.textContent).toContain("+1 Fuel Depot");
    actionButton("Land at Uranus Space Bar")?.click();
    expect(actions).toEqual([
      { action: "choose_destination", args: { destination_id: "SpaceBar_Uranus" } },
    ]);
  });

  it("hints deed state and plain space on landing choices", () => {
    renderActionPanel({
      phase: "choose_move",
      pending: {
        kind: "choose_move",
        destinations: ["Jupiter_Sinope", "Jupiter_Io", "Mars", "Space_Neptune_5"],
      },
    });
    expect(document.body.textContent).toContain("Deed for sale · 45 Credits");
    expect(document.body.textContent).toContain("Rent due");
    expect(document.body.textContent).toContain("Your deed");
    expect(document.body.textContent).toContain("Open space");
  });

  it("shows the drawn Solar Flare card and confirms with Continue", () => {
    const actions: { action: string; args?: Record<string, unknown> }[] = [];
    renderActionPanel({
      phase: "solar_flare",
      pending: { kind: "solar_flare", card_id: "SF_DISC_400" },
      act: (action, args) => actions.push({ action, args }),
    });
    expect(document.body.textContent).toContain("Strike claim");
    expect(document.body.textContent).toContain("Collect 400 Credits");
    expect(document.body.textContent).toContain("A minor ore vein pays off.");
    actionButton("Continue")?.click();
    expect(actions).toEqual([{ action: "play_solar_flare" }]);
  });

  it("shows the drawn card above the deed pick with kind-driven options", () => {
    const actions: { action: string; args?: Record<string, unknown> }[] = [];
    renderActionPanel({
      phase: "choose_flare_deed",
      pending: { kind: "choose_flare_deed", card_id: "SF_WIN_1" },
      act: (action, args) => actions.push({ action, args }),
    });
    expect(document.body.textContent).toContain("Hostile filing");
    expect(document.body.textContent).toContain("Take a deed from another player");
    expect(document.body.textContent).toContain("Steal a deed from another player.");
    const select = document.querySelector("select")!;
    const values = [...select.options].map((option) => option.value);
    expect(values).toEqual(["", "Jupiter_Io"]);
    select.value = "Jupiter_Io";
    select.dispatchEvent(new Event("change"));
    flushSync();
    actionButton("Steal deed")?.click();
    expect(actions).toEqual([
      { action: "choose_flare_deed", args: { node_id: "Jupiter_Io" } },
    ]);
  });

  it("lists only the player's deeds for a surrender card", () => {
    renderActionPanel({
      phase: "choose_flare_deed",
      pending: { kind: "choose_flare_deed", card_id: "SF_LOSE_1" },
    });
    expect(document.body.textContent).toContain("Title audit");
    expect(document.body.textContent).toContain("Return one of your deeds to The Syndicate");
    const values = [...document.querySelector("select")!.options].map(
      (option) => option.value,
    );
    expect(values).toEqual(["", "Mars", "Venus"]);
  });

  it("describes each Solar Flare card kind", () => {
    expect(
      flareEffectText({ kind: "advance", title: "", flavor: "", target: "Mercury", fuelCost: 2 }),
    ).toBe("Advance to Mercury · costs 2 Fusion Pellets");
    expect(
      flareEffectText({ kind: "advance", title: "", flavor: "", choiceOf: "dock", fuelCost: 4 }),
    ).toBe("Advance to a space dock of your choice · costs 4 Fusion Pellets");
    expect(
      flareEffectText({ kind: "advance", title: "", flavor: "", choiceOf: "lab", fuelCost: 4 }),
    ).toBe("Advance to a research lab of your choice · costs 4 Fusion Pellets");
    expect(
      flareEffectText({ kind: "multiplier", title: "", flavor: "", multiplier: 3, fuelCost: 3 }),
    ).toBe("Roll again and move ×3 · costs 3 Fusion Pellets");
    expect(
      flareEffectText({ kind: "discover", title: "", flavor: "", credits: 900 }),
    ).toBe("Collect 900 Credits");
    expect(
      flareEffectText({ kind: "discover", title: "", flavor: "", stations: 1 }),
    ).toBe("Collect 1 free Fuel Depot");
    expect(flareEffectText({ kind: "meteor", title: "", flavor: "", fuelCost: 1 })).toBe(
      "Emergency burn costs 1 Fusion Pellet",
    );
    expect(flareEffectText({ kind: "lose_syndicate", title: "", flavor: "" })).toBe(
      "Return one of your deeds to The Syndicate",
    );
    expect(flareEffectText({ kind: "unknown", title: "", flavor: "" })).toBe("");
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