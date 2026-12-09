import type { GameEvent, PlayerRow } from "../api";
import { advanceSoundScheduleCursor } from "../audio/soundEffects";

const ELIMINATION_KINDS = new Set(["eliminated", "bankrupt"]);

export function isEliminationBreakupEvent(event: GameEvent): boolean {
  return ELIMINATION_KINDS.has(event.kind);
}

export interface EliminationBreakupTrigger {
  playerId: string;
  nodeId: string;
  logIndex: number;
  delayMs: number;
}

/** Log moments where a ship should explode (same delay rules as elimination sound cues). */
export function eliminationBreakupTriggersForEvents(
  events: readonly GameEvent[],
  viewerId = "",
  precedingEvents: readonly GameEvent[] = [],
  startIndex = 0,
): EliminationBreakupTrigger[] {
  const triggers: EliminationBreakupTrigger[] = [];
  let previousEvent = precedingEvents[precedingEvents.length - 1];
  let cursorMs = 0;
  for (let offset = 0; offset < events.length; offset++) {
    const event = events[offset];
    const logIndex = startIndex + offset;
    const delayMs = cursorMs;
    if (
      isEliminationBreakupEvent(event) &&
      event.player_id &&
      event.node_id
    ) {
      triggers.push({
        playerId: event.player_id,
        nodeId: event.node_id,
        logIndex,
        delayMs,
      });
    }
    cursorMs = advanceSoundScheduleCursor(event, previousEvent, viewerId, cursorMs);
    previousEvent = event;
  }
  return triggers;
}

/** Animate only when the tab is visible and a single live event arrives. */
export function shouldAnimateEliminationBreakup(
  triggerCount: number,
  tabHidden: boolean,
): boolean {
  return triggerCount === 1 && !tabHidden;
}

/** Ship ids sharing a node for ring placement, including a just-eliminated seat. */
export function shipIdsAtEliminationNode(
  players: readonly PlayerRow[],
  nodeId: string,
  eliminatedPlayerId: string,
): string[] {
  const ids = players
    .filter((player) => !player.eliminated && player.node_id === nodeId)
    .map((player) => player.id);
  if (eliminatedPlayerId && !ids.includes(eliminatedPlayerId)) {
    ids.push(eliminatedPlayerId);
  }
  ids.sort((a, b) => a.localeCompare(b));
  return ids;
}