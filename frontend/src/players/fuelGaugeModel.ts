export interface FuelGaugeSegment {
  /** 1-based pellet index on the gauge */
  index: number;
  filled: boolean;
  /** Segments 1 … lowFuelThreshold are in the takeover band */
  inTakeoverBand: boolean;
}

export interface FuelGaugeModel {
  segments: FuelGaugeSegment[];
  /** Fuel clamped to [0, maxFuel] for display */
  displayFuel: number;
}

export function buildFuelGaugeModel(
  fuel: number,
  maxFuel: number,
  lowFuelThreshold: number,
): FuelGaugeModel {
  const displayFuel = Math.min(Math.max(0, fuel), maxFuel);
  const segments: FuelGaugeSegment[] = [];
  for (let index = 1; index <= maxFuel; index += 1) {
    segments.push({
      index,
      filled: index <= displayFuel,
      inTakeoverBand: index <= lowFuelThreshold,
    });
  }
  return { segments, displayFuel };
}