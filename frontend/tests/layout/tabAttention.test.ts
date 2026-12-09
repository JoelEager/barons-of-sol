// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BASE_TITLE,
  createTabAttentionController,
  type TabAttentionInput,
} from "../../src/layout/tabAttention";

function playing(overrides: Partial<TabAttentionInput> = {}): TabAttentionInput {
  return {
    inGame: true,
    spectating: false,
    myTurn: false,
    hasToken: true,
    gameOver: false,
    currentPlayerName: "Bea",
    ...overrides,
  };
}

describe("tab title attention", () => {
  afterEach(() => {
    document.title = BASE_TITLE;
    vi.useRealTimers();
  });

  it("uses passive titles when the tab is visible", () => {
    const controller = createTabAttentionController(document);
    controller.update(playing());
    expect(document.title).toBe(`${BASE_TITLE} · Bea's turn`);

    controller.update(playing({ myTurn: true }));
    expect(document.title).toBe(`Your turn · ${BASE_TITLE}`);

    controller.update(playing({ spectating: true, myTurn: false }));
    expect(document.title).toBe(`${BASE_TITLE} · Spectating`);

    controller.destroy();
    expect(document.title).toBe(BASE_TITLE);
  });

  it("titles a trade the viewer has to answer", () => {
    const controller = createTabAttentionController(document);
    controller.update(playing({ myTurn: true, tradeOffer: true, currentPlayerName: "Ada" }));
    expect(document.title).toBe(`Trade offer · ${BASE_TITLE}`);
    controller.destroy();
  });

  it("alternates the title every second while hidden on your turn", () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });

    const controller = createTabAttentionController(document);
    controller.update(playing({ myTurn: true }));
    expect(document.title).toBe("▶ Your turn");

    vi.advanceTimersByTime(1000);
    expect(document.title).toBe(BASE_TITLE);

    vi.advanceTimersByTime(1000);
    expect(document.title).toBe("▶ Your turn");

    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(document.title).toBe(`Your turn · ${BASE_TITLE}`);

    controller.destroy();
  });

  it("fires one notification on turn start while hidden when permitted", () => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    const notify = vi.fn();
    vi.stubGlobal(
      "Notification",
      Object.assign(notify, {
        permission: "granted",
        requestPermission: vi.fn(),
      }),
    );

    const controller = createTabAttentionController(document);
    controller.update(playing());
    expect(notify).not.toHaveBeenCalled();

    controller.update(playing({ myTurn: true }));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("Your turn in Barons of Sol", expect.any(Object));

    controller.update(playing({ myTurn: true }));
    expect(notify).toHaveBeenCalledTimes(1);

    controller.destroy();
    vi.unstubAllGlobals();
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });
});