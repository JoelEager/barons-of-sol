import { describe, expect, it } from "vitest";
import type { DeedRow } from "../../src/api";
import {
  DECLINE_CAP_REASON,
  openerArgs,
  tradeImpact,
  validateTrade,
  viewerTerms,
  type TradeOfferPending,
} from "../../src/trade/tradeModel";

const deeds: Record<string, DeedRow> = {
  Jupiter_Io: { owner_id: "ada", has_station: false },
  Jupiter_Elara: { owner_id: "ada", has_station: true },
  Jupiter_Callisto: { owner_id: "bea", has_station: false },
};

function check(overrides: Partial<Parameters<typeof validateTrade>[0]> = {}) {
  return validateTrade({
    viewerId: "ada",
    partnerId: "bea",
    terms: { giveDeeds: ["Jupiter_Io"], giveCredits: 0, getDeeds: [], getCredits: 10 },
    viewerDeedIds: ["Jupiter_Io", "Jupiter_Elara"],
    partnerDeedIds: ["Jupiter_Callisto"],
    viewerCredits: 2000,
    partnerCredits: 2000,
    ...overrides,
  });
}

describe("trade validation", () => {
  it("accepts a deed for credits and rejects empty, duplicate, and capped offers", () => {
    expect(check().ok).toBe(true);
    expect(check({
      terms: { giveDeeds: [], giveCredits: 20, getDeeds: [], getCredits: 10 },
    }).reason).toBe("A trade must include a deed");
    expect(check({
      terms: { giveDeeds: ["Jupiter_Io"], giveCredits: 0, getDeeds: [], getCredits: 0 },
    }).reason).toBe("Each side must give a deed or Credits");
    expect(check({
      terms: { giveDeeds: ["Jupiter_Io", "Jupiter_Io"], giveCredits: 0, getDeeds: [], getCredits: 10 },
    }).reason).toBe("A deed can only be listed once");
    expect(check({
      terms: { giveDeeds: ["Jupiter_Io"], giveCredits: 0, getDeeds: ["Jupiter_Io"], getCredits: 0 },
      partnerDeedIds: ["Jupiter_Io"],
    }).reason).toBe("A deed cannot be on both sides");
    expect(check({ terms: { giveDeeds: ["Jupiter_Io"], giveCredits: 5000, getDeeds: [], getCredits: 10 } }).reason)
      .toBe("You do not have enough Credits");
    expect(check({ partnerId: "bea", declines: { bea: 2 } }).reason).toBe(DECLINE_CAP_REASON);
    expect(check({ partnerId: "" }).reason).toBe("Choose a player");
  });
});

describe("trade impact", () => {
  it("shows before and after group counts, rent, and credits for both players", () => {
    const impact = tradeImpact({
      deeds,
      youId: "ada",
      themId: "bea",
      youGiveDeeds: ["Jupiter_Io", "Jupiter_Elara"],
      youGetDeeds: ["Jupiter_Callisto"],
      youGiveCredits: 0,
      youGetCredits: 40,
      youCredits: 2000,
      themCredits: 500,
    });

    expect(impact.you.creditsAfter).toBe(2040);
    expect(impact.them.creditsAfter).toBe(460);
    expect(impact.you.groups).toEqual([
      expect.objectContaining({
        groupName: "Jupiter",
        beforeCount: 2,
        afterCount: 1,
        beforeRent: 170 + 45,
        afterRent: 125,
      }),
    ]);
    expect(impact.them.groups[0]).toEqual(
      expect.objectContaining({
        beforeCount: 1,
        afterCount: 2,
        beforeRent: 125,
        afterRent: 170 + 45,
      }),
    );
  });
});

describe("viewer terms", () => {
  const offer: TradeOfferPending = {
    kind: "trade_offer",
    opener_id: "ada",
    partner_id: "bea",
    acting_id: "bea",
    give_deeds: ["Jupiter_Io"],
    give_credits: 0,
    get_deeds: ["Jupiter_Callisto"],
    get_credits: 15,
    counters_used: 1,
  };

  it("flips give and get for the partner and restores opener args", () => {
    expect(viewerTerms(offer, "bea")).toEqual({
      giveDeeds: ["Jupiter_Callisto"],
      giveCredits: 15,
      getDeeds: ["Jupiter_Io"],
      getCredits: 0,
    });
    const flipped = viewerTerms(offer, "bea");
    expect(openerArgs("bea", "ada", flipped)).toEqual({
      give_deeds: ["Jupiter_Io"],
      give_credits: 0,
      get_deeds: ["Jupiter_Callisto"],
      get_credits: 15,
    });
  });
});
