import type { DeedRow, PlayerRow } from "./api";
import { board, nodesById } from "./board";

export type Affordance = { ok: true } | { ok: false; reason: string };

export function nodeLabel(nodeId: string): string {
  return nodesById().get(nodeId)?.name ?? nodeId;
}

export function isOnTraderStation(player: PlayerRow): boolean {
  return nodesById().get(player.node_id)?.kind === "station";
}

export function canBuyStationTokens(
  player: PlayerRow,
  stationSupply: number,
): Affordance {
  if (!isOnTraderStation(player)) {
    return { ok: false, reason: "Buy tokens only on a Trader Station" };
  }
  if (stationSupply < 1) return { ok: false, reason: "No tokens left in supply" };
  if (player.credits < board.rules.stationPrice) {
    return { ok: false, reason: "Not enough Credits" };
  }
  return { ok: true };
}

export function canRefuel(
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
): Affordance {
  if (player.fuel >= board.rules.maxFuel) {
    return { ok: false, reason: "Fuel tank is full" };
  }
  const node = nodesById().get(player.node_id);
  if (!node) return { ok: false, reason: "Unknown location" };
  let price: number;
  if (node.start) {
    price = board.rules.earthFuelPrice;
  } else {
    const held = deeds[node.id];
    const deed = node.deed;
    if (
      !deed ||
      (node.kind !== "dock" && node.kind !== "body") ||
      (node.kind === "body" && !held?.has_station) ||
      !held ||
      deed.fuel.length === 0
    ) {
      return { ok: false, reason: "Fusion pellets are not sold here" };
    }
    if (held.owner_id === player.id) {
      price = 0;
    } else {
      const groupCount = Object.entries(deeds).filter(([nodeId, other]) => {
        return other.owner_id === held.owner_id && nodesById().get(nodeId)?.deed?.group === deed.group;
      }).length;
      price = deed.fuel[groupCount - 1];
    }
  }
  if (player.credits < price) return { ok: false, reason: "Not enough Credits" };
  return { ok: true };
}

export function canSellTokens(phase: string, player: PlayerRow): Affordance {
  if (player.unplaced_stations < 1) {
    return { ok: false, reason: "No unplaced station tokens" };
  }
  if (phase === "debt") return { ok: true };
  if (phase === "pre_roll" || phase === "post_roll") {
    if (!isOnTraderStation(player)) {
      return { ok: false, reason: "Sell tokens only on a Trader Station" };
    }
    return { ok: true };
  }
  return { ok: false, reason: "Tokens cannot be sold in this phase" };
}

export function canSellDeed(phase: string, player: PlayerRow): Affordance {
  if (phase !== "pre_roll" && phase !== "post_roll" && phase !== "debt") {
    return { ok: false, reason: "Deeds cannot be sold in this phase" };
  }
  if (phase === "debt" && player.unplaced_stations > 0) {
    return { ok: false, reason: "Sell unplaced tokens before deeds" };
  }
  return { ok: true };
}

export function placeStationTargets(
  playerId: string,
  deeds: Record<string, DeedRow>,
): string[] {
  return board.nodes
    .filter((node) => node.kind === "body" && node.deed)
    .map((node) => node.id)
    .filter((nodeId) => {
      const held = deeds[nodeId];
      return held?.owner_id === playerId && !held.has_station;
    })
    .sort((a, b) => nodeLabel(a).localeCompare(nodeLabel(b)));
}

export function ownedDeedIds(playerId: string, deeds: Record<string, DeedRow>): string[] {
  return Object.entries(deeds)
    .filter(([, held]) => held.owner_id === playerId)
    .map(([nodeId]) => nodeId)
    .sort((a, b) => nodeLabel(a).localeCompare(nodeLabel(b)));
}

export function unownedDeedIds(deeds: Record<string, DeedRow>): string[] {
  return board.nodes
    .filter((node) => node.deed && !deeds[node.id]?.owner_id)
    .map((node) => node.id)
    .sort((a, b) => nodeLabel(a).localeCompare(nodeLabel(b)));
}

export interface StealTarget {
  victimId: string;
  nodeId: string;
}

export function stealTargets(
  playerId: string,
  deeds: Record<string, DeedRow>,
): StealTarget[] {
  const rows: StealTarget[] = [];
  for (const [nodeId, held] of Object.entries(deeds)) {
    if (held.owner_id && held.owner_id !== playerId) {
      rows.push({ victimId: held.owner_id, nodeId });
    }
  }
  return rows.sort((a, b) =>
    `${a.victimId}:${nodeLabel(a.nodeId)}`.localeCompare(
      `${b.victimId}:${nodeLabel(b.nodeId)}`,
    ),
  );
}

export function stealKey(target: StealTarget): string {
  return `${target.victimId}\t${target.nodeId}`;
}

export function parseStealKey(key: string): StealTarget | null {
  const tab = key.indexOf("\t");
  if (tab < 0) return null;
  return { victimId: key.slice(0, tab), nodeId: key.slice(tab + 1) };
}

export function placedStationCount(
  playerId: string,
  deeds: Record<string, DeedRow>,
): number {
  return Object.values(deeds).filter(
    (held) => held.owner_id === playerId && held.has_station,
  ).length;
}