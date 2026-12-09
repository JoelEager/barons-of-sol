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
  const rent = deed.rent ?? [];
  const count = countGroupDeeds(deeds, held.owner_id, deed.group);
  if (count < 1 || count > rent.length) return 0;
  return rent[count - 1];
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
  const rent = deed.rent ?? [];
  const count = countGroupDeeds(deeds, buyerId, deed.group) + 1;
  if (count < 1 || count > rent.length) return null;
  return rent[count - 1];
}

/** Credits per Fusion Pellet for a visitor refueling here now. */
export function visitorFuelPrice(
  deeds: Record<string, DeedRow>,
  nodeId: string,
): number | null {
  const node = nodesById().get(nodeId);
  const deed = node?.deed;
  const held = heldFor(nodeId, deeds);
  if (!node || !deed || !held || deed.fuel.length === 0) return null;
  if (node.kind === "body" && !held.has_station && held.owner_id !== null) return null;
  if (held.owner_id === null) return deed.fuel[0];
  const count = countGroupDeeds(deeds, held.owner_id, deed.group);
  return deed.fuel[count - 1] ?? null;
}

/** Landing bonus shown on Trader Station deed cards. */
export function stationLandingIncome(
  nodeId: string,
): { type: "credits"; amount: number } | { type: "free_station"; amount: number } | null {
  const node = nodesById().get(nodeId);
  if (!node || node.kind !== "station" || !node.bonus) return null;
  return { type: node.bonus.type, amount: node.bonus.amount };
}
