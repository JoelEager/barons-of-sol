import { LAST_SEAT_KEY } from "../config";
import { loadRecentGames, type RecentGame } from "../recentGames";
import { clearSession, loadSession, saveSession } from "../session";
import { isSpectator } from "./spectator";

export interface LastSeat {
  gameId: string;
  playerId: string;
}

export function loadLastSeat(storage: Storage): LastSeat | null {
  const saved = JSON.parse(storage.getItem(LAST_SEAT_KEY) ?? "null") as LastSeat | null;
  if (!saved?.gameId || !saved?.playerId) return null;
  return { gameId: saved.gameId, playerId: saved.playerId };
}

export function saveLastSeat(storage: Storage, seat: LastSeat): void {
  storage.setItem(LAST_SEAT_KEY, JSON.stringify({ gameId: seat.gameId, playerId: seat.playerId }));
}

export function clearLastSeat(storage: Storage): void {
  storage.removeItem(LAST_SEAT_KEY);
}

export interface RestoredPlaySession {
  gameId: string;
  playerId: string;
  token: string;
  recentGames: RecentGame[];
}

/** Last seat, its token, and the recent-games list, or blanks when storage is blocked. */
export function restorePlaySession(storage: Storage): RestoredPlaySession {
  let gameId = "";
  let playerId = "";
  let recentGames: RecentGame[] = [];
  try {
    const saved = loadLastSeat(storage);
    if (saved) {
      gameId = saved.gameId;
      playerId = saved.playerId;
    }
    recentGames = loadRecentGames(storage);
  } catch {
    // The lobby can still be reset when browser storage is blocked.
  }
  const token =
    gameId && playerId && !isSpectator(playerId)
      ? (loadSession(storage, gameId, playerId)?.token ?? "")
      : "";
  return { gameId, playerId, token, recentGames };
}

/** Remember the seat the player is using. Spectators and token-less seats skip the token store. */
export function persistPlaySession(
  storage: Storage,
  session: { gameId: string; playerId: string; token: string },
): void {
  try {
    saveLastSeat(storage, { gameId: session.gameId, playerId: session.playerId });
    if (isSpectator(session.playerId) || !session.token) return;
    saveSession(storage, session);
  } catch {
    // The in-memory credentials still work when browser storage is blocked.
  }
}

/** Drop the seat token and last-seat pointer, then return the remaining recent games. */
export function forgetPlaySession(
  storage: Storage,
  gameId: string,
  playerId: string,
): RecentGame[] {
  clearSession(storage, gameId, playerId);
  try {
    clearLastSeat(storage);
  } catch {
    // The lobby can still be reset when browser storage is blocked.
  }
  return loadRecentGames(storage);
}
