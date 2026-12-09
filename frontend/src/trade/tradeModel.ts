import type { DeedRow, Pending, PlayerRow } from "../api";
import { deedSaleValue, nodeLabel, ownedDeedIds } from "../actions/actions";
import { board, nodesById, type GroupId } from "../board/board";
import { groupColor } from "../board/boardLayout";
import { GROUP_NAMES } from "../config";
import { countGroupDeeds } from "../deeds/deedEconomics";

export const MAX_TRADE_COUNTERS = 2;
export const MAX_DECLINED_TRADE_NEGOTIATIONS_PER_RECIPIENT_PER_TURN = 2;

export const DECLINE_CAP_REASON = "Declined two trades this turn";

export interface TradeTerms {
  giveDeeds: string[];
  giveCredits: number;
  getDeeds: string[];
  getCredits: number;
}

export interface TradeOfferPending {
  kind: "trade_offer";
  opener_id: string;
  partner_id: string;
  acting_id: string;
  give_deeds: string[];
  give_credits: number;
  get_deeds: string[];
  get_credits: number;
  counters_used: number;
}

export interface TradeCheck {
  ok: boolean;
  reason: string;
}

export interface GroupImpact {
  groupId: string;
  groupName: string;
  beforeCount: number;
  afterCount: number;
  beforeRent: number;
  afterRent: number;
}

export interface PartyImpact {
  playerId: string;
  creditsBefore: number;
  creditsAfter: number;
  groups: GroupImpact[];
}

export interface DeedGroup {
  id: string;
  name: string;
  color: string;
  nodeIds: string[];
}

const ok: TradeCheck = { ok: true, reason: "" };

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function wholeNumber(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

export function parseTradeOffer(pending: Pending | null | undefined): TradeOfferPending | null {
  if (!pending || pending.kind !== "trade_offer") return null;
  const row = pending as Record<string, unknown>;
  if (typeof row.opener_id !== "string" || typeof row.partner_id !== "string") return null;
  const acting = typeof row.acting_id === "string" ? row.acting_id : row.partner_id;
  return {
    kind: "trade_offer",
    opener_id: row.opener_id,
    partner_id: row.partner_id,
    acting_id: acting,
    give_deeds: stringList(row.give_deeds),
    give_credits: wholeNumber(row.give_credits),
    get_deeds: stringList(row.get_deeds),
    get_credits: wholeNumber(row.get_credits),
    counters_used: wholeNumber(row.counters_used),
  };
}

export function viewerTerms(offer: TradeOfferPending, viewerId: string): TradeTerms {
  if (viewerId === offer.opener_id) {
    return {
      giveDeeds: [...offer.give_deeds],
      giveCredits: offer.give_credits,
      getDeeds: [...offer.get_deeds],
      getCredits: offer.get_credits,
    };
  }
  return {
    giveDeeds: [...offer.get_deeds],
    giveCredits: offer.get_credits,
    getDeeds: [...offer.give_deeds],
    getCredits: offer.give_credits,
  };
}

export function openerArgs(viewerId: string, openerId: string, terms: TradeTerms) {
  if (viewerId === openerId) {
    return {
      give_deeds: terms.giveDeeds,
      give_credits: terms.giveCredits,
      get_deeds: terms.getDeeds,
      get_credits: terms.getCredits,
    };
  }
  return {
    give_deeds: terms.getDeeds,
    give_credits: terms.getCredits,
    get_deeds: terms.giveDeeds,
    get_credits: terms.giveCredits,
  };
}

/** Empty input counts as zero. Anything else must be a non-negative integer. */
export function parseCredits(raw: string): number | null {
  const text = raw.trim();
  if (text === "") return 0;
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

export function declineReason(
  declines: Record<string, number> | undefined,
  playerId: string,
): string | null {
  const count = declines?.[playerId] ?? 0;
  if (count >= MAX_DECLINED_TRADE_NEGOTIATIONS_PER_RECIPIENT_PER_TURN) return DECLINE_CAP_REASON;
  return null;
}

export function validateTrade(input: {
  viewerId: string;
  partnerId: string;
  partnerEliminated?: boolean;
  declines?: Record<string, number>;
  terms: TradeTerms;
  viewerDeedIds: string[];
  partnerDeedIds: string[];
  viewerCredits: number;
  partnerCredits: number;
}): TradeCheck {
  const { terms } = input;
  if (!input.partnerId) return { ok: false, reason: "Choose a player" };
  if (input.partnerId === input.viewerId) return { ok: false, reason: "Choose another player" };
  if (input.partnerEliminated) return { ok: false, reason: "That player is eliminated" };
  const capped = declineReason(input.declines, input.partnerId);
  if (capped) return { ok: false, reason: capped };
  if (
    !Number.isInteger(terms.giveCredits) || terms.giveCredits < 0
    || !Number.isInteger(terms.getCredits) || terms.getCredits < 0
  ) {
    return { ok: false, reason: "Credits must be a non-negative whole number" };
  }
  if (new Set(terms.giveDeeds).size !== terms.giveDeeds.length || new Set(terms.getDeeds).size !== terms.getDeeds.length) {
    return { ok: false, reason: "A deed can only be listed once" };
  }
  if (terms.giveDeeds.some((id) => terms.getDeeds.includes(id))) {
    return { ok: false, reason: "A deed cannot be on both sides" };
  }
  if (terms.giveDeeds.some((id) => !input.viewerDeedIds.includes(id))) {
    return { ok: false, reason: "You can only trade deeds you own" };
  }
  if (terms.getDeeds.some((id) => !input.partnerDeedIds.includes(id))) {
    return { ok: false, reason: "You can only receive deeds they own" };
  }
  if (terms.giveDeeds.length === 0 && terms.giveCredits === 0) {
    return { ok: false, reason: "Each side must give a deed or Credits" };
  }
  if (terms.getDeeds.length === 0 && terms.getCredits === 0) {
    return { ok: false, reason: "Each side must give a deed or Credits" };
  }
  if (terms.giveDeeds.length === 0 && terms.getDeeds.length === 0) {
    return { ok: false, reason: "A trade must include a deed" };
  }
  if (terms.giveCredits > input.viewerCredits) {
    return { ok: false, reason: "You do not have enough Credits" };
  }
  if (terms.getCredits > input.partnerCredits) {
    return { ok: false, reason: "They do not have enough Credits" };
  }
  return ok;
}

export function groupIncome(
  deeds: Record<string, DeedRow>,
  ownerId: string,
  group: GroupId,
): number {
  const count = countGroupDeeds(deeds, ownerId, group);
  if (count === 0) return 0;
  let total = 0;
  for (const node of board.nodes) {
    if (node.deed?.group !== group) continue;
    if (deeds[node.id]?.owner_id !== ownerId) continue;
    const rent = node.deed.rent ?? [];
    if (rent.length === 0 || count > rent.length) continue;
    total += rent[count - 1];
  }
  return total;
}

function cloneDeeds(deeds: Record<string, DeedRow>): Record<string, DeedRow> {
  return Object.fromEntries(Object.entries(deeds).map(([id, deed]) => [id, { ...deed }]));
}

function groupsTouched(nodeIds: string[]): GroupId[] {
  const order = new Map(board.groups.map((groupId, index) => [groupId, index]));
  const seen = new Set<GroupId>();
  for (const nodeId of nodeIds) {
    const group = nodesById().get(nodeId)?.deed?.group;
    if (group) seen.add(group);
  }
  return [...seen].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

export function tradeImpact(input: {
  deeds: Record<string, DeedRow>;
  youId: string;
  themId: string;
  youGiveDeeds: string[];
  youGetDeeds: string[];
  youGiveCredits: number;
  youGetCredits: number;
  youCredits: number;
  themCredits: number;
}): { you: PartyImpact; them: PartyImpact } {
  const after = cloneDeeds(input.deeds);
  for (const nodeId of input.youGiveDeeds) {
    if (after[nodeId]) after[nodeId] = { ...after[nodeId], owner_id: input.themId };
  }
  for (const nodeId of input.youGetDeeds) {
    if (after[nodeId]) after[nodeId] = { ...after[nodeId], owner_id: input.youId };
  }
  const groups = groupsTouched([...input.youGiveDeeds, ...input.youGetDeeds]).map((groupId) => {
    const row = (ownerId: string): Pick<GroupImpact, "beforeCount" | "afterCount" | "beforeRent" | "afterRent"> => ({
      beforeCount: countGroupDeeds(input.deeds, ownerId, groupId),
      afterCount: countGroupDeeds(after, ownerId, groupId),
      beforeRent: groupIncome(input.deeds, ownerId, groupId),
      afterRent: groupIncome(after, ownerId, groupId),
    });
    return { groupId, you: row(input.youId), them: row(input.themId) };
  });
  const party = (
    playerId: string,
    creditsBefore: number,
    creditsAfter: number,
    side: "you" | "them",
  ): PartyImpact => ({
    playerId,
    creditsBefore,
    creditsAfter,
    groups: groups.map((group) => ({
      groupId: group.groupId,
      groupName: GROUP_NAMES[group.groupId] ?? group.groupId,
      ...group[side],
    })),
  });
  return {
    you: party(
      input.youId,
      input.youCredits,
      input.youCredits - input.youGiveCredits + input.youGetCredits,
      "you",
    ),
    them: party(
      input.themId,
      input.themCredits,
      input.themCredits - input.youGetCredits + input.youGiveCredits,
      "them",
    ),
  };
}

const groupOrder = new Map<string, number>(board.groups.map((groupId, index) => [groupId, index]));

export function deedGroups(nodeIds: string[]): DeedGroup[] {
  const byGroup = new Map<string, string[]>();
  for (const nodeId of nodeIds) {
    const groupId = nodesById().get(nodeId)?.deed?.group ?? "Unknown";
    byGroup.set(groupId, [...(byGroup.get(groupId) ?? []), nodeId]);
  }
  return [...byGroup.entries()]
    .sort(([a], [b]) => (groupOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (groupOrder.get(b) ?? Number.MAX_SAFE_INTEGER))
    .map(([id, ids]) => ({
      id,
      name: GROUP_NAMES[id as GroupId] ?? id,
      color: groupColor(id),
      nodeIds: [...ids].sort((a, b) => nodeLabel(a).localeCompare(nodeLabel(b))),
    }));
}

export function deedChecklist(playerId: string, deeds: Record<string, DeedRow>) {
  return deedGroups(ownedDeedIds(playerId, deeds)).map((group) => ({
    ...group,
    deeds: group.nodeIds.map((nodeId) => ({
      nodeId,
      label: nodeLabel(nodeId),
      syndicateValue: deedSaleValue(nodeId, deeds),
      hasStation: Boolean(deeds[nodeId]?.has_station),
    })),
  }));
}

export function livingPartners(players: PlayerRow[], viewerId: string): PlayerRow[] {
  return players.filter((player) => player.id !== viewerId && !player.eliminated);
}
