import type { GameSnapshot } from "./api";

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
