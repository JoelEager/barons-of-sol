import { describe, expect, it } from "vitest";
import type { DeedRow } from "../../src/api";
import {
  countGroupDeeds,
  currentTierIndex,
  rentIfPurchased,
  visitorFuelPrice,
  stationLandingIncome,
  visitorRent,
} from "../../src/deeds/deedEconomics";

const deeds: Record<string, DeedRow> = {
  Jupiter_Io: { owner_id: "bea", has_station: false },
  Jupiter_Europa: { owner_id: "bea", has_station: true },
  Jupiter_Ganymede: { owner_id: "bea", has_station: false },
  Venus: { owner_id: null, has_station: false },
  Dock_Jupiter: { owner_id: "cy", has_station: false },
  Earth_Moon: { owner_id: "ada", has_station: true },
};

describe("deedEconomics", () => {
  it("counts deeds in a group for an owner", () => {
    expect(countGroupDeeds(deeds, "bea", "Jupiter")).toBe(3);
    expect(countGroupDeeds(deeds, "ada", "Earth")).toBe(1);
  });

  it("uses the owner holding tier for visitor rent", () => {
    expect(visitorRent(deeds, "Jupiter_Io")).toBe(255);
    expect(visitorRent(deeds, "Jupiter_Io", "bea")).toBe(0);
    expect(visitorRent(deeds, "Venus")).toBe(0);
  });

  it("returns rent after a purchase at the new tier", () => {
    expect(rentIfPurchased(deeds, "Venus", "ada")).toBe(1400);
    expect(rentIfPurchased(deeds, "Jupiter_Io", "ada")).toBeNull();
  });

  it("indexes visitor fuel by group holdings and depot rules", () => {
    expect(visitorFuelPrice(deeds, "Dock_Jupiter")).toBe(5);
    expect(visitorFuelPrice(deeds, "Jupiter_Europa")).toBe(20);
    expect(visitorFuelPrice(deeds, "Jupiter_Io")).toBeNull();
    expect(visitorFuelPrice(deeds, "Venus")).toBe(25);
  });

  it("reports the current tier index for an owned deed", () => {
    expect(currentTierIndex(deeds, "Jupiter_Io")).toBe(2);
    expect(currentTierIndex(deeds, "Venus")).toBeNull();
  });

  it("reads Trader Station landing income from the board", () => {
    expect(stationLandingIncome("Station_1")).toEqual({ type: "credits", amount: 450 });
    expect(stationLandingIncome("Station_4")).toEqual({ type: "free_station", amount: 1 });
    expect(stationLandingIncome("Mars")).toBeNull();
  });
});