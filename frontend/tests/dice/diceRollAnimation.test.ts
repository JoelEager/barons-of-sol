import { describe, expect, it } from "vitest";
import {
  DIE1_LOCK_MS,
  DIE2_LOCK_MS,
  ROLL_DURATION_MS,
  faceAtTime,
  ratchetFaceSequence,
} from "../../src/dice/diceRollAnimation";

describe("ratchetFaceSequence", () => {
  it("ends locked on the target face near the die-specific lock time", () => {
    const die1 = ratchetFaceSequence(5, 0);
    const die2 = ratchetFaceSequence(3, 1);
    expect(faceAtTime(die1, DIE1_LOCK_MS).face).toBe(5);
    expect(faceAtTime(die1, DIE1_LOCK_MS).locked).toBe(true);
    expect(faceAtTime(die2, DIE2_LOCK_MS).face).toBe(3);
    expect(faceAtTime(die2, ROLL_DURATION_MS).face).toBe(3);
  });

  it("is deterministic for a given face and die index", () => {
    const a = ratchetFaceSequence(4, 0).map((frame) => [frame.ms, frame.face]);
    const b = ratchetFaceSequence(4, 0).map((frame) => [frame.ms, frame.face]);
    expect(a).toEqual(b);
    expect(a).not.toEqual(ratchetFaceSequence(4, 1).map((frame) => [frame.ms, frame.face]));
  });
});