export interface Seat {
  playerId: string;
  token: string;
}

export interface GameSnapshot {
  gameId: string;
  version: number;
  state: PublicState;
  seats?: Seat[];
}

export interface PublicState {
  phase: string;
  currentPlayerId: string;
  players: PlayerRow[];
  deeds: Record<string, DeedRow>;
  pending?: Pending;
  last_roll?: number[] | null;
  deck?: string[];
}

export interface PlayerRow {
  id: string;
  name: string;
  node_id: string;
  credits: number;
  fuel: number;
  unplaced_stations: number;
  eliminated: boolean;
}

export interface DeedRow {
  owner_id: string | null;
  has_station: boolean;
}

export type Pending = Record<string, unknown> & { kind: string };

async function parseJson(res: Response) {
  const body = await res.json();
  if (!res.ok) {
    const message = typeof body.error === "string" ? body.error : res.statusText;
    throw new Error(message);
  }
  return body;
}

export async function createGame(players: string[], names?: Record<string, string>): Promise<GameSnapshot> {
  const res = await fetch("/api/games", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ players, names }),
  });
  return parseJson(res);
}

export async function joinGame(gameId: string, playerId: string): Promise<{ token: string; version: number }> {
  const res = await fetch(`/api/games/${encodeURIComponent(gameId)}/join`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ playerId }),
  });
  return parseJson(res);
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
): Promise<GameSnapshot> {
  const res = await fetch(`/api/games/${encodeURIComponent(gameId)}/actions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-player-token": token,
    },
    body: JSON.stringify({ version, action, args: args ?? {} }),
  });
  const body = await parseJson(res);
  return { gameId, ...body };
}