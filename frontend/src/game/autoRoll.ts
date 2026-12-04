import type { PlayerRow } from "./api";

export function playerAutoRoll(player: PlayerRow | null | undefined): boolean {
  return Boolean(player?.auto_roll);
}