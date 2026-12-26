// The table's seat ids, from backend/data/seats.json — the only copy.
// Python loads that file in backend/seats.py. Checked at runtime here so
// a shape change fails `npm test` and `npm run check` instead of the lobby.

import raw from "../../../backend/data/seats.json";

function parseSeatIds(data: unknown): string[] {
  const seats = (data as { seats?: unknown })?.seats;
  if (
    !Array.isArray(seats) ||
    seats.length === 0 ||
    seats.some((seat) => typeof seat !== "string" || seat === "") ||
    new Set(seats).size !== seats.length
  ) {
    throw new Error("seats.json does not match the seat roster schema");
  }
  return seats as string[];
}

export const SEAT_IDS: readonly string[] = Object.freeze(parseSeatIds(raw));
