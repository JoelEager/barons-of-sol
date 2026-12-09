import { describe, expect, it } from "vitest";
import type { GameEvent } from "../../src/api";
import {
  diceRollTriggersForEvents,
  diceTrayDisplay,
  isViewerDiceRollEvent,
  rollAlreadyHeard,
  sameDice,
  shouldAnimateDiceRoll,
} from "../../src/dice/diceRollModel";

function ev(kind: string, extra: Partial<GameEvent> = {}): GameEvent {
  return { kind, player_id: "ada", ...extra };
}

describe("sameDice and roll dedupe", () => {
  it("detects matching dice pairs", () => {
    expect(sameDice([2, 3], [2, 3])).toBe(true);
    expect(sameDice([2, 3], [2, 4])).toBe(false);
    expect(sameDice(null, [1, 1])).toBe(false);
  });

  it("marks a moved event after a landing choice as already heard", () => {
    const choice = ev("choose_move", { dice: [2, 3] });
    const moved = ev("moved", { dice: [2, 3] });
    expect(rollAlreadyHeard(choice, moved)).toBe(true);
    expect(isViewerDiceRollEvent(moved, "ada", choice)).toBe(false);
    expect(isViewerDiceRollEvent(choice, "ada")).toBe(true);
  });

  it("still counts a moved roll without a prior choice", () => {
    const moved = ev("moved", { dice: [4, 5] });
    expect(isViewerDiceRollEvent(moved, "ada")).toBe(true);
    expect(isViewerDiceRollEvent(moved, "bea")).toBe(false);
  });
});

describe("diceRollTriggersForEvents", () => {
  it("mirrors the dice-roll sound for solar flare and choices", () => {
    const triggers = diceRollTriggersForEvents(
      [ev("solar_flare", { dice: [3, 3] }), ev("flare_drawn")],
      "ada",
    );
    expect(triggers).toHaveLength(1);
    expect(triggers[0].dice).toEqual([3, 3]);
    expect(triggers[0].doubles).toBe(true);
  });

  it("does not duplicate dice after a landing choice", () => {
    const choice = ev("choose_move", { dice: [2, 3] });
    const moved = ev("moved", { dice: [2, 3], path: ["Earth", "Mars"] });
    expect(diceRollTriggersForEvents([moved], "ada", [choice])).toEqual([]);
    expect(diceRollTriggersForEvents([choice, moved], "ada").map((t) => t.dice)).toEqual([[2, 3]]);
  });

  it("ignores other players", () => {
    expect(diceRollTriggersForEvents([ev("moved", { player_id: "bea", dice: [1, 2] })], "ada")).toEqual(
      [],
    );
  });
});

describe("diceTrayDisplay visibility", () => {
  it("shows the latest viewer roll until turn_ended", () => {
    const log: GameEvent[] = [
      ev("moved", { dice: [2, 3], node_id: "Mars" }),
      ev("rent_paid", { other_id: "bea", amount: 50 }),
    ];
    expect(diceTrayDisplay(log, "ada")).toEqual({
      die1: 2,
      die2: 3,
      doubles: false,
      sourceIndex: 0,
    });

    const ended = [...log, ev("turn_ended", { other_id: "bea" })];
    expect(diceTrayDisplay(ended, "ada")).toBeNull();
  });

  it("replaces the tray when the viewer rolls again", () => {
    const log: GameEvent[] = [
      ev("turn_ended", { other_id: "bea" }),
      ev("moved", { dice: [1, 2] }),
      ev("choose_move", { dice: [4, 4] }),
    ];
    const shown = diceTrayDisplay(log, "ada");
    expect(shown?.die1).toBe(4);
    expect(shown?.doubles).toBe(true);
    expect(shown?.sourceIndex).toBe(2);
  });

  it("returns nothing for spectators / empty viewer id", () => {
    expect(diceTrayDisplay([ev("moved", { dice: [1, 1] })], "")).toBeNull();
  });
});

describe("shouldAnimateDiceRoll", () => {
  it("animates a single visible batch only", () => {
    expect(shouldAnimateDiceRoll(1, false)).toBe(true);
    expect(shouldAnimateDiceRoll(2, false)).toBe(false);
    expect(shouldAnimateDiceRoll(1, true)).toBe(false);
  });
});