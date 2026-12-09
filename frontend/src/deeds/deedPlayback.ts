import type { DeedRow, GameEvent } from "../api";
import type { PositionChange } from "../board/shipMotion";

export function moveEventIndex(events: GameEvent[], change: PositionChange): number {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (
      event.player_id !== change.playerId ||
      event.node_id !== change.to ||
      (event.kind !== "moved" && event.kind !== "flare_advance")
    ) {
      continue;
    }
    const path = event.path;
    if (!path || (path[0] === change.from && path[path.length - 1] === change.to)) {
      return i;
    }
  }
  return -1;
}

export function sortMovesByEventOrder(
  moves: PositionChange[],
  events: GameEvent[],
): PositionChange[] {
  return moves
    .map((change, index) => {
      const eventIndex = moveEventIndex(events, change);
      return { change, index, eventIndex };
    })
    .sort((a, b) => {
      const aIndex = a.eventIndex < 0 ? Number.MAX_SAFE_INTEGER : a.eventIndex;
      const bIndex = b.eventIndex < 0 ? Number.MAX_SAFE_INTEGER : b.eventIndex;
      return aIndex - bIndex || a.index - b.index;
    })
    .map(({ change }) => change);
}

function cloneDeeds(deeds: Record<string, DeedRow>): Record<string, DeedRow> {
  return Object.fromEntries(
    Object.entries(deeds).map(([nodeId, deed]) => [nodeId, { ...deed }]),
  );
}

export function deedStateBeforeArrival(
  finalDeeds: Record<string, DeedRow>,
  events: GameEvent[],
  change: PositionChange,
): Record<string, DeedRow> | null {
  const moveIndex = moveEventIndex(events, change);
  if (moveIndex < 0) return null;

  const replayed = cloneDeeds(finalDeeds);
  for (let i = events.length - 1; i > moveIndex; i--) {
    const event = events[i];
    if (event.kind === "trade_completed" && event.terms) {
      for (const nodeId of event.terms.give_deeds ?? []) {
        const deed = replayed[nodeId];
        if (!deed) continue;
        replayed[nodeId] = { ...deed, owner_id: event.terms.opener_id };
      }
      for (const nodeId of event.terms.get_deeds ?? []) {
        const deed = replayed[nodeId];
        if (!deed) continue;
        replayed[nodeId] = { ...deed, owner_id: event.terms.partner_id };
      }
      continue;
    }
    const nodeId = event.node_id;
    if (!nodeId || !replayed[nodeId]) continue;
    const deed = replayed[nodeId];
    switch (event.kind) {
      case "bought":
      case "flare_won_deed":
        replayed[nodeId] = { ...deed, owner_id: null };
        break;
      case "takeover":
      case "flare_stole_deed":
        replayed[nodeId] = { ...deed, owner_id: event.other_id ?? null };
        break;
      case "sold_deed":
      case "flare_lost_deed":
        replayed[nodeId] = { ...deed, owner_id: event.player_id };
        break;
      case "placed_station":
        replayed[nodeId] = { ...deed, has_station: false };
        break;
      default:
        break;
    }
  }
  return replayed;
}
