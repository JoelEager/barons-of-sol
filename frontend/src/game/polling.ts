import type { GameSnapshot } from "./api";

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
  const { currentPlayerId, players } = snapshot.state;
  if (currentPlayerId !== playerId) return true;
  return Boolean(players.find((player) => player.id === currentPlayerId)?.is_ai);
}
