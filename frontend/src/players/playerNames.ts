import type { PlayerRow } from "../api";
import { findPlayer } from "./playerRows";

export function playerNameMap(players: PlayerRow[] | undefined): Record<string, string> {
  return Object.fromEntries((players ?? []).map((row) => [row.id, row.name] as const));
}

export function playerDisplayName(
  playerId: string,
  players: PlayerRow[] | undefined,
  fallbackNames?: Record<string, string>,
): string {
  const fromRow = findPlayer(players, playerId)?.name;
  if (fromRow) return fromRow;
  return fallbackNames?.[playerId] ?? playerId;
}