import type { Pending, PlayerRow, PublicState } from "../api";
import type { HowToSectionId } from "../howto/howToSections";
import { FUEL_DEPOT_NAME } from "../config";
import {
  canBuyDeed,
  canBuyStationTokens,
  canRefuel,
  canRoll,
  canSellDeed,
  canSellTokens,
  canTakeover,
  placeStationTargets,
  type Affordance,
} from "./actions";

export interface ActionHelpLine {
  reason: string;
  rule?: HowToSectionId;
}

function failed(rule: Affordance): ActionHelpLine | null {
  if (rule.ok) return null;
  return { reason: rule.reason, rule: rule.rule };
}

const RULE_PRIORITY: HowToSectionId[] = [
  "losing",
  "advanced",
  "turn",
  "solar-flare",
];

function pickMostRelevant(candidates: ActionHelpLine[]): ActionHelpLine | null {
  if (candidates.length === 0) return null;
  for (const id of RULE_PRIORITY) {
    const match = candidates.find((row) => row.rule === id);
    if (match) return match;
  }
  return candidates[0];
}

export interface ActionHelpContext {
  phase: string;
  pending: Pending | null;
  me: PlayerRow | null;
  myTurn: boolean;
  hasToken: boolean;
  deeds: PublicState["deeds"];
  stationSupply: number;
}

export function primaryActionHelp(ctx: ActionHelpContext): ActionHelpLine | null {
  const { phase, pending, me, myTurn, hasToken, deeds, stationSupply } = ctx;
  if (!me) return null;

  const candidates: ActionHelpLine[] = [];

  if (phase === "stranded") {
    return {
      reason: "Ship stranded — you cannot depart without enough fuel.",
      rule: "losing",
    };
  }

  if (phase === "debt") {
    const sellTokens = canSellTokens(phase, me);
    const sellDeed = canSellDeed(phase, me);
    const sellTokensFail = failed(sellTokens);
    const sellDeedFail = failed(sellDeed);
    if (sellTokensFail) candidates.push(sellTokensFail);
    if (sellDeedFail) candidates.push(sellDeedFail);
    return pickMostRelevant(candidates);
  }

  if (phase === "takeover" && pending?.kind === "takeover") {
    const takeover = canTakeover(me.credits, pending.price);
    const takeoverFail = failed(takeover);
    if (takeoverFail) {
      candidates.push({ ...takeoverFail, rule: takeoverFail.rule ?? "advanced" });
    }
    return pickMostRelevant(candidates);
  }

  if (phase === "buy" && pending?.kind === "buy") {
    const buyDeed = canBuyDeed(me.credits, pending.price);
    const buyFail = failed(buyDeed);
    if (buyFail) candidates.push(buyFail);
    return pickMostRelevant(candidates);
  }

  if (phase === "pre_roll" || phase === "post_roll") {
    if (myTurn) {
      const roll = canRoll(phase, me, deeds, { myTurn, hasToken });
      const rollFail = failed(roll);
      if (rollFail) candidates.push(rollFail);

      const buyTokens = canBuyStationTokens(me, stationSupply);
      const buyTokensFail = failed(buyTokens);
      if (buyTokensFail) candidates.push(buyTokensFail);

      if (me.unplaced_stations > 0) {
        const sellTokens = canSellTokens(phase, me);
        const sellTokensFail = failed(sellTokens);
        if (sellTokensFail) candidates.push(sellTokensFail);

        if (placeStationTargets(me.id, deeds).length === 0) {
          candidates.push({
            reason: `No owned bodies without a ${FUEL_DEPOT_NAME}.`,
            rule: "turn",
          });
        }
      }
    }
    return pickMostRelevant(candidates);
  }

  return pickMostRelevant(candidates);
}