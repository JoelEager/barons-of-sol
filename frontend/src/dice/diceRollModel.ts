import type { GameEvent } from "../api";

const VIEWER_ROLL_KINDS = new Set([
  "choose_move",
  "stayed",
  "flare_multiplier_choice",
  "flare_multiplier_stay",
  "solar_flare",
]);

export function sameDice(a?: number[] | null, b?: number[] | null): boolean {
  return Boolean(a && b && a.length === b.length && a.every((value, index) => value === b[index]));
}

export function isMoveChoice(event: GameEvent | undefined): boolean {
  return event?.kind === "choose_move" || event?.kind === "flare_multiplier_choice";
}

export function rollAlreadyHeard(previous: GameEvent | undefined, event: GameEvent): boolean {
  return (
    event.kind === "moved" &&
    isMoveChoice(previous) &&
    previous?.player_id === event.player_id &&
    sameDice(previous?.dice, event.dice)
  );
}

function dicePair(event: GameEvent): [number, number] | null {
  const dice = event.dice;
  if (!dice || dice.length < 2) return null;
  const a = dice[0];
  const b = dice[1];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return [a, b];
}

/** Whether this event should surface the viewer's dice (sound + tray share this). */
export function isViewerDiceRollEvent(
  event: GameEvent,
  viewerId: string,
  previousEvent?: GameEvent,
): boolean {
  if (!viewerId || event.player_id !== viewerId) return false;
  if (event.kind === "moved") {
    return !rollAlreadyHeard(previousEvent, event) && dicePair(event) !== null;
  }
  return VIEWER_ROLL_KINDS.has(event.kind) && dicePair(event) !== null;
}

export interface DiceTrayDisplay {
  die1: number;
  die2: number;
  doubles: boolean;
  /** Log index of the roll being shown (stable key for Svelte). */
  sourceIndex: number;
}

/**
 * Latest viewer roll still on screen: hidden after their `turn_ended`, replaced by
 * a later roll of theirs.
 */
export function diceTrayDisplay(
  events: readonly GameEvent[],
  viewerId: string,
): DiceTrayDisplay | null {
  if (!viewerId) return null;
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.player_id !== viewerId) continue;
    if (event.kind === "turn_ended") return null;
    const pair = dicePair(event);
    if (pair && (event.kind === "moved" || VIEWER_ROLL_KINDS.has(event.kind))) {
      return {
        die1: pair[0],
        die2: pair[1],
        doubles: pair[0] === pair[1],
        sourceIndex: index,
      };
    }
  }
  return null;
}

export interface DiceRollTrigger {
  dice: [number, number];
  doubles: boolean;
  logIndex: number;
}

/** Dice roll moments in a batch (same dedupe rules as the dice-roll sound). */
export function diceRollTriggersForEvents(
  events: readonly GameEvent[],
  viewerId: string,
  precedingEvents: readonly GameEvent[] = [],
  startIndex = 0,
): DiceRollTrigger[] {
  const triggers: DiceRollTrigger[] = [];
  let previousEvent = precedingEvents[precedingEvents.length - 1];
  for (let offset = 0; offset < events.length; offset++) {
    const event = events[offset];
    const logIndex = startIndex + offset;
    if (isViewerDiceRollEvent(event, viewerId, previousEvent)) {
      const pair = dicePair(event)!;
      triggers.push({
        dice: pair,
        doubles: pair[0] === pair[1],
        logIndex,
      });
    }
    previousEvent = event;
  }
  return triggers;
}

/** Animate only when the tab is visible and a single live event arrives. */
export function shouldAnimateDiceRoll(triggerCount: number, tabHidden: boolean): boolean {
  return triggerCount === 1 && !tabHidden;
}