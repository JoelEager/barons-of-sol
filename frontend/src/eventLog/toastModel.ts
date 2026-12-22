import { nodeLabel } from "../board/nodeNames";
import {
  CURRENCY_NAME,
  FLARE_DECK_NAME,
  FUEL_DEPOT_NAME,
  FUEL_DEPOT_NAME_PLURAL,
  FUEL_UNIT_NAME,
  FUEL_UNIT_NAME_SINGULAR,
} from "../config";
import { holdingsSummary, turnEventFragment, type GameEvent } from "./eventLogModel";

type ToastTone = "positive" | "negative" | "neutral";

export interface ToastEntry {
  id: string;
  tone: ToastTone;
  text: string;
}

export interface ToastLabels {
  playerName: (id: string) => string;
}

/** Events where `other_id` is the viewer: things done to them on someone else's turn. */
const RECEIPT_KINDS = new Set([
  "rent_paid",
  "debt_paid",
  "refueled",
  "debt",
  "takeover",
  "flare_stole_deed",
  "bankrupt",
  "trade_offered",
  "trade_countered",
  "trade_completed",
  "trade_declined",
]);

/** Automatic consequences of the viewer's own roll; deliberate actions are excluded. */
const CONSEQUENCE_KINDS = new Set([
  "rent_paid",
  "debt_paid",
  "station_bonus",
  "station_unavailable",
  "passed_earth",
  "landed_earth",
  "bankrupt",
  "eliminated",
  "camp_warning",
]);

/**
 * Toast entries become visible after the viewer's last `turn_ended` and stay
 * until their next roll, or appear after that roll and clear at `turn_ended`.
 * Both lifetimes share one boundary: the latest event that is the viewer's
 * `turn_ended` or a dice-bearing event of theirs. A `camp_warning` is logged
 * right before the viewer's `turn_ended`, so the boundary reaches back one
 * event to keep it up until they roll again.
 */
function toastWindowStart(events: GameEvent[], playerId: string): number {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.player_id !== playerId) continue;
    if (event.kind === "turn_ended") {
      const prior = index > 0 ? events[index - 1] : undefined;
      return prior?.kind === "camp_warning" && prior.player_id === playerId
        ? index - 1
        : index + 1;
    }
    if (event.dice && event.dice.length > 0) return index + 1;
  }
  return 0;
}

function receiptFragment(
  event: GameEvent,
  labels: ToastLabels,
): Pick<ToastEntry, "tone" | "text"> | null {
  const actor = labels.playerName(event.player_id);
  const node = nodeLabel(event.node_id ?? "?");
  const amount = event.amount ?? 0;
  switch (event.kind) {
    case "rent_paid":
      return { tone: "positive", text: `${actor} paid you ${amount} ${CURRENCY_NAME} rent at ${node}` };
    case "debt_paid":
      return { tone: "positive", text: `${actor} settled a ${amount} ${CURRENCY_NAME} debt to you` };
    case "refueled":
      return {
        tone: "positive",
        text: `${actor} bought ${amount} ${amount === 1 ? FUEL_UNIT_NAME_SINGULAR : FUEL_UNIT_NAME} at your ${node} for ${event.detail ?? "?"} ${CURRENCY_NAME}`,
      };
    case "debt":
      return { tone: "neutral", text: `${actor} owes you ${amount} ${CURRENCY_NAME} for ${node}` };
    case "takeover":
      return { tone: "negative", text: `${actor} seized ${node} from you for ${amount} ${CURRENCY_NAME}` };
    case "flare_stole_deed":
      return { tone: "negative", text: `${actor} took ${node} from you (${FLARE_DECK_NAME})` };
    case "bankrupt":
      return {
        tone: "positive",
        text: `${actor} went bankrupt; you received ${holdingsSummary(event) ?? "the holdings"}`,
      };
    case "trade_offered":
      return { tone: "neutral", text: `${actor} offered you a trade (${tradeToast(event)})` };
    case "trade_countered":
      return { tone: "neutral", text: `${actor} countered the trade (${tradeToast(event)})` };
    case "trade_completed":
      return { tone: "positive", text: `${actor} completed a trade with you (${tradeToast(event)})` };
    case "trade_declined":
      return { tone: "negative", text: `${actor} declined the trade` };
    default:
      return null;
  }
}

function tradeToast(event: GameEvent): string {
  const terms = event.terms;
  if (!terms) return "";
  const give = (terms.give_deeds ?? []).map((id) => nodeLabel(id));
  if (terms.give_credits) give.push(`${terms.give_credits} ${CURRENCY_NAME}`);
  const get = (terms.get_deeds ?? []).map((id) => nodeLabel(id));
  if (terms.get_credits) get.push(`${terms.get_credits} ${CURRENCY_NAME}`);
  return `${give.join(", ") || `0 ${CURRENCY_NAME}`} for ${get.join(", ") || `0 ${CURRENCY_NAME}`}`;
}

function consequenceFragment(
  event: GameEvent,
  playerId: string,
  labels: ToastLabels,
): Pick<ToastEntry, "tone" | "text"> | null {
  const amount = event.amount ?? 0;
  const node = nodeLabel(event.node_id ?? "?");
  switch (event.kind) {
    case "debt_paid":
      return { tone: "neutral", text: `Settled a ${amount} ${CURRENCY_NAME} debt` };
    case "station_bonus":
      return event.detail === "free_station"
        ? {
            tone: "positive",
            text: `Received ${amount} free ${amount === 1 ? FUEL_DEPOT_NAME : FUEL_DEPOT_NAME_PLURAL} at ${node}`,
          }
        : { tone: "positive", text: `Collected ${amount} ${CURRENCY_NAME} at ${node}` };
    case "station_unavailable":
      return { tone: "negative", text: `No free ${FUEL_DEPOT_NAME} at ${node}; supply empty` };
    case "passed_earth":
      return { tone: "positive", text: `Collected ${amount} ${CURRENCY_NAME} passing ${nodeLabel("Earth")}` };
    case "landed_earth":
      return { tone: "positive", text: `Collected ${amount} ${CURRENCY_NAME} landing on ${nodeLabel("Earth")}` };
    case "rent_paid":
      return { tone: "negative", text: turnEventFragment(event, playerId, labels.playerName) ?? `Paid ${amount} ${CURRENCY_NAME} rent` };
    case "bankrupt": {
      const received = holdingsSummary(event);
      const handoff = event.other_id
        ? `; ${labels.playerName(event.other_id)} received ${received ?? "the holdings"}`
        : "";
      return { tone: "negative", text: `Declared bankruptcy${handoff}` };
    }
    case "camp_warning":
    case "eliminated": {
      const fragment = turnEventFragment(event, playerId, labels.playerName);
      return fragment ? { tone: "negative", text: fragment } : null;
    }
    default:
      return null;
  }
}

export function toastEntries(
  events: GameEvent[],
  playerId: string,
  labels: ToastLabels,
): ToastEntry[] {
  if (!playerId) return [];
  const entries: ToastEntry[] = [];
  for (let index = toastWindowStart(events, playerId); index < events.length; index++) {
    const event = events[index];
    let fragment: Pick<ToastEntry, "tone" | "text"> | null = null;
    if (event.other_id === playerId && event.player_id !== playerId && RECEIPT_KINDS.has(event.kind)) {
      fragment = receiptFragment(event, labels);
    } else if (event.player_id === playerId && CONSEQUENCE_KINDS.has(event.kind)) {
      fragment = consequenceFragment(event, playerId, labels);
    }
    if (fragment) entries.push({ id: `${index}-${event.kind}`, ...fragment });
  }
  return entries;
}
