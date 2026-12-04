import { describe, expect, it } from "vitest";
import { playerAutoRoll } from "../src/game/autoRoll";
import type { PlayerRow } from "../src/game/api";

describe("auto-roll UI helper", () => {
  it("reads the server flag with a false default", () => {
    const row = {
      id: "ada",
      name: "Ada",
      node_id: "Earth",
      credits: 0,
      fuel: 0,
      unplaced_stations: 0,
      eliminated: false,
    } as PlayerRow;
    expect(playerAutoRoll(row)).toBe(false);
    expect(playerAutoRoll({ ...row, auto_roll: true })).toBe(true);
    expect(playerAutoRoll(null)).toBe(false);
  });
});