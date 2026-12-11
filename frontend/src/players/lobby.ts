export type SeatKind = "human" | "ai" | "hotseat";

export interface LobbySeat {
  id: string;
  name: string;
  kind: SeatKind;
}

export function lobbySeats(
  seatIds: readonly string[],
  aiSeats: readonly string[],
  hotseatSeats: readonly string[] = [],
): LobbySeat[] {
  const ai = new Set(aiSeats);
  const hotseat = new Set(hotseatSeats);
  return seatIds.map((id) => ({
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    kind: hotseat.has(id) ? "hotseat" : ai.has(id) ? "ai" : "human",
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

export function hotseatSeatIds(
  seatIds: readonly string[],
  hotseatSeats: readonly string[],
  playerCount: number,
): string[] {
  const hotseat = new Set(hotseatSeats);
  return seatIds.slice(1, Math.max(1, playerCount)).filter((id) => hotseat.has(id));
}

export function setSeatKind(
  seatIds: readonly string[],
  aiSeats: readonly string[],
  hotseatSeats: readonly string[],
  seatId: string,
  kind: SeatKind,
): { aiSeats: string[]; hotseatSeats: string[] } {
  const ai = new Set(aiSeats);
  const hotseat = new Set(hotseatSeats);
  ai.delete(seatId);
  hotseat.delete(seatId);
  if (seatIds[0] !== seatId) {
    if (kind === "ai") ai.add(seatId);
    else if (kind === "hotseat") hotseat.add(seatId);
  }
  return {
    aiSeats: seatIds.filter((id) => ai.has(id)),
    hotseatSeats: seatIds.filter((id) => hotseat.has(id)),
  };
}
