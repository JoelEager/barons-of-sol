import { describe, expect, it } from "vitest";
import {
  DIE1_LOCK_MS,
  DIE2_LOCK_MS,
  ROLL_DURATION_MS,
  ratchetFaceSequence,
} from "../../src/dice/diceRollAnimation";

describe("ratchetFaceSequence", () => {
  it("ends locked on the target face near the die-specific lock time", () => {
    const die1 = ratchetFaceSequence(5, 0);
    const die2 = ratchetFaceSequence(3, 1);
    const die1Lock = die1.find((frame) => frame.ms === DIE1_LOCK_MS);
    const die2Lock = die2.find((frame) => frame.ms === DIE2_LOCK_MS);
    expect(die1Lock?.face).toBe(5);
    expect(die1Lock?.locked).toBe(true);
    expect(die2Lock?.face).toBe(3);
    expect(die2.at(-1)?.ms).toBe(ROLL_DURATION_MS);
    expect(die2.at(-1)?.face).toBe(3);
  });

  it("is deterministic for a given face and die index", () => {
    const a = ratchetFaceSequence(4, 0).map((frame) => [frame.ms, frame.face]);
    const b = ratchetFaceSequence(4, 0).map((frame) => [frame.ms, frame.face]);
    expect(a).toEqual(b);
    expect(a).not.toEqual(ratchetFaceSequence(4, 1).map((frame) => [frame.ms, frame.face]));
  });
});