import type { GameEvent } from "../api";
import { board, nodesById, type GroupId } from "../board/board";
import { groupColor } from "../board/boardLayout";
import { nodeLabel } from "../board/nodeNames";
import { GROUP_NAMES } from "../config";

export interface RentEntry {
  amount: number;
  /** "in" — rent landed with this player; "out" — the reverse. */
  direction: "in" | "out";
  /** The other party: the payer on "in" entries, the creditor on "out" ones. */
  otherId: string;
}

export interface DeedRentRow {
  nodeId: string;
  /** Rent others actually paid this player here, including settled debts. */
  received: number;
  /** Rent this player actually paid here, including settled debts. */
  paid: number;
  /** Chronological across both directions. */
  entries: RentEntry[];
}

export interface DeedRentGroup {
  groupId: string;
  /** Display name matching the deed list on the player card. */
  name: string;
  /** The group's usual board color. */
  color: string;
  received: number;
  paid: number;
  /** Deeds with rent activity, sorted like the player's deed list. */
  rows: DeedRentRow[];
}

export interface PlayerStats {
  turnsPlayed: number;
  /** Nodes hopped across `moved` and `flare_advance` paths. */
  spacesTraveled: number;
  /** Pellets burned on moves, flare advances, and meteors. */
  fuelBurned: number;
  /** Pellets bought at fuel stops. */
  fuelBought: number;
  /** Credits spent on those pellets. */
  fuelSpend: number;
  /** Solar Flare cards drawn, in draw order (card ids). */
  flareCardIds: string[];
  /** Doubles rolled, which trigger a flare draw. */
  doublesRolled: number;
  deedsPurchased: number;
  deedPurchaseSpend: number;
  takeoversMade: number;
  depotsPlaced: number;
  /** Credits collected passing or landing on Earth. */
  earthIncome: number;
  stationBonus: number;
  freeDepots: number;
  flareIncome: number;
  tradesCompleted: number;
  /** Times this player could not pay rent and went into debt. */
  debtCount: number;
  rentReceived: number;
  rentPaid: number;
  /** Rent grouped by deed group, in board order. */
  rentGroups: DeedRentGroup[];
}

function pathHops(event: GameEvent): number {
  return Math.max(0, (event.path?.length ?? 0) - 1);
}

function rentRow(rows: Map<string, DeedRentRow>, nodeId: string): DeedRentRow {
  let row = rows.get(nodeId);
  if (!row) {
    row = { nodeId, received: 0, paid: 0, entries: [] };
    rows.set(nodeId, row);
  }
  return row;
}

function sortedRentGroups(rows: Map<string, DeedRentRow>): DeedRentGroup[] {
  const groupOrder = new Map<string, number>(
    board.groups.map((groupId, index) => [groupId, index]),
  );
  const byGroup = new Map<string, DeedRentRow[]>();
  for (const row of rows.values()) {
    const groupId = nodesById().get(row.nodeId)?.deed?.group ?? "Unknown";
    const bucket = byGroup.get(groupId);
    if (bucket) bucket.push(row);
    else byGroup.set(groupId, [row]);
  }
  return [...byGroup.entries()]
    .sort(
      ([a], [b]) =>
        (groupOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
        (groupOrder.get(b) ?? Number.MAX_SAFE_INTEGER),
    )
    .map(([groupId, groupRows]) => ({
      groupId,
      name: GROUP_NAMES[groupId as GroupId] ?? groupId,
      color: groupColor(groupId),
      received: groupRows.reduce((sum, row) => sum + row.received, 0),
      paid: groupRows.reduce((sum, row) => sum + row.paid, 0),
      rows: groupRows.sort((a, b) =>
        nodeLabel(a.nodeId).localeCompare(nodeLabel(b.nodeId)),
      ),
    }));
}

/** Fold the public event log into per-player statistics. */
export function buildPlayerStats(log: GameEvent[], playerId: string): PlayerStats {
  const stats: PlayerStats = {
    turnsPlayed: 0,
    spacesTraveled: 0,
    fuelBurned: 0,
    fuelBought: 0,
    fuelSpend: 0,
    flareCardIds: [],
    doublesRolled: 0,
    deedsPurchased: 0,
    deedPurchaseSpend: 0,
    takeoversMade: 0,
    depotsPlaced: 0,
    earthIncome: 0,
    stationBonus: 0,
    freeDepots: 0,
    flareIncome: 0,
    tradesCompleted: 0,
    debtCount: 0,
    rentReceived: 0,
    rentPaid: 0,
    rentGroups: [],
  };
  const rentRows = new Map<string, DeedRentRow>();
  let turnHolder: string | null = null;

  for (const event of log) {
    const subject = event.player_id === playerId;
    const object = event.other_id === playerId;
    switch (event.kind) {
      case "game_started":
        turnHolder = event.player_id;
        break;
      case "turn_ended":
        if (subject) stats.turnsPlayed++;
        turnHolder = event.other_id ?? null;
        break;
      case "moved":
        if (subject) {
          stats.spacesTraveled += pathHops(event);
          stats.fuelBurned += event.amount ?? 0;
        }
        break;
      case "flare_advance":
        if (subject) {
          stats.spacesTraveled += pathHops(event);
          stats.fuelBurned += event.amount ?? 0;
        }
        break;
      case "flare_meteor":
        if (subject) stats.fuelBurned += event.amount ?? 0;
        break;
      case "refueled":
        if (subject) {
          stats.fuelBought += event.amount ?? 0;
          stats.fuelSpend += Number(event.detail ?? 0) || 0;
        }
        break;
      case "flare_drawn":
        if (subject) stats.flareCardIds.push(event.detail ?? "?");
        break;
      case "solar_flare":
        if (subject) stats.doublesRolled++;
        break;
      case "bought":
        if (subject) {
          stats.deedsPurchased++;
          stats.deedPurchaseSpend += event.amount ?? 0;
        }
        break;
      case "takeover":
        if (subject) stats.takeoversMade++;
        break;
      case "placed_station":
        if (subject) stats.depotsPlaced++;
        break;
      case "passed_earth":
      case "landed_earth":
        if (subject) stats.earthIncome += event.amount ?? 0;
        break;
      case "station_bonus":
        if (subject) {
          if (event.detail === "free_station") stats.freeDepots += event.amount ?? 0;
          else stats.stationBonus += event.amount ?? 0;
        }
        break;
      case "flare_discover":
        if (subject) stats.flareIncome += event.amount ?? 0;
        break;
      case "trade_completed":
        if (
          subject ||
          object ||
          event.terms?.opener_id === playerId ||
          event.terms?.partner_id === playerId
        ) {
          stats.tradesCompleted++;
        }
        break;
      case "debt":
        if (subject) stats.debtCount++;
        break;
      case "bankrupt": {
        // The creditor seizes the debtor's credits — a partial rent payment.
        const seized = event.holdings?.credits ?? 0;
        if (seized <= 0) break;
        if (subject) {
          stats.rentPaid += seized;
          const row = rentRow(rentRows, event.node_id ?? "");
          row.paid += seized;
          row.entries.push({ amount: seized, direction: "out", otherId: event.other_id ?? "" });
        } else if (object) {
          stats.rentReceived += seized;
          const row = rentRow(rentRows, event.node_id ?? "");
          row.received += seized;
          row.entries.push({ amount: seized, direction: "in", otherId: event.player_id });
        }
        break;
      }
      case "rent_paid":
      case "debt_paid": {
        const amount = event.amount ?? 0;
        if (subject) {
          stats.rentPaid += amount;
          const row = rentRow(rentRows, event.node_id ?? "");
          row.paid += amount;
          row.entries.push({ amount, direction: "out", otherId: event.other_id ?? "" });
        } else if (object) {
          stats.rentReceived += amount;
          const row = rentRow(rentRows, event.node_id ?? "");
          row.received += amount;
          row.entries.push({ amount, direction: "in", otherId: event.player_id });
        }
        break;
      }
    }
  }
  if (turnHolder === playerId) stats.turnsPlayed++;
  stats.rentGroups = sortedRentGroups(rentRows);
  return stats;
}
