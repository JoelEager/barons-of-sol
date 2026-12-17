import type { PlayerRow } from "../api";
import { findPlayer } from "./playerRows";

export function playerDisplayName(
  playerId: string,
  players: PlayerRow[] | undefined,
  fallbackNames?: Record<string, string>,
): string {
  const fromRow = findPlayer(players, playerId)?.name;
  if (fromRow) return fromRow;
  return fallbackNames?.[playerId] ?? playerId;
}