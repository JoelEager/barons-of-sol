import { describe, expect, it } from "vitest";
import type { GameEvent } from "../../src/eventLog/eventLogModel";
import { toastEntries } from "../../src/eventLog/toastModel";

const labels = {
  playerName: (id: string) => ({ ada: "Ada", bea: "Bea", cy: "Cy" })[id] ?? id,
};

function ev(partial: Partial<GameEvent> & { kind: string }): GameEvent {
  return { player_id: "ada", ...partial };
}

const texts = (events: GameEvent[], playerId = "ada") =>
  toastEntries(events, playerId, labels).map((entry) => entry.text);

describe("toastEntries window", () => {
  it("keeps receipts visible until the viewer rolls", () => {
    const beforeRoll: GameEvent[] = [
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
      ev({ kind: "rent_paid", player_id: "bea", other_id: "ada", node_id: "Mars", amount: 150 }),
      ev({ kind: "turn_ended", player_id: "bea", other_id: "ada" }),
    ];
    expect(texts(beforeRoll)).toEqual([
      "Bea paid you 150 Credits rent at Mars",
    ]);

    const afterRoll: GameEvent[] = [
      ...beforeRoll,
      ev({ kind: "moved", player_id: "ada", node_id: "Venus", dice: [2, 3] }),
    ];
    expect(texts(afterRoll)).toEqual([]);
  });

  it("shows landing consequences until the viewer ends the turn", () => {
    const midTurn: GameEvent[] = [
      ev({ kind: "moved", node_id: "Station_1", dice: [4, 4] }),
      ev({ kind: "station_bonus", node_id: "Station_1", amount: 200, detail: "credits" }),
    ];
    expect(texts(midTurn)).toEqual([
      "Collected 200 Credits at Trader Station I",
    ]);

    const afterEnd: GameEvent[] = [
      ...midTurn,
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
    ];
    expect(texts(afterEnd)).toEqual([]);
  });

  it("opens the window at the start of the log before the first roll", () => {
    const events: GameEvent[] = [
      ev({ kind: "game_started" }),
      ev({ kind: "rent_paid", player_id: "bea", other_id: "ada", node_id: "Io", amount: 60 }),
    ];
    expect(texts(events)).toEqual([
      "Bea paid you 60 Credits rent at Io",
    ]);
  });

  it("keeps the viewer's camp warning up until they roll again", () => {
    const events: GameEvent[] = [
      ev({ kind: "moved", node_id: "Mars", dice: [3, 4] }),
      ev({ kind: "camp_warning", node_id: "Mars", amount: 3 }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
      ev({ kind: "turn_ended", player_id: "bea", other_id: "ada" }),
    ];
    expect(texts(events)).toEqual(["Camping at Mars; 3 turns left to move"]);

    const afterRoll: GameEvent[] = [
      ...events,
      ev({ kind: "moved", node_id: "Venus", dice: [1, 2] }),
    ];
    expect(texts(afterRoll)).toEqual([]);
  });

  it("says one turn left to move on the turn before elimination", () => {
    const events: GameEvent[] = [
      ev({ kind: "moved", node_id: "Mars", dice: [3, 4] }),
      ev({ kind: "camp_warning", node_id: "Mars", amount: 1 }),
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
    ];
    expect(texts(events)).toEqual(["Camping at Mars; 1 turn left to move"]);
  });

  it("does not toast another player's camp warning", () => {
    const events: GameEvent[] = [
      ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
      ev({ kind: "camp_warning", player_id: "bea", node_id: "Mars", amount: 2 }),
      ev({ kind: "turn_ended", player_id: "bea", other_id: "ada" }),
    ];
    expect(texts(events)).toEqual([]);
  });

  it("returns nothing for empty logs and unknown players", () => {
    expect(toastEntries([], "ada", labels)).toEqual([]);
    expect(toastEntries([ev({ kind: "rent_paid", other_id: "ada", amount: 10 })], "", labels)).toEqual([]);
  });
});

describe("toastEntries filtering", () => {
  const window: GameEvent[] = [
    ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
  ];

  it("ignores events that do not involve the viewer", () => {
    const events: GameEvent[] = [
      ...window,
      ev({ kind: "rent_paid", player_id: "bea", other_id: "cy", node_id: "Mars", amount: 80 }),
      ev({ kind: "moved", player_id: "bea", node_id: "Venus", dice: [1, 2] }),
      ev({ kind: "bought", player_id: "bea", node_id: "Venus", amount: 300 }),
    ];
    expect(texts(events)).toEqual([]);
  });

  it("ignores the viewer's deliberate actions", () => {
    const events: GameEvent[] = [
      ...window,
      ev({ kind: "moved", node_id: "Earth", dice: [5, 6] }),
      ev({ kind: "bought", node_id: "Earth", amount: 400 }),
      ev({ kind: "refueled", node_id: "Earth", amount: 3, detail: "75" }),
      ev({ kind: "placed_station", node_id: "Earth" }),
    ];
    expect(texts(events)).toEqual([]);
  });

  it("ignores self-addressed refuel events at the viewer's own deed", () => {
    const events: GameEvent[] = [
      ...window,
      ev({ kind: "refueled", player_id: "ada", other_id: "ada", node_id: "Venus", amount: 2, detail: "0" }),
    ];
    expect(texts(events)).toEqual([]);
  });

  it("excludes flare and phase-ui events from on-turn consequences", () => {
    const events: GameEvent[] = [
      ev({ kind: "moved", node_id: "Mars", dice: [1, 2] }),
      ev({ kind: "flare_discover", amount: 300 }),
      ev({ kind: "debt", other_id: "bea", node_id: "Mars", amount: 150 }),
      ev({ kind: "stranded", node_id: "Mars", amount: 0 }),
    ];
    expect(texts(events)).toEqual([]);
  });
});

describe("toastEntries fragments", () => {
  const window: GameEvent[] = [
    ev({ kind: "turn_ended", player_id: "ada", other_id: "bea" }),
  ];

  it("describes off-turn receipts in recipient voice", () => {
    const events: GameEvent[] = [
      ...window,
      ev({ kind: "rent_paid", player_id: "bea", other_id: "ada", node_id: "Mars", amount: 150 }),
      ev({ kind: "debt", player_id: "bea", other_id: "ada", node_id: "Io", amount: 300 }),
      ev({ kind: "debt_paid", player_id: "cy", other_id: "ada", node_id: "Venus", amount: 200 }),
      ev({ kind: "refueled", player_id: "bea", other_id: "ada", node_id: "Venus", amount: 2, detail: "50" }),
      ev({ kind: "takeover", player_id: "bea", other_id: "ada", node_id: "Io", amount: 450 }),
      ev({ kind: "flare_stole_deed", player_id: "cy", other_id: "ada", node_id: "Ceres" }),
      ev({
        kind: "bankrupt",
        player_id: "bea",
        other_id: "ada",
        node_id: "Mars",
        amount: 90,
        holdings: { credits: 90, deeds: ["Io", "Ceres"], stations: 1 },
      }),
      ev({ kind: "bankrupt", player_id: "cy", other_id: "ada", node_id: "Venus", amount: 40 }),
    ];
    expect(texts(events)).toEqual([
      "Bea paid you 150 Credits rent at Mars",
      "Bea owes you 300 Credits for Io",
      "Cy settled a 200 Credits debt to you",
      "Bea bought 2 Fusion Pellets at your Venus for 50 Credits",
      "Bea seized Io from you for 450 Credits",
      "Cy took Ceres from you (Solar Flare)",
      "Bea went bankrupt; you received 90 Credits, 2 deeds, 1 Fuel Depot",
      "Cy went bankrupt; you received the holdings",
    ]);
  });

  it("tells the debtor what the creditor received", () => {
    const events: GameEvent[] = [
      ...window,
      ev({
        kind: "bankrupt",
        player_id: "ada",
        other_id: "bea",
        node_id: "Mars",
        amount: 1035,
        holdings: { credits: 50, deeds: ["Venus"], stations: 0 },
      }),
    ];
    expect(texts(events)).toEqual([
      "Declared bankruptcy; Bea received 50 Credits, 1 deed",
    ]);
  });

  it("describes on-turn consequences in turn-summary voice", () => {
    const events: GameEvent[] = [
      ev({ kind: "moved", node_id: "Mars", dice: [3, 4] }),
      ev({ kind: "rent_paid", other_id: "bea", node_id: "Mars", amount: 150 }),
      ev({ kind: "debt_paid", other_id: "bea", node_id: "Io", amount: 200 }),
      ev({ kind: "passed_earth", amount: 200 }),
    ];
    expect(texts(events)).toEqual([
      "Paid 150 Credits rent",
      "Settled a 200 Credits debt",
      "Collected 200 Credits passing Earth",
    ]);
  });

  it("tells the partner about an offered trade", () => {
    const events: GameEvent[] = [
      ...window,
      ev({
        kind: "trade_offered",
        player_id: "ada",
        other_id: "bea",
        terms: {
          opener_id: "ada",
          partner_id: "bea",
          give_deeds: ["Mercury"],
          give_credits: 0,
          get_deeds: [],
          get_credits: 100,
        },
      }),
    ];
    expect(texts(events, "bea")).toEqual([
      "Ada offered you a trade (Mercury for 100 Credits)",
    ]);
  });

  it("marks tones per entry", () => {
    const events: GameEvent[] = [
      ...window,
      ev({ kind: "rent_paid", player_id: "bea", other_id: "ada", node_id: "Mars", amount: 150 }),
      ev({ kind: "debt", player_id: "bea", other_id: "ada", node_id: "Io", amount: 300 }),
      ev({ kind: "takeover", player_id: "bea", other_id: "ada", node_id: "Io", amount: 450 }),
    ];
    expect(toastEntries(events, "ada", labels).map((entry) => entry.tone)).toEqual([
      "positive",
      "neutral",
      "negative",
    ]);
  });
});
