export interface LobbySeat {
  id: string;
  name: string;
  isAi: boolean;
}

export function lobbySeats(seatIds: readonly string[], aiSeats: readonly string[]): LobbySeat[] {
  const ai = new Set(aiSeats);
  return seatIds.map((id) => ({
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    isAi: ai.has(id),
  }));
}

export function aiSeatIds(
  seatIds: readonly string[],
  aiSeats: readonly string[],
  playerCount: number,
): string[] {
  const ai = new Set(aiSeats);
  return seatIds.slice(1, Math.max(1, playerCount)).filter((id) => ai.has(id));
}

export function setSeatAi(
  seatIds: readonly string[],
  aiSeats: readonly string[],
  seatId: string,
  isAi: boolean,
): string[] {
  const ai = new Set(aiSeats);
  if (seatIds[0] !== seatId) {
    if (isAi) ai.add(seatId);
    else ai.delete(seatId);
  }
  return seatIds.filter((id) => ai.has(id));
}
