import type { PlayerRow } from "../api";

export function playerDisplayName(
  playerId: string,
  players: PlayerRow[] | undefined,
  fallbackNames?: Record<string, string>,
): string {
  const fromRow = players?.find((player) => player.id === playerId)?.name;
  if (fromRow) return fromRow;
  return fallbackNames?.[playerId] ?? playerId;
}