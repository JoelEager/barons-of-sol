import { describe, expect, it } from "vitest";
import type { GameEvent } from "../../src/api";
import { buildPlayerStats } from "../../src/players/playerStatsModel";

const ev = (kind: string, fields: Partial<GameEvent> = {}): GameEvent => ({
  kind,
  player_id: "p1",
  ...fields,
});

describe("buildPlayerStats", () => {
  it("returns zeroed stats for an empty log", () => {
    const stats = buildPlayerStats([], "p1");
    expect(stats.turnsPlayed).toBe(0);
    expect(stats.spacesTraveled).toBe(0);
    expect(stats.rentReceived).toBe(0);
    expect(stats.rentPaid).toBe(0);
    expect(stats.rentGroups).toHaveLength(0);
  });

  it("counts completed turns plus an in-progress turn", () => {
    const log = [
      ev("game_started"),
      ev("turn_ended", { other_id: "p2" }),
      ev("turn_ended", { player_id: "p2", other_id: "p1" }),
      ev("moved", { path: ["a", "b"] }),
    ];
    expect(buildPlayerStats(log, "p1").turnsPlayed).toBe(2);
    expect(buildPlayerStats(log, "p2").turnsPlayed).toBe(1);
  });

  it("does not count another player's in-progress turn", () => {
    const log = [
      ev("game_started"),
      ev("turn_ended", { other_id: "p2" }),
      ev("moved", { player_id: "p2", path: ["a", "b"] }),
    ];
    expect(buildPlayerStats(log, "p1").turnsPlayed).toBe(1);
  });

  it("sums distance and fuel from moved and flare_advance paths", () => {
    const log = [
      ev("moved", { path: ["a", "b", "c", "d"], amount: 2 }),
      ev("moved", { path: ["d", "e"], amount: 0 }),
      ev("flare_advance", { path: ["e", "f", "g"], amount: 3 }),
      ev("moved", { player_id: "p2", path: ["x", "y", "z"], amount: 9 }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.spacesTraveled).toBe(6);
    expect(stats.fuelBurned).toBe(5);
  });

  it("counts meteor fuel costs as burned", () => {
    const log = [ev("flare_meteor", { amount: 4 })];
    expect(buildPlayerStats(log, "p1").fuelBurned).toBe(4);
  });

  it("tracks flare draws and doubles", () => {
    const log = [
      ev("solar_flare", { dice: [3, 3] }),
      ev("flare_drawn", { detail: "meteor_shower" }),
      ev("space_bar"),
      ev("flare_drawn", { detail: "discovery" }),
      ev("flare_drawn", { player_id: "p2", detail: "advance" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.doublesRolled).toBe(1);
    expect(stats.flareCardIds).toEqual(["meteor_shower", "discovery"]);
  });

  it("merges rent into one row per deed with received and paid sides", () => {
    const log = [
      ev("rent_paid", { amount: 60, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("rent_paid", { amount: 30, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("rent_paid", { amount: 45, other_id: "p3", node_id: "Jupiter_Io" }),
      ev("rent_paid", { player_id: "p2", other_id: "p1", amount: 80, node_id: "Jupiter_Europa" }),
      ev("rent_paid", { player_id: "p2", other_id: "p1", amount: 80, node_id: "Mars" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.rentPaid).toBe(135);
    expect(stats.rentReceived).toBe(160);

    expect(stats.rentGroups.map((group) => group.groupId)).toEqual(["Mars", "Jupiter"]);
    const mars = stats.rentGroups[0];
    expect(mars.received).toBe(80);
    expect(mars.paid).toBe(0);
    const jupiter = stats.rentGroups[1];
    expect(jupiter.received).toBe(80);
    expect(jupiter.paid).toBe(135);
    expect(jupiter.rows.map((row) => row.nodeId)).toEqual(["Jupiter_Europa", "Jupiter_Io"]);
    const europa = jupiter.rows[0];
    expect(europa.received).toBe(80);
    expect(europa.paid).toBe(90);
    expect(europa.entries).toHaveLength(3);
    expect(europa.entries.map((entry) => entry.direction)).toEqual([
      "out",
      "out",
      "in",
    ]);
    expect(europa.entries[0].otherId).toBe("p2");
    expect(europa.entries[2].otherId).toBe("p2");
  });

  it("ignores debts entirely until they are settled", () => {
    const log = [
      ev("debt", { amount: 40, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("debt", { player_id: "p2", other_id: "p1", amount: 15, node_id: "Jupiter_Europa" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.rentPaid).toBe(0);
    expect(stats.rentReceived).toBe(0);
    expect(stats.debtCount).toBe(1);
    expect(stats.rentGroups).toHaveLength(0);
  });

  it("counts a settled debt as rent paid at the deed it came from", () => {
    const log = [
      ev("debt", { amount: 40, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("debt_paid", { amount: 40, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("debt", { player_id: "p2", other_id: "p1", amount: 15, node_id: "Jupiter_Europa" }),
      ev("debt_paid", { player_id: "p2", other_id: "p1", amount: 15, node_id: "Jupiter_Europa" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.rentPaid).toBe(40);
    expect(stats.rentReceived).toBe(15);
    expect(stats.debtCount).toBe(1);
    const row = stats.rentGroups[0].rows[0];
    expect(row.paid).toBe(40);
    expect(row.received).toBe(15);
    expect(row.entries.map((entry) => entry.direction)).toEqual(["out", "in"]);
  });

  it("counts credits seized in a bankruptcy as a partial rent payment", () => {
    const log = [
      ev("debt", { amount: 60, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("bankrupt", {
        amount: 60,
        other_id: "p2",
        node_id: "Jupiter_Europa",
        holdings: { credits: 45, deeds: ["Jupiter_Io", "Mars"], stations: 1 },
      }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.rentPaid).toBe(45);
    expect(stats.debtCount).toBe(1);
    const row = stats.rentGroups[0].rows[0];
    expect(row.paid).toBe(45);
    expect(row.entries).toEqual([{ amount: 45, direction: "out", otherId: "p2" }]);

    const creditor = buildPlayerStats(log, "p2");
    expect(creditor.rentReceived).toBe(45);
    const creditorRow = creditor.rentGroups[0].rows[0];
    expect(creditorRow.received).toBe(45);
    expect(creditorRow.entries).toEqual([{ amount: 45, direction: "in", otherId: "p1" }]);
  });

  it("ignores a bankruptcy that seizes no credits", () => {
    const log = [
      ev("debt", { amount: 60, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("bankrupt", {
        amount: 60,
        other_id: "p2",
        node_id: "Jupiter_Europa",
        holdings: { credits: 0, deeds: ["Jupiter_Io"], stations: 2 },
      }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.rentPaid).toBe(0);
    expect(stats.rentGroups).toHaveLength(0);
  });

  it("groups rent by deed group in board order, deeds by label within", () => {
    const log = [
      ev("rent_paid", { amount: 10, other_id: "p2", node_id: "Jupiter_Io" }),
      ev("rent_paid", { amount: 50, other_id: "p2", node_id: "Uranus_Ariel" }),
      ev("rent_paid", { amount: 50, other_id: "p2", node_id: "Jupiter_Europa" }),
      ev("rent_paid", { player_id: "p2", other_id: "p1", amount: 70, node_id: "Mars" }),
      ev("rent_paid", { amount: 20, other_id: "p2", node_id: "Lab_Venus" }),
    ];
    const groups = buildPlayerStats(log, "p1").rentGroups;
    expect(groups.map((group) => group.groupId)).toEqual([
      "Mars",
      "Jupiter",
      "Uranus",
      "Labs",
    ]);
    expect(groups[1].rows.map((row) => row.nodeId)).toEqual([
      "Jupiter_Europa",
      "Jupiter_Io",
    ]);
    expect(groups[1].received).toBe(0);
    expect(groups[1].paid).toBe(60);
  });

  it("parses refueled pellets and credit cost", () => {
    const log = [
      ev("refueled", { amount: 5, detail: "12" }),
      ev("refueled", { amount: 3, detail: "0" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.fuelBought).toBe(8);
    expect(stats.fuelSpend).toBe(12);
  });

  it("counts each deed purchase, including repeat buys of the same deed", () => {
    const log = [
      ev("bought", { node_id: "io", amount: 100 }),
      ev("bought", { node_id: "io", amount: 120 }),
      ev("takeover", { other_id: "p2", node_id: "mars_a" }),
      ev("takeover", { player_id: "p3", other_id: "p1", node_id: "io" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.deedsPurchased).toBe(2);
    expect(stats.deedPurchaseSpend).toBe(220);
    expect(stats.takeoversMade).toBe(1);
  });

  it("collects income, depot, and trade stats", () => {
    const log = [
      ev("passed_earth", { amount: 200 }),
      ev("landed_earth", { amount: 200 }),
      ev("station_bonus", { amount: 50 }),
      ev("station_bonus", { amount: 1, detail: "free_station" }),
      ev("flare_discover", { amount: 75 }),
      ev("placed_station", { node_id: "io" }),
      ev("trade_completed", {
        terms: {
          opener_id: "p2",
          partner_id: "p1",
          give_deeds: [],
          give_credits: 0,
          get_deeds: [],
          get_credits: 0,
        },
      }),
      ev("trade_completed", { player_id: "p3", other_id: "p4" }),
    ];
    const stats = buildPlayerStats(log, "p1");
    expect(stats.earthIncome).toBe(400);
    expect(stats.stationBonus).toBe(50);
    expect(stats.freeDepots).toBe(1);
    expect(stats.flareIncome).toBe(75);
    expect(stats.depotsPlaced).toBe(1);
    expect(stats.tradesCompleted).toBe(1);
  });
});
