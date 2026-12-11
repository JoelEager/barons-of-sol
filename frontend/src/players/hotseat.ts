import type { PlayerRow } from "../api";

/**
 * Seat the hot seat device should view next. The host's token controls the
 * host seat plus every hot seat seat, so the device follows the acting seat
 * within that group; seats outside it belong to remote players.
 */
export function hotseatFollowSeat(
  players: readonly PlayerRow[],
  playerId: string,
  actingId: string,
  hasToken: boolean,
): string | null {
  if (!hasToken || !actingId || actingId === playerId || players.length === 0) {
    return null;
  }
  const hostId = players[0].id;
  const hotseat = new Set(
    players.filter((player) => player.is_hotseat).map((player) => player.id),
  );
  const viewingControlledSeat = playerId === hostId || hotseat.has(playerId);
  const actingControlledSeat = actingId === hostId || hotseat.has(actingId);
  return viewingControlledSeat && actingControlledSeat ? actingId : null;
}
