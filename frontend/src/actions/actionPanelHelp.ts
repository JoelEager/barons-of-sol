import type { Pending, Phase, PlayerRow, PublicState } from "../api";
import type { HowToSectionId } from "../howto/howToSections";
import {
  canBuyDeed,
  canBuyStationTokens,
  canEndTurn,
  canRefuel,
  canRoll,
  canSellDeed,
  canSellTokens,
  canTakeover,
  type Affordance,
  type AffordanceCause,
} from "./actions";

export interface ActionHelpLine {
  reason: string;
  rule?: HowToSectionId;
}

interface HelpCandidate extends ActionHelpLine {
  cause?: AffordanceCause;
}

function failed(rule: Affordance): HelpCandidate | null {
  if (rule.ok) return null;
  return { reason: rule.reason, rule: rule.rule, cause: rule.cause };
}

const RULE_PRIORITY: HowToSectionId[] = [
  "losing",
  "advanced",
  "turn",
  "locations",
  "solar-flare",
];

/** Blocking causes stand alone; two or more location-locked actions collapse to a generic hint. */
function summarize(candidates: HelpCandidate[]): ActionHelpLine | null {
  const blocking = candidates.find((row) => row.cause === "blocking");
  if (blocking) return blocking;
  const location = candidates.filter((row) => row.cause === "location");
  const parts = candidates
    .filter((row) => row.cause !== "location")
    .map((row) => row.reason);
  if (location.length >= 2) parts.push("Some actions are location specific.");
  else parts.push(...location.map((row) => row.reason));
  const reasons = [...new Set(parts)];
  if (reasons.length === 0) return null;
  return {
    reason: reasons.join(" · "),
    rule: pickMostRelevant(candidates)?.rule ?? (location.length >= 2 ? "locations" : undefined),
  };
}

function pickMostRelevant(candidates: ActionHelpLine[]): ActionHelpLine | null {
  if (candidates.length === 0) return null;
  for (const id of RULE_PRIORITY) {
    const match = candidates.find((row) => row.rule === id);
    if (match) return match;
  }
  return candidates[0];
}

export interface ActionHelpContext {
  phase: Phase;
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

  const candidates: HelpCandidate[] = [];

  if (phase === "trade_offer") {
    return {
      reason: "Accept, decline, or counter with new terms.",
      rule: "trading",
    };
  }

  if (phase === "stranded") {
    return {
      reason: "Ship stranded due to low fuel.",
      rule: "losing",
    };
  }

  if (phase === "debt") {
    const sellTokens = canSellTokens(phase, me);
    const sellDeed = canSellDeed(phase);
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
      const primary =
        phase === "pre_roll"
          ? canRoll(phase, me, deeds, hasToken)
          : canEndTurn(phase, hasToken);
      const primaryFail = failed(primary);
      if (primaryFail) candidates.push(primaryFail);

      const refuelFail = failed(canRefuel(me, deeds));
      if (refuelFail) candidates.push(refuelFail);

      const buyTokensFail = failed(canBuyStationTokens(me, stationSupply));
      if (buyTokensFail) candidates.push(buyTokensFail);
    }
    return summarize(candidates);
  }

  return pickMostRelevant(candidates);
}