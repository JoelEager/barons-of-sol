import type { GameEvent } from "../api";

/**
 * Event kinds that never prove a human seat has taken a turn action.
 * `ai_action` is credited to whoever is current after the step, so a
 * turn-ending step can name the next seat even when that seat is human.
 */
const NON_TURN_EVENTS = new Set(["ai_action", "game_started", "renamed"]);

/**
 * Where each ship sat before a fresh game's opening AI turns, for replaying
 * those moves, or null once a human seat has acted. Seats that never moved
 * are absent so callers can fall back to current positions.
 */
export function openingMoveOrigins(
  events: readonly GameEvent[],
  players: readonly { id: string; is_ai?: boolean }[],
  startNodeId: string,
): Record<string, string> | null {
  const aiSeats = new Set(
    players.filter((player) => player.is_ai).map((player) => player.id),
  );
  const onlyAiTurns = events.every(
    (event) => NON_TURN_EVENTS.has(event.kind) || aiSeats.has(event.player_id),
  );
  if (!onlyAiTurns) return null;
  const origins: Record<string, string> = {};
  for (const event of events) {
    if (origins[event.player_id]) continue;
    if (event.kind !== "moved" && event.kind !== "flare_advance") continue;
    const origin = event.path?.[0] ?? startNodeId;
    if (origin) origins[event.player_id] = origin;
  }
  return origins;
}
