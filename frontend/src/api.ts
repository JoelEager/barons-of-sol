import type { Pending, Phase } from "./pending";

export type { Pending, Phase } from "./pending";

export interface Seat {
  playerId: string;
  token: string;
}

export interface GameSnapshot {
  gameId: string;
  version: number;
  /** Server-set row TTL, epoch seconds; absent on rows predating TTL. */
  expiresAt?: number | null;
  state: PublicState;
  seats?: Seat[];
}

export interface TradeEventTerms {
  opener_id: string;
  partner_id: string;
  give_deeds: string[];
  give_credits: number;
  get_deeds: string[];
  get_credits: number;
}

export interface EventHoldings {
  credits: number;
  deeds: string[];
  stations: number;
}

export interface GameEvent {
  kind: string;
  player_id: string;
  node_id?: string | null;
  amount?: number | null;
  other_id?: string | null;
  dice?: number[] | null;
  detail?: string | null;
  /** Route flown by the server, origin and destination included. */
  path?: string[] | null;
  /** Opener's give/get on trade events. */
  terms?: TradeEventTerms | null;
  /** Bankrupt events: what the creditor received. */
  holdings?: EventHoldings | null;
}

export interface PublicState {
  phase: Phase;
  currentPlayerId: string;
  /** Seat that may act. During a trade this can be the off-turn partner. */
  actingPlayerId?: string;
  /** Recipient id → declines by the turn owner this turn. */
  trade_declines?: Record<string, number>;
  players: PlayerRow[];
  deeds: Record<string, DeedRow>;
  pending?: Pending | null;
  last_roll?: number[] | null;
  /** Remaining Solar Flare draw pile; order is server-only. */
  deck_count?: number;
  log?: GameEvent[];
  station_supply?: number;
}

export interface PlayerRow {
  id: string;
  name: string;
  node_id: string;
  credits: number;
  fuel: number;
  unplaced_stations: number;
  eliminated: boolean;
  is_ai?: boolean;
  is_hotseat?: boolean;
  camp_node_id?: string;
  camp_turns?: number;
}

export interface DeedRow {
  owner_id: string | null;
  has_station: boolean;
}

async function parseJson(res: Response) {
  const body = await res.json();
  if (!res.ok) {
    const message = typeof body.error === "string" ? body.error : res.statusText;
    throw new Error(message);
  }
  return body;
}

async function postJson(url: string, body: unknown, extraHeaders: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  return parseJson(res);
}

/** Local-stage-only game creation cheats, ignored by the deployed API. */
export interface CreateGameExtras {
  flareDeck?: string[];
  firstPlayer?: string;
  devState?: Record<string, unknown>;
}

export async function createGame(
  players: string[],
  names?: Record<string, string>,
  aiPlayers: string[] = [],
  hotseatPlayers: string[] = [],
  extras: CreateGameExtras = {},
): Promise<GameSnapshot> {
  return postJson("/api/games", { players, names, aiPlayers, hotseatPlayers, ...extras });
}

/** Dev-server-only route; the deployed API returns 404 for it. */
export async function seedGame(gameId: string, baseUrl: string): Promise<GameSnapshot> {
  return postJson("/api/dev/seed", { gameId, baseUrl });
}

export async function joinGame(gameId: string, playerId: string): Promise<{ token: string; version: number; expiresAt?: number | null }> {
  return postJson(`/api/games/${encodeURIComponent(gameId)}/join`, { playerId });
}

export interface ApiConfig {
  stage: string;
  devTools: boolean;
}

export async function fetchConfig(): Promise<ApiConfig> {
  const res = await fetch("/api/config");
  const body = await parseJson(res);
  return {
    stage: body.stage,
    devTools: Boolean(body.devTools),
  };
}

export async function fetchGame(gameId: string): Promise<GameSnapshot> {
  const res = await fetch(`/api/games/${encodeURIComponent(gameId)}`);
  const body = await parseJson(res);
  return { gameId, ...body };
}

export async function sendAction(
  gameId: string,
  token: string,
  version: number,
  action: string,
  args?: Record<string, unknown>,
  playerId?: string,
): Promise<GameSnapshot> {
  const body = await postJson(
    `/api/games/${encodeURIComponent(gameId)}/actions`,
    { version, action, args: args ?? {}, playerId },
    { "x-player-token": token },
  );
  return { gameId, ...body };
}