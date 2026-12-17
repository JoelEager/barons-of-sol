import type { PlayerRow } from "../api";

export function findPlayer(
  players: readonly PlayerRow[] | undefined,
  id: string,
): PlayerRow | null {
  return players?.find((player) => player.id === id) ?? null;
}
