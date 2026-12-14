import { RECENT_GAMES_KEY } from "./config";

export interface RecentGame {
  gameId: string;
  playerId: string;
  playerName?: string;
  token: string;
  lastPlayedAt: number;
  /** Server-provided row expiry (the DynamoDB TTL value), millisecond epoch. */
  expiresAt: number;
}

export const RECENT_GAMES_MAX = 5;

export function loadRecentGames(storage: Storage, now = Date.now()): RecentGame[] {
  try {
    const parsed = JSON.parse(storage.getItem(RECENT_GAMES_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const games = (parsed as unknown[])
      .filter(isRecentGame)
      .filter((game) => {
        if (game.expiresAt <= now || seen.has(game.gameId)) return false;
        seen.add(game.gameId);
        return true;
      })
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, RECENT_GAMES_MAX);
    if (games.length !== parsed.length) writeRecentGames(storage, games);
    return games;
  } catch {
    return [];
  }
}

export function recordRecentGame(
  storage: Storage,
  entry: {
    gameId: string;
    playerId: string;
    playerName?: string;
    token: string;
    expiresAt: number;
    played?: boolean;
  },
  now = Date.now(),
): RecentGame[] {
  const stored = loadRecentGames(storage, now);
  const previous = stored.find((game) => game.gameId === entry.gameId);
  const games = stored.filter((game) => game.gameId !== entry.gameId);
  if (entry.expiresAt > now) {
    games.unshift({
      gameId: entry.gameId,
      playerId: entry.playerId,
      playerName: entry.playerName,
      token: entry.token,
      lastPlayedAt:
        entry.played || !previous ? now : previous.lastPlayedAt,
      expiresAt: entry.expiresAt,
    });
  }
  const trimmed = games.slice(0, RECENT_GAMES_MAX);
  writeRecentGames(storage, trimmed);
  return trimmed;
}

export function describeLastPlayed(lastPlayedAt: number, now = Date.now()): string {
  const hours = Math.floor((now - lastPlayedAt) / 3_600_000);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function isRecentGame(value: unknown): value is RecentGame {
  const game = value as Partial<RecentGame>;
  return Boolean(
    game &&
      typeof game.gameId === "string" &&
      typeof game.playerId === "string" &&
      typeof game.token === "string" &&
      typeof game.lastPlayedAt === "number" &&
      typeof game.expiresAt === "number",
  );
}

function writeRecentGames(storage: Storage, games: RecentGame[]): void {
  try {
    storage.setItem(RECENT_GAMES_KEY, JSON.stringify(games));
  } catch {
    // A blocked or full storage area should not stop play in this tab.
  }
}
