import { describe, expect, it } from "vitest";
import { shouldShowHowToIntroCard } from "../../src/howto/howToIntroGate";

describe("shouldShowHowToIntroCard", () => {
  it("never shows in the lobby", () => {
    expect(
      shouldShowHowToIntroCard({
        seenHowToPlay: false,
        inGame: false,
        phase: "",
        myTurn: false,
      }),
    ).toBe(false);
  });

  it("shows in-game when unseen and not mid-action on your turn", () => {
    expect(
      shouldShowHowToIntroCard({
        seenHowToPlay: false,
        inGame: true,
        phase: "pre_roll",
        myTurn: true,
      }),
    ).toBe(true);
    expect(
      shouldShowHowToIntroCard({
        seenHowToPlay: false,
        inGame: true,
        phase: "buy",
        myTurn: true,
      }),
    ).toBe(false);
  });

  it("hides after seen", () => {
    expect(
      shouldShowHowToIntroCard({
        seenHowToPlay: true,
        inGame: true,
        phase: "pre_roll",
        myTurn: true,
      }),
    ).toBe(false);
  });
});