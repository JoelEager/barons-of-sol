/** Lobby / viewer identity when watching without joining a player seat. */
export const SPECTATOR_ID = "spectator";

export function isSpectator(playerId: string): boolean {
  return playerId === SPECTATOR_ID;
}