import { describe, expect, it } from "vitest";
import { shouldAutoOpenHowToPlay } from "../../src/howto/howToIntroGate";

describe("shouldAutoOpenHowToPlay", () => {
  it("never opens in the lobby", () => {
    expect(
      shouldAutoOpenHowToPlay({
        seenHowToPlay: false,
        inGame: false,
        phase: "",
        myTurn: false,
      }),
    ).toBe(false);
  });

  it("opens in-game when unseen and not mid-action on your turn", () => {
    expect(
      shouldAutoOpenHowToPlay({
        seenHowToPlay: false,
        inGame: true,
        phase: "pre_roll",
        myTurn: true,
      }),
    ).toBe(true);
    expect(
      shouldAutoOpenHowToPlay({
        seenHowToPlay: false,
        inGame: true,
        phase: "buy",
        myTurn: true,
      }),
    ).toBe(false);
  });

  it("does not open after seen", () => {
    expect(
      shouldAutoOpenHowToPlay({
        seenHowToPlay: true,
        inGame: true,
        phase: "pre_roll",
        myTurn: true,
      }),
    ).toBe(false);
  });
});