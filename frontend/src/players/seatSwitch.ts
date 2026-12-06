import type { Seat } from "../api";
import { loadSession, saveSession } from "../session";

export function saveHostSeatTokens(
  storage: Storage,
  localPlay: boolean,
  gameId: string,
  seats: Seat[] | undefined,
): void {
  if (!localPlay || !seats?.length) return;
  for (const seat of seats) {
    if (!seat.playerId || typeof seat.token !== "string") continue;
    saveSession(storage, { gameId, playerId: seat.playerId, token: seat.token });
  }
}

export async function activateSeat(
  storage: Storage,
  gameId: string,
  playerId: string,
  joinGame: (gameId: string, playerId: string) => Promise<{ token: string }>,
): Promise<string> {
  const cached = loadSession(storage, gameId, playerId);
  if (cached?.token) return cached.token;
  const joined = await joinGame(gameId, playerId);
  saveSession(storage, { gameId, playerId, token: joined.token });
  return joined.token;
}

/** Keep the game id in the URL; join links never include a seat param. */
export function syncGameInUrl(gameId: string, href = ""): string {
  const base = href || (typeof window !== "undefined" ? window.location.href : "http://local/");
  const url = new URL(base);
  if (gameId) url.searchParams.set("game", gameId);
  url.searchParams.delete("seat");
  if (typeof window !== "undefined") {
    window.history.replaceState({}, "", url);
  }
  return url.toString();
}

export function clearGameFromUrl(href = ""): string {
  const base = href || (typeof window !== "undefined" ? window.location.href : "http://local/");
  const url = new URL(base);
  url.searchParams.delete("game");
  url.searchParams.delete("seat");
  if (typeof window !== "undefined") {
    window.history.replaceState({}, "", url);
  }
  return url.toString();
}