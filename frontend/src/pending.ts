/** Turn phases, matching `backend/turn/model.py`. */
export const PHASES = [
  "pre_roll",
  "choose_move",
  "buy",
  "takeover",
  "post_roll",
  "solar_flare",
  "flare_multiplier",
  "choose_flare_deed",
  "debt",
  "trade_offer",
  "stranded",
  "game_over",
] as const;

export type Phase = (typeof PHASES)[number];

export function isPhase(value: string): value is Phase {
  return (PHASES as readonly string[]).includes(value);
}

export interface ChooseMovePending {
  kind: "choose_move";
  destinations: string[];
  card_id?: string | null;
}

export interface BuyPending {
  kind: "buy";
  node_id: string;
  price: number;
}

export interface TakeoverPending {
  kind: "takeover";
  node_id: string;
  price: number;
  owner_id: string;
}

export interface SolarFlarePending {
  kind: "solar_flare";
  card_id: string;
}

export interface FlareMultiplierPending {
  kind: "flare_multiplier";
  card_id: string;
  multiplier: number;
  fuel_cost: number;
}

export interface ChooseFlareDeedPending {
  kind: "choose_flare_deed";
  card_id: string;
}

export interface DebtPending {
  kind: "debt";
  debtor_id: string;
  creditor_id: string;
  amount: number;
  node_id: string;
}

export interface StrandedPending {
  kind: "stranded";
  player_id: string;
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
  ai_countered?: boolean;
  prior_phase?: string;
  prior_pending?: Pending | null;
}

export type Pending =
  | ChooseMovePending
  | BuyPending
  | TakeoverPending
  | SolarFlarePending
  | FlareMultiplierPending
  | ChooseFlareDeedPending
  | DebtPending
  | StrandedPending
  | TradeOfferPending;

export function cardIdOf(pending: Pending | null | undefined): string | undefined {
  if (!pending) return undefined;
  if (
    pending.kind === "choose_move" ||
    pending.kind === "solar_flare" ||
    pending.kind === "flare_multiplier" ||
    pending.kind === "choose_flare_deed"
  ) {
    return pending.card_id ?? undefined;
  }
  return undefined;
}
