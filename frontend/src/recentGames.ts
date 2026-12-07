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
  },
  now = Date.now(),
): RecentGame[] {
  const games = loadRecentGames(storage, now).filter(
    (game) => game.gameId !== entry.gameId,
  );
  if (entry.expiresAt > now) {
    games.unshift({
      gameId: entry.gameId,
      playerId: entry.playerId,
      playerName: entry.playerName,
      token: entry.token,
      lastPlayedAt: now,
      expiresAt: entry.expiresAt,
    });
  }
  const trimmed = games.slice(0, RECENT_GAMES_MAX);
  writeRecentGames(storage, trimmed);
  return trimmed;
}

export function describeLastPlayed(lastPlayedAt: number, now = Date.now()): string {
  const days = Math.floor((now - lastPlayedAt) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks} ${weeks === 1 ? "week" : "weeks"} ago`;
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
