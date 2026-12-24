import { nodeLabel } from "../board/nodeNames";
import type { GameEvent } from "../api";
import { nodesById, type GroupId } from "../board/board";
import {
  BANK_NAME,
  CURRENCY_NAME,
  FLARE_CARDS,
  FLARE_DECK_NAME,
  FUEL_DEPOT_NAME,
  FUEL_DEPOT_NAME_PLURAL,
  FUEL_UNIT_NAME,
  FUEL_UNIT_NAME_SINGULAR,
  GROUP_NAMES,
} from "../config";
import { formatNumber } from "../format";

export type { GameEvent };

export interface EventLogLabels {
  playerName: (id: string) => string;
}

export interface IndexedEvent {
  event: GameEvent;
  logIndex: number;
}

/** Completed or in-progress turn; `turn_ended` and `ai_action` are not stored here. */
interface TurnGroup {
  playerId: string;
  events: IndexedEvent[];
  complete: boolean;
  dice: number[] | null;
  summary: string;
}

export interface GroupedEventLog {
  preamble: IndexedEvent[];
  turns: TurnGroup[];
  postscript: IndexedEvent[];
}

const VISIBLE_EVENT_SKIP = new Set(["ai_action"]);

/** How many trailing turns stay expanded when older turns are collapsed. */
const EXPANDED_TURN_TAIL = 3;

function isVisibleLogEvent(
  event: GameEvent,
  events?: GameEvent[],
  index?: number,
): boolean {
  if (VISIBLE_EVENT_SKIP.has(event.kind)) return false;
  if (event.kind === "buy_offer" && events && index !== undefined) {
    for (let j = index + 1; j < events.length; j++) {
      const next = events[j];
      if (VISIBLE_EVENT_SKIP.has(next.kind)) continue;
      if (
        next.kind === "bought" &&
        next.player_id === event.player_id &&
        next.node_id === event.node_id
      ) {
        return false;
      }
      break;
    }
  }
  return true;
}

/** Deed groups whose member names don't say which planet they orbit. */
const LOG_GROUP_SUFFIXES: ReadonlySet<GroupId> = new Set([
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
]);

function spaceLabel(nodeId: string | null | undefined): string {
  if (!nodeId) return "?";
  const name = nodeLabel(nodeId);
  const group = nodesById().get(nodeId)?.deed?.group;
  return group && LOG_GROUP_SUFFIXES.has(group)
    ? `${name} (${GROUP_NAMES[group]})`
    : name;
}

function lastNodeBefore(
  events: GameEvent[],
  endIndexExclusive: number,
  playerId: string,
): string | undefined {
  for (let i = endIndexExclusive - 1; i >= 0; i--) {
    const event = events[i];
    if (!isVisibleLogEvent(event, events, i)) continue;
    if (
      event.player_id === playerId &&
      (event.kind === "moved" || event.kind === "flare_advance") &&
      event.node_id
    ) {
      return event.node_id;
    }
  }
  return undefined;
}

function diceFromEvents(events: IndexedEvent[]): number[] | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const dice = events[i].event.dice;
    if (dice && dice.length > 0) return dice;
  }
  return null;
}

function formatDice(dice: number[] | null | undefined): string {
  if (!dice || dice.length === 0) return "?";
  return dice.join(" + ");
}

function tradeSide(deeds: string[] | undefined, credits: number | undefined): string {
  const parts = (deeds ?? []).map((id) => spaceLabel(id));
  if (credits) parts.push(`${formatNumber(credits)} ${CURRENCY_NAME}`);
  return parts.length > 0 ? parts.join(", ") : `0 ${CURRENCY_NAME}`;
}

/** What a bankrupt event handed the creditor: "90 Credits, 2 deeds". */
export function holdingsSummary(event: GameEvent): string | null {
  const holdings = event.holdings;
  if (!holdings) return null;
  const parts: string[] = [];
  if (holdings.credits) parts.push(`${formatNumber(holdings.credits)} ${CURRENCY_NAME}`);
  const deedCount = holdings.deeds?.length ?? 0;
  if (deedCount) parts.push(`${formatNumber(deedCount)} ${deedCount === 1 ? "deed" : "deeds"}`);
  if (holdings.stations) {
    parts.push(
      `${formatNumber(holdings.stations)} ${holdings.stations === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL}`,
    );
  }
  return parts.length > 0 ? parts.join(", ") : "nothing";
}

function tradeTermsLine(event: GameEvent, labels: EventLogLabels): string {
  const terms = event.terms;
  if (!terms) return "";
  const opener = labels.playerName(terms.opener_id);
  const partner = labels.playerName(terms.partner_id);
  return `${opener} gives ${tradeSide(terms.give_deeds, terms.give_credits)}; ${partner} gives ${tradeSide(terms.get_deeds, terms.get_credits)}`;
}

export function groupEventsIntoTurns(
  events: GameEvent[],
  playerName: (id: string) => string,
): GroupedEventLog {
  const preamble: IndexedEvent[] = [];
  const postscript: IndexedEvent[] = [];
  const turns: TurnGroup[] = [];
  let bucket: IndexedEvent[] = [];
  let bucketPlayer: string | null = null;

  const flush = (playerId: string, complete: boolean) => {
    if (bucket.length === 0 && complete) return;
    turns.push({
      playerId,
      events: bucket,
      complete,
      dice: diceFromEvents(bucket),
      summary: summarizeTurn(bucket, playerId, playerName),
    });
    bucket = [];
  };

  for (let logIndex = 0; logIndex < events.length; logIndex++) {
    const event = events[logIndex];
    if (!isVisibleLogEvent(event, events, logIndex)) continue;

    if (event.kind === "game_over") {
      if (bucket.length > 0) {
        flush(bucketPlayer ?? bucket[0].event.player_id, true);
      }
      bucketPlayer = null;
      postscript.push({ event, logIndex });
      continue;
    }

    if (event.kind === "turn_ended") {
      flush(event.player_id, true);
      bucketPlayer = event.other_id ?? null;
      continue;
    }

    if (bucketPlayer === null && bucket.length === 0 && turns.length === 0) {
      if (event.kind === "game_started") {
        preamble.push({ event, logIndex });
        continue;
      }
      bucketPlayer = event.player_id;
    }

    if (bucketPlayer === null) bucketPlayer = event.player_id;
    bucket.push({ event, logIndex });
  }

  if (bucket.length > 0) {
    flush(bucketPlayer ?? bucket[0].event.player_id, false);
  } else if (bucketPlayer) {
    turns.push({
      playerId: bucketPlayer,
      events: [],
      complete: false,
      dice: null,
      summary: "—",
    });
  }

  return { preamble, turns, postscript };
}

/** Terse one-line summary of a single event from `subjectId`'s turn. */
export function turnEventFragment(
  event: GameEvent,
  subjectId: string,
  playerName: (id: string) => string,
): string | null {
  if (event.player_id !== subjectId && event.kind !== "game_started") return null;
  switch (event.kind) {
    case "moved":
      return `Landed on ${spaceLabel(event.node_id)}`;
    case "stayed":
      return `Stayed at ${spaceLabel(event.node_id)}`;
    case "choose_move":
      return "Choosing where to land";
    case "flare_advance_choice":
      return "Choosing where to advance";
    case "solar_flare":
      return "Rolled doubles";
    case "space_bar":
      return "Drew a flare instead of rolling";
    case "rent_paid":
      return `Paid ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME} rent`;
    case "bought":
      return `Bought ${spaceLabel(event.node_id)}`;
    case "takeover":
      return `Took ${spaceLabel(event.node_id)} from ${playerName(event.other_id ?? "?")}`;
    case "refueled":
      return `Refueled (${formatNumber(event.amount ?? 0)} ${FUEL_UNIT_NAME})`;
    case "placed_station":
      return `Placed a ${FUEL_DEPOT_NAME} at ${spaceLabel(event.node_id)}`;
    case "debt":
      return `Owes ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "bankrupt":
      return "Declared bankruptcy";
    case "eliminated":
      return "Eliminated";
    case "camp_warning":
      return `Camping at ${spaceLabel(event.node_id)}; ${formatNumber(event.amount ?? 0)} ${event.amount === 1 ? "turn" : "turns"} left to move`;
    case "stranded":
      return `Stranded at ${spaceLabel(event.node_id)}`;
    case "game_started":
      return "Game started";
    case "trade_offered":
      return "Offered a trade";
    case "trade_countered":
      return `Countered a trade (${event.detail ?? "?"} of 2)`;
    case "trade_completed":
      return "Completed a trade";
    case "trade_declined":
      return "Declined a trade";
    default:
      return null;
  }
}

export function summarizeTurn(
  events: IndexedEvent[],
  playerId: string,
  playerName: (id: string) => string,
): string {
  const parts = events
    .map(({ event }) => turnEventFragment(event, playerId, playerName))
    .filter((part): part is string => part !== null);

  if (parts.length === 0) return "—";
  return parts.join("; ");
}

function formatDetail(detail: string | null | undefined): string {
  return detail === null || detail === undefined
    ? "?"
    : formatNumber(Number(detail));
}

export function describeEvent(
  event: GameEvent,
  labels: EventLogLabels,
  allEvents: GameEvent[],
  eventIndex: number,
): string {
  const who = labels.playerName(event.player_id);
  const previousNode = lastNodeBefore(allEvents, eventIndex, event.player_id);

  switch (event.kind) {
    case "game_started":
      return "Game started";
    case "moved": {
      const fuel =
        event.amount === null || event.amount === undefined || event.amount === 0
          ? ""
          : `; spent ${formatNumber(event.amount)} ${event.amount === 1 ? FUEL_UNIT_NAME_SINGULAR : FUEL_UNIT_NAME}`;
      return `${who} rolled ${formatDice(event.dice)}; moved to ${spaceLabel(event.node_id)}${fuel}`;
    }
    case "choose_move":
      return `${who} rolled ${formatDice(event.dice)}; choose a landing`;
    case "flare_advance_choice": {
      const cardTitle = event.detail ? FLARE_CARDS[event.detail]?.title : undefined;
      return `${who} is choosing where to advance${cardTitle ? ` (${cardTitle})` : ""}`;
    }
    case "stayed": {
      const reason = event.detail ? ` (${event.detail.replaceAll("_", " ")})` : "";
      return `${who} rolled ${formatDice(event.dice)}; stayed at ${spaceLabel(event.node_id)}${reason}`;
    }
    case "solar_flare":
      return `${who} rolled doubles ${formatDice(event.dice)} at ${spaceLabel(event.node_id)}`;
    case "space_bar":
      return `${who} skipped rolling at ${spaceLabel(event.node_id)}`;
    case "stranded":
      return `${who} is stranded at ${spaceLabel(event.node_id)} with ${formatNumber(event.amount ?? 0)} fuel`;
    case "flare_drawn": {
      const cardTitle = event.detail ? FLARE_CARDS[event.detail]?.title : undefined;
      return `${who} drew ${FLARE_DECK_NAME}: ${cardTitle ?? event.node_id ?? event.detail ?? "unknown card"}`;
    }
    case "flare_advance": {
      const destination = spaceLabel(event.node_id);
      const stayed = previousNode === event.node_id ? "; already there" : "";
      return `${who} advanced to ${destination}${stayed}; cost ${formatNumber(event.amount ?? 0)} ${FUEL_UNIT_NAME}`;
    }
    case "flare_discover":
      return `${who} discovered ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "flare_meteor":
      return event.detail === "insufficient_fuel"
        ? `${who} could not pay the meteor's fuel cost`
        : `${who} weathered a meteor; cost ${formatNumber(event.amount ?? 0)} ${FUEL_UNIT_NAME}`;
    case "flare_fuel_short":
      return `${who} could not pay the ${FLARE_DECK_NAME}'s ${formatNumber(event.amount ?? 0)}-pellet cost`;
    case "flare_lost_deed":
      return `${who} returned ${spaceLabel(event.node_id)} to ${BANK_NAME}`;
    case "flare_won_deed":
      return `${who} claimed ${spaceLabel(event.node_id)} from ${BANK_NAME}`;
    case "flare_stole_deed":
      return `${who} took ${spaceLabel(event.node_id)} from ${labels.playerName(event.other_id ?? "?")}`;
    case "flare_no_effect":
      return `${who}'s ${FLARE_DECK_NAME} had no effect`;
    case "flare_multiplier_stay":
      return `${who} rolled flare × move ${formatDice(event.dice)}; could not move`;
    case "flare_multiplier_choice":
      return `${who} rolled flare × move ${formatDice(event.dice)}; choose a landing`;
    case "rent_paid":
      return `${who} paid ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME} rent to ${labels.playerName(event.other_id ?? "?")} at ${spaceLabel(event.node_id)}`;
    case "debt":
      return `${who} owes ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME} to ${labels.playerName(event.other_id ?? "?")} for ${spaceLabel(event.node_id)}`;
    case "debt_paid":
      return `${who} settled a debt of ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "bankrupt": {
      const creditor = labels.playerName(event.other_id ?? "?");
      const received = holdingsSummary(event);
      const handoff = received ? `${creditor} received ${received}` : `holdings went to ${creditor}`;
      return `${who} declared bankruptcy; ${handoff} (debt ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME} at ${spaceLabel(event.node_id)})`;
    }
    case "refueled": {
      const pellets = `${formatNumber(event.amount ?? 0)} ${event.amount === 1 ? FUEL_UNIT_NAME_SINGULAR : FUEL_UNIT_NAME}`;
      if (event.detail === "0") {
        return `${who} refueled ${pellets} at ${spaceLabel(event.node_id)}`;
      }
      const seller =
        event.other_id && event.other_id !== event.player_id
          ? ` from ${labels.playerName(event.other_id)}`
          : "";
      return `${who} bought ${pellets}${seller} at ${spaceLabel(event.node_id)} for ${formatDetail(event.detail)} ${CURRENCY_NAME}`;
    }
    case "bought_stations":
      return `${who} bought ${formatNumber(event.amount ?? 0)} ${event.amount === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL} from ${BANK_NAME} at ${spaceLabel(event.node_id)}`;
    case "placed_station":
      return `${who} placed a ${FUEL_DEPOT_NAME} on ${spaceLabel(event.node_id)}`;
    case "sold_tokens":
      return `${who} sold ${formatNumber(event.amount ?? 0)} ${event.amount === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL} to ${BANK_NAME} for ${formatDetail(event.detail)} ${CURRENCY_NAME}`;
    case "sold_deed":
      return `${who} sold ${spaceLabel(event.node_id)} to ${BANK_NAME} for ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "bought":
      return `${who} bought ${spaceLabel(event.node_id)} from ${BANK_NAME} for ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "declined_buy":
      return `${who} declined to buy ${spaceLabel(event.node_id)} (${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME})`;
    case "takeover":
      return `${who} took ${spaceLabel(event.node_id)} from ${labels.playerName(event.other_id ?? "?")} for ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "declined_takeover":
      return `${who} declined takeover of ${spaceLabel(event.node_id)} from ${labels.playerName(event.other_id ?? "?")}`;
    case "takeover_offer":
      return `${who} may take ${spaceLabel(event.node_id)} from ${labels.playerName(event.other_id ?? "?")} for ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME} instead of rent`;
    case "buy_offer":
      return `${who} may buy ${spaceLabel(event.node_id)} from ${BANK_NAME} for ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "passed_earth":
      return `${who} passed ${spaceLabel("Earth")} and collected ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "landed_earth":
      return `${who} landed on ${spaceLabel("Earth")} and collected ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME}`;
    case "station_bonus":
      if (event.detail === "free_station") {
        return `${who} received ${formatNumber(event.amount ?? 0)} free ${event.amount === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL} at ${spaceLabel(event.node_id)}`;
      }
      return `${who} collected ${formatNumber(event.amount ?? 0)} ${CURRENCY_NAME} at ${spaceLabel(event.node_id)}`;
    case "station_unavailable":
      return `${who} could not claim ${formatNumber(event.amount ?? 0)} free ${event.amount === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL} at ${spaceLabel(event.node_id)} — supply empty`;
    case "camp_warning":
      return `${who} is camping at ${spaceLabel(event.node_id)}; ${formatNumber(event.amount ?? 0)} ${event.amount === 1 ? "turn" : "turns"} left to move`;
    case "eliminated":
      return `${who} was eliminated (${(event.detail ?? "out").replaceAll("_", " ")})`;
    case "renamed":
      return event.detail
        ? `${event.detail} is now known as ${who}`
        : `${who} changed their name`;
    case "joined":
      return `${who} joined`;
    case "seat_reclaimed":
      return `${who}'s seat was claimed again from another device`;
    case "trade_offered":
      return `${who} offered ${labels.playerName(event.other_id ?? "?")} a trade (${tradeTermsLine(event, labels)})`;
    case "trade_countered":
      return `${who} countered (${event.detail ?? "?"} of 2) with ${labels.playerName(event.other_id ?? "?")} (${tradeTermsLine(event, labels)})`;
    case "trade_completed":
      return `${who} completed a trade with ${labels.playerName(event.other_id ?? "?")} (${tradeTermsLine(event, labels)})`;
    case "trade_declined":
      return `${who} declined the trade with ${labels.playerName(event.other_id ?? "?")}`;
    case "game_over":
      return `${labels.playerName(event.player_id)} wins`;
    case "turn_ended":
      return `Turn → ${labels.playerName(event.other_id ?? "?")}`;
    default:
      return `${who}: ${event.kind}`;
  }
}

export function turnShouldStartExpanded(
  turnIndex: number,
  turnCount: number,
  complete: boolean,
): boolean {
  if (!complete) return true;
  return turnIndex >= turnCount - EXPANDED_TURN_TAIL;
}