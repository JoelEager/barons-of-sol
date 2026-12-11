import type { DeedRow, PlayerRow } from "../api";
import { board, consumesFuel, nodesById } from "../board/board";
import {
  BANK_NAME,
  CURRENCY_NAME,
  FLARE_DECK_NAME,
  FUEL_DEPOT_NAME,
  FUEL_DEPOT_NAME_PLURAL,
  FUEL_UNIT_NAME,
  FUEL_UNIT_NAME_SINGULAR,
} from "../config";
import type { HowToSectionId } from "../howto/howToSections";
import { NODE_NAMES } from "../board/nodeNames";

export type AffordanceCause = "blocking" | "location" | "state" | "credits";

export type Affordance =
  | { ok: true }
  | { ok: false; reason: string; rule?: HowToSectionId; cause?: AffordanceCause };

export function nodeLabel(nodeId: string): string {
  return NODE_NAMES[nodeId] ?? nodeId;
}

function byNodeLabel(a: string, b: string): number {
  return nodeLabel(a).localeCompare(nodeLabel(b));
}

function isOnTraderStation(player: PlayerRow): boolean {
  return nodesById().get(player.node_id)?.kind === "station";
}

export function isOnSpaceBar(player: PlayerRow): boolean {
  return nodesById().get(player.node_id)?.kind === "space_bar";
}

export function canBuyStationTokens(
  player: PlayerRow,
  stationSupply: number,
): Affordance {
  if (!isOnTraderStation(player)) {
    return {
      ok: false,
      reason: `Buy ${FUEL_DEPOT_NAME_PLURAL} at Trader Stations`,
      rule: "locations",
      cause: "location",
    };
  }
  if (stationSupply < 1) {
    return {
      ok: false,
      reason: `No ${FUEL_DEPOT_NAME_PLURAL} left in supply`,
      cause: "state",
    };
  }
  if (player.credits < board.rules.stationPrice) {
    return { ok: false, reason: `Not enough ${CURRENCY_NAME}`, cause: "credits" };
  }
  return { ok: true };
}

export function fusionPelletPrice(
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
): number | null {
  const node = nodesById().get(player.node_id);
  if (!node) return null;
  if (node.start) return board.rules.earthFuelPrice;

  const held = deeds[node.id];
  const deed = node.deed;
  if (
    !deed ||
    (node.kind !== "dock" && node.kind !== "body") ||
    (node.kind === "body" && !held?.has_station) ||
    !held ||
    deed.fuel.length === 0
  ) {
    return null;
  }
  if (held.owner_id === player.id) return 0;
  if (held.owner_id === null) return deed.fuel[0];

  const groupCount = Object.entries(deeds).filter(([nodeId, other]) => {
    return other.owner_id === held.owner_id && nodesById().get(nodeId)?.deed?.group === deed.group;
  }).length;
  return deed.fuel[groupCount - 1] ?? null;
}

export function pelletsToFillTank(player: PlayerRow): number {
  return Math.max(0, board.rules.maxFuel - player.fuel);
}

export function canRefuel(
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
  pellets = 1,
): Affordance {
  if (pelletsToFillTank(player) === 0) {
    return { ok: false, reason: "Fuel tank is full", rule: "locations", cause: "state" };
  }
  const price = fusionPelletPrice(player, deeds);
  if (price === null) {
    return {
      ok: false,
      reason: `${FUEL_UNIT_NAME} are not sold here`,
      rule: "locations",
      cause: "location",
    };
  }
  if (player.credits < price * pellets) {
    return { ok: false, reason: `Not enough ${CURRENCY_NAME}`, cause: "credits" };
  }
  return { ok: true };
}

export interface PelletOption {
  count: number;
  label: string;
  disabled: boolean;
}

export function pelletOptions(
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
): PelletOption[] {
  const space = pelletsToFillTank(player);
  const price = fusionPelletPrice(player, deeds);
  if (space === 0 || price === null) return [];
  const options: PelletOption[] = [];
  for (let count = 1; count <= space; count += 1) {
    const name = count === 1 ? FUEL_UNIT_NAME_SINGULAR : FUEL_UNIT_NAME;
    options.push({
      count,
      label: `${count} ${name}`,
      disabled: count * price > player.credits,
    });
  }
  return options;
}

export function clampPelletCount(
  selected: number,
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
): number {
  const space = pelletsToFillTank(player);
  if (space === 0) return 1;
  let count = Math.min(Math.max(1, Math.floor(selected)), space);
  const price = fusionPelletPrice(player, deeds);
  if (price === null) return count;
  while (count > 1 && count * price > player.credits) count -= 1;
  return count;
}

function priceAffordance(credits: number, price: unknown, invalidReason: string): Affordance {
  if (typeof price !== "number" || !Number.isInteger(price) || price < 0) {
    return { ok: false, reason: invalidReason };
  }
  if (credits < price) {
    return { ok: false, reason: `Not enough ${CURRENCY_NAME}`, cause: "credits" };
  }
  return { ok: true };
}

export function canBuyDeed(credits: number, price: unknown): Affordance {
  return priceAffordance(credits, price, "No deed is on offer");
}

export function canTakeover(credits: number, price: unknown): Affordance {
  return priceAffordance(credits, price, "No takeover is on offer");
}

export function canEndTurn(phase: string, hasToken: boolean): Affordance {
  if (!hasToken) return { ok: false, reason: "Join this seat to end the turn", cause: "blocking" };
  if (phase !== "post_roll") {
    return { ok: false, reason: "End turn after rolling", cause: "blocking" };
  }
  return { ok: true };
}

export function canSellTokens(phase: string, player: PlayerRow): Affordance {
  if (player.unplaced_stations < 1) {
    return { ok: false, reason: `No unplaced ${FUEL_DEPOT_NAME_PLURAL}`, cause: "state" };
  }
  if (phase === "debt") return { ok: true };
  if (phase === "pre_roll" || phase === "post_roll") {
    if (!isOnTraderStation(player)) {
      return {
        ok: false,
        reason: `Sell ${FUEL_DEPOT_NAME_PLURAL} at Trader Stations`,
        rule: "locations",
        cause: "location",
      };
    }
    return { ok: true };
  }
  return { ok: false, reason: "—" };
}

export function canSellDeed(phase: string): Affordance {
  if (phase !== "pre_roll" && phase !== "post_roll" && phase !== "debt") {
    return { ok: false, reason: "—" };
  }
  return { ok: true };
}

/** What The Syndicate pays to take a deed back, matching `buyback_price`. */
export function deedSaleValue(
  nodeId: string,
  deeds: Record<string, DeedRow>,
): number | null {
  const node = nodesById().get(nodeId);
  const held = deeds[nodeId];
  if (!node?.deed || !held) return null;
  return node.deed.price + (held.has_station ? board.rules.stationPrice : 0);
}

/** Credits plus what The Syndicate pays for every deed and Fuel Depot held. */
export function liquidationValue(
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
): number {
  let total = player.credits + player.unplaced_stations * board.rules.stationPrice;
  for (const nodeId of ownedDeedIds(player.id, deeds)) {
    total += deedSaleValue(nodeId, deeds) ?? 0;
  }
  return total;
}

export function canDeclareBankruptcy(
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
  amount: unknown,
): Affordance {
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) {
    return { ok: false, reason: "No debt is owed" };
  }
  if (liquidationValue(player, deeds) >= amount) {
    return {
      ok: false,
      reason: `Sell deeds or ${FUEL_DEPOT_NAME_PLURAL}, or trade, to cover the deficit`,
      cause: "credits",
    };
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
    .sort(byNodeLabel);
}

export function ownedDeedIds(playerId: string, deeds: Record<string, DeedRow>): string[] {
  return Object.entries(deeds)
    .filter(([, held]) => held.owner_id === playerId)
    .map(([nodeId]) => nodeId)
    .sort(byNodeLabel);
}

export function unownedDeedIds(deeds: Record<string, DeedRow>): string[] {
  return board.nodes
    .filter((node) => node.deed && !deeds[node.id]?.owner_id)
    .map((node) => node.id)
    .sort(byNodeLabel);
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

export function placedStationCount(
  playerId: string,
  deeds: Record<string, DeedRow>,
): number {
  return Object.values(deeds).filter(
    (held) => held.owner_id === playerId && held.has_station,
  ).length;
}

export interface FlareCardInfo {
  kind: string;
  title: string;
  flavor: string;
  target?: string;
  choiceOf?: string;
  fuelCost?: number;
  multiplier?: number;
  credits?: number;
  stations?: number;
}

function pelletCountLabel(count: number | undefined): string {
  if (count === 1) return `1 ${FUEL_UNIT_NAME_SINGULAR}`;
  return `${count ?? "?"} ${FUEL_UNIT_NAME}`;
}

function choiceKindLabel(kind: string): string {
  if (kind === "dock") return "space dock";
  if (kind === "lab") return "research lab";
  return kind;
}

/** One-line rules summary shown on a drawn Solar Flare card. */
export function flareEffectText(card: FlareCardInfo): string {
  switch (card.kind) {
    case "advance": {
      const where = card.choiceOf
        ? `a ${choiceKindLabel(card.choiceOf)} of your choice`
        : card.target
          ? nodeLabel(card.target)
          : "?";
      return `Advance to ${where} · costs ${pelletCountLabel(card.fuelCost)}`;
    }
    case "multiplier":
      return `Roll again and move ×${card.multiplier ?? "?"} · costs ${pelletCountLabel(card.fuelCost)}`;
    case "discover": {
      const parts: string[] = [];
      if (card.credits) parts.push(`Collect ${card.credits} ${CURRENCY_NAME}`);
      if (card.stations) {
        const depot = card.stations === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL;
        parts.push(`Collect ${card.stations} free ${depot}`);
      }
      return parts.join(" · ") || `Collect ? ${CURRENCY_NAME}`;
    }
    case "meteor":
      return `Emergency burn costs ${pelletCountLabel(card.fuelCost)}`;
    case "lose_syndicate":
      return `Return one of your deeds to ${BANK_NAME}`;
    case "win_syndicate":
      return "Claim an unowned deed for free";
    case "win_player":
      return "Take a deed from another player";
    default:
      return "";
  }
}

export interface LandingOption {
  nodeId: string;
  label: string;
  hint: string;
}

/** What landing on a choose_move destination does, in one short line. */
function landingHint(
  nodeId: string,
  deeds: Record<string, DeedRow>,
  playerId: string,
): string {
  const node = nodesById().get(nodeId);
  if (!node) return "";
  if (node.kind === "space_bar") {
    return `Draws ${FLARE_DECK_NAME} cards until a card moves you`;
  }
  if (node.kind === "station") {
    if (node.bonus?.type === "credits") return `+${node.bonus.amount} ${CURRENCY_NAME}`;
    if (node.bonus?.type === "free_station") return `+${node.bonus.amount} ${FUEL_DEPOT_NAME}`;
    return "";
  }
  if (node.start) return `+${board.rules.landEarthCredits} ${CURRENCY_NAME}`;
  if (node.deed) {
    const ownerId = deeds[nodeId]?.owner_id;
    if (!ownerId) return `Deed for sale · ${node.deed.price} ${CURRENCY_NAME}`;
    return ownerId === playerId ? "Your deed" : "Rent due";
  }
  return "Open space";
}

export function landingOptions(
  destinations: string[],
  deeds: Record<string, DeedRow>,
  playerId: string,
): LandingOption[] {
  return destinations.map((nodeId) => ({
    nodeId,
    label: nodeLabel(nodeId),
    hint: landingHint(nodeId, deeds, playerId),
  }));
}

export function canRoll(
  phase: string,
  player: PlayerRow,
  deeds: Record<string, DeedRow>,
  hasToken: boolean,
): Affordance {
  if (!hasToken) return { ok: false, reason: "Join this seat to roll", cause: "blocking" };
  if (phase !== "pre_roll") {
    return { ok: false, reason: "Roll only at the start of your turn", cause: "blocking" };
  }
  const node = nodesById().get(player.node_id);
  if (
    node &&
    consumesFuel(node.kind) &&
    player.fuel < board.rules.minFuelToDepart &&
    canRefuel(player, deeds).ok
  ) {
    return { ok: false, reason: "Refuel before rolling", rule: "locations", cause: "blocking" };
  }
  return { ok: true };
}

export interface PlayerDeedGroup {
  playerId: string;
  playerName: string;
  nodeIds: string[];
}

export function deedsGroupedByPlayer(
  players: PlayerRow[],
  deeds: Record<string, DeedRow>,
): PlayerDeedGroup[] {
  return players.map((player) => ({
    playerId: player.id,
    playerName: player.name,
    nodeIds: ownedDeedIds(player.id, deeds),
  }));
}