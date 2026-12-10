import { describe, expect, it } from "vitest";
import { buildFuelGaugeModel } from "../../src/players/fuelGaugeModel";

const maxFuel = 25;
const lowFuelThreshold = 11;

describe("buildFuelGaugeModel", () => {
  it("shows an empty tank at zero fuel", () => {
    const { segments, displayFuel } = buildFuelGaugeModel(0, maxFuel, lowFuelThreshold);
    expect(displayFuel).toBe(0);
    expect(segments).toHaveLength(maxFuel);
    expect(segments.every((s) => !s.filled)).toBe(true);
    expect(segments.filter((s) => s.inTakeoverBand)).toHaveLength(lowFuelThreshold);
  });

  it("fills through the takeover threshold inclusive", () => {
    const { segments, displayFuel } = buildFuelGaugeModel(
      lowFuelThreshold,
      maxFuel,
      lowFuelThreshold,
    );
    expect(displayFuel).toBe(lowFuelThreshold);
    expect(segments.filter((s) => s.filled)).toHaveLength(lowFuelThreshold);
    const lastFilled = segments[lowFuelThreshold - 1];
    expect(lastFilled.inTakeoverBand).toBe(true);
    expect(lastFilled.filled).toBe(true);
    expect(segments[lowFuelThreshold]?.filled).toBe(false);
  });

  it("marks the first segment above the threshold as purple band only", () => {
    const fuel = lowFuelThreshold + 1;
    const { segments } = buildFuelGaugeModel(fuel, maxFuel, lowFuelThreshold);
    const above = segments[lowFuelThreshold];
    expect(above.filled).toBe(true);
    expect(above.inTakeoverBand).toBe(false);
  });

  it("fills every segment at a full tank", () => {
    const { segments, displayFuel } = buildFuelGaugeModel(maxFuel, maxFuel, lowFuelThreshold);
    expect(displayFuel).toBe(maxFuel);
    expect(segments.every((s) => s.filled)).toBe(true);
    expect(segments.filter((s) => s.inTakeoverBand)).toHaveLength(lowFuelThreshold);
  });

  it("clamps fuel above max to max", () => {
    const { segments, displayFuel } = buildFuelGaugeModel(99, maxFuel, lowFuelThreshold);
    expect(displayFuel).toBe(maxFuel);
    expect(segments.every((s) => s.filled)).toBe(true);
  });
});