import type { DeedRow } from "../api";
import { board, nodesById, type Deed, type GroupId } from "../board/board";

/** How many deeds in `group` `ownerId` holds (including unplaced on syndicate). */
export function countGroupDeeds(
  deeds: Record<string, DeedRow>,
  ownerId: string,
  group: GroupId,
): number {
  let count = 0;
  for (const [nodeId, held] of Object.entries(deeds)) {
    if (held.owner_id !== ownerId) continue;
    if (nodesById().get(nodeId)?.deed?.group === group) count += 1;
  }
  return count;
}

export function groupMemberNodeIds(group: GroupId): string[] {
  return board.nodes
    .filter((node) => node.deed?.group === group)
    .map((node) => node.id)
    .sort((a, b) => a.localeCompare(b));
}

function deedFor(nodeId: string): Deed | undefined {
  return nodesById().get(nodeId)?.deed;
}

function heldFor(nodeId: string, deeds: Record<string, DeedRow>): DeedRow | undefined {
  return deeds[nodeId];
}

function tierValue(table: readonly number[], count: number): number | null {
  if (count < 1 || count > table.length) return null;
  return table[count - 1];
}

/** Tier-table price for `ownerId`, or the first tier when The Syndicate holds it. */
function ownedTierPrice(
  deeds: Record<string, DeedRow>,
  deed: Deed,
  ownerId: string | null,
  table: readonly number[],
): number | null {
  if (ownerId === null) return table[0] ?? null;
  return tierValue(table, countGroupDeeds(deeds, ownerId, deed.group));
}

export interface FuelSale {
  price: number;
  /** `null` means The Syndicate keeps the Credits. */
  payeeId: string | null;
}

/**
 * Pellet on offer at `nodeId` for `buyerId`, matching backend `for_sale`.
 * The owner draws for free. A planet or moon sells nothing until it has a Fuel Depot.
 */
export function fuelSale(
  deeds: Record<string, DeedRow>,
  nodeId: string,
  buyerId: string,
): FuelSale | null {
  const node = nodesById().get(nodeId);
  if (!node) return null;
  if (node.start) return { price: board.rules.earthFuelPrice, payeeId: null };
  const deed = node.deed;
  if (!deed || (node.kind !== "dock" && node.kind !== "body")) return null;
  const held = heldFor(nodeId, deeds);
  if (!held || deed.fuel.length === 0) return null;
  if (node.kind === "body" && !held.has_station) return null;
  if (held.owner_id === buyerId) return { price: 0, payeeId: buyerId };
  const price = ownedTierPrice(deeds, deed, held.owner_id, deed.fuel);
  if (price === null) return null;
  return { price, payeeId: held.owner_id };
}

/** Zero-based tier index for the current owner's holdings in this deed's group. */
export function currentTierIndex(
  deeds: Record<string, DeedRow>,
  nodeId: string,
): number | null {
  const deed = deedFor(nodeId);
  const held = heldFor(nodeId, deeds);
  if (!deed || !held?.owner_id) return null;
  const count = countGroupDeeds(deeds, held.owner_id, deed.group);
  return count > 0 ? count - 1 : null;
}

/** Credits a visitor owes for landing here now (zero if unowned or own deed). */
export function visitorRent(
  deeds: Record<string, DeedRow>,
  nodeId: string,
  payerId?: string | null,
): number {
  const deed = deedFor(nodeId);
  const held = heldFor(nodeId, deeds);
  if (!deed || !held || held.owner_id === null) return 0;
  if (payerId && held.owner_id === payerId) return 0;
  return tierValue(deed.rent ?? [], countGroupDeeds(deeds, held.owner_id, deed.group)) ?? 0;
}

/** Rent opponents would pay after `buyerId` acquires an unowned deed here. */
export function rentIfPurchased(
  deeds: Record<string, DeedRow>,
  nodeId: string,
  buyerId: string,
): number | null {
  const deed = deedFor(nodeId);
  const held = heldFor(nodeId, deeds);
  if (!deed || !held || held.owner_id !== null) return null;
  return tierValue(deed.rent ?? [], countGroupDeeds(deeds, buyerId, deed.group) + 1);
}

/**
 * Credits per Fusion Pellet shown on a deed card.
 * An unowned body still shows The Syndicate's first tier before a Fuel Depot
 * is placed. `fuelSale` is what a ship can actually buy.
 */
export function visitorFuelPrice(
  deeds: Record<string, DeedRow>,
  nodeId: string,
): number | null {
  const node = nodesById().get(nodeId);
  const deed = node?.deed;
  const held = heldFor(nodeId, deeds);
  if (!node || !deed || !held || deed.fuel.length === 0) return null;
  if (node.kind !== "dock" && node.kind !== "body") return null;
  if (node.kind === "body" && !held.has_station && held.owner_id !== null) return null;
  return ownedTierPrice(deeds, deed, held.owner_id, deed.fuel);
}

/** Landing bonus shown on Trader Station deed cards. */
export function stationLandingIncome(
  nodeId: string,
): { type: "credits"; amount: number } | { type: "free_station"; amount: number } | null {
  const node = nodesById().get(nodeId);
  if (!node || node.kind !== "station" || !node.bonus) return null;
  return { type: node.bonus.type, amount: node.bonus.amount };
}
