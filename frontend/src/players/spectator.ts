import { SPECTATOR_ID } from "../config";

export { SPECTATOR_ID };

export function isSpectator(playerId: string): boolean {
  return playerId === SPECTATOR_ID;
}