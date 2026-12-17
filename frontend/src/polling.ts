import type { GameSnapshot } from "./api";
import { findPlayer } from "./players/playerRows";

export function shouldReplaceSnapshot(
  current: Pick<GameSnapshot, "gameId" | "version"> | null,
  next: Pick<GameSnapshot, "gameId" | "version">,
): boolean {
  if (!current) return true;
  return current.gameId !== next.gameId || current.version !== next.version;
}

/** Poll only while another seat can change the game or resume an AI turn. */
export function shouldPollGame(
  snapshot: Pick<GameSnapshot, "state"> | null,
  playerId: string,
  hasToken = true,
  refreshFailed = false,
): boolean {
  if (!snapshot || snapshot.state.phase === "game_over") return false;
  if (!hasToken || refreshFailed) return true;
  const actingId = snapshot.state.actingPlayerId ?? snapshot.state.currentPlayerId;
  if (actingId !== playerId) return true;
  return Boolean(findPlayer(snapshot.state.players, actingId)?.is_ai);
}
