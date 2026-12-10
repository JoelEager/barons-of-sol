// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import ActionPanel from "../../src/actions/ActionPanel.svelte";
import type { PublicState } from "../../src/api";
import TradePanelStateHost, { type TradePanelPatch } from "./TradePanelStateHost.svelte";

let rendered: ReturnType<typeof mount> | undefined;
let patchHost: ((next: TradePanelPatch) => void) | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  patchHost = undefined;
  document.body.innerHTML = "";
});

function state(overrides: Partial<PublicState> = {}): PublicState {
  return {
    phase: "pre_roll",
    currentPlayerId: "ada",
    actingPlayerId: "ada",
    players: [
      {
        id: "ada",
        name: "Ada",
        node_id: "Earth",
        credits: 2000,
        fuel: 20,
        unplaced_stations: 0,
        eliminated: false,
      },
      {
        id: "bea",
        name: "Bea",
        node_id: "Earth",
        credits: 2000,
        fuel: 20,
        unplaced_stations: 0,
        eliminated: false,
      },
    ],
    deeds: {
      Venus: { owner_id: "ada", has_station: true },
    },
    ...overrides,
  };
}

function openTradeOffer(
  overrides: Partial<PublicState> = {},
  countersUsed = 1,
): PublicState {
  return state({
    phase: "trade_offer",
    actingPlayerId: "bea",
    pending: {
      kind: "trade_offer",
      opener_id: "ada",
      partner_id: "bea",
      acting_id: "bea",
      give_deeds: ["Venus"],
      give_credits: 0,
      get_deeds: [],
      get_credits: 25,
      counters_used: countersUsed,
    },
    ...overrides,
  });
}

function render(gameState: PublicState, props: { playerId?: string; myTurn?: boolean; myMove?: boolean } = {}) {
  rendered = mount(ActionPanel, {
    target: document.body,
    props: {
      gameState,
      playerId: props.playerId ?? "ada",
      myTurn: props.myTurn ?? true,
      myMove: props.myMove ?? true,
      hasToken: true,
      pickDice: () => null,
      act: () => {},
    },
  });
  flushSync();
}

async function mountHost(seed: {
  gameState: PublicState;
  playerId: string;
  myTurn: boolean;
  myMove?: boolean;
}) {
  rendered = mount(TradePanelStateHost, {
    target: document.body,
    props: {
      seed,
      onReady: (api) => {
        patchHost = api.patch;
      },
    },
  });
  flushSync();
  await tick();
}

function buttons(label: string): HTMLButtonElement[] {
  return [...document.querySelectorAll("button")].filter((item) => item.textContent?.trim() === label);
}

function button(label: string): HTMLButtonElement | undefined {
  return buttons(label)[0];
}

function tradeDialog(): Element | null {
  return document.querySelector('[role="dialog"][aria-labelledby="trade-title"]');
}

function closeTradeSheet() {
  const close = document.querySelector<HTMLButtonElement>(
    "button.close-btn[aria-label='Close trade']",
  );
  close?.click();
}

describe("trade entry", () => {
  it("offers Trade to the turn owner and a response to the acting partner", () => {
    render(state());
    expect(button("Trade")).toBeTruthy();

    if (rendered) unmount(rendered);
    render(openTradeOffer({}, 2), { playerId: "ada", myTurn: true, myMove: false });
    expect(document.body.textContent).toContain("Waiting for Bea to respond to the trade");

    if (rendered) unmount(rendered);
    render(openTradeOffer({}, 2), { playerId: "bea", myTurn: false, myMove: true });
    expect(button("Accept")).toBeTruthy();
    expect(button("Decline")).toBeTruthy();
    expect(button("Counter")).toBeUndefined();
    expect(button("Resume")).toBeUndefined();
    expect(document.body.textContent).toContain("Counter 2 of 2");
    expect(document.body.textContent).toContain("Fuel Depot");
  });

  it("shows only Accept, Counter, and Decline while the partner may counter", () => {
    render(openTradeOffer({}, 0), { playerId: "bea", myTurn: false, myMove: true });
    expect(button("Resume")).toBeUndefined();
    expect(button("Trade")).toBeUndefined();
    expect(button("Accept")).toBeTruthy();
    expect(button("Counter")).toBeTruthy();
    expect(button("Decline")).toBeTruthy();
  });

  it('labels the turn owner action "Trade" after closing a draft composer', async () => {
    render(state());
    button("Trade")!.click();
    flushSync();
    await tick();
    expect(tradeDialog()).toBeTruthy();
    closeTradeSheet();
    flushSync();
    expect(tradeDialog()).toBeFalsy();
    expect(button("Resume")).toBeUndefined();
    expect(button("Trade")).toBeTruthy();
    button("Trade")!.click();
    flushSync();
    await tick();
    expect(tradeDialog()).toBeTruthy();
  });

  it("lets the turn owner open Trade after the partner used Counter and the sheet was closed", async () => {
    await mountHost({
      gameState: openTradeOffer(),
      playerId: "bea",
      myTurn: false,
      myMove: true,
    });
    expect(patchHost).toBeTruthy();
    if (tradeDialog()) {
      closeTradeSheet();
      flushSync();
    }
    button("Respond to trade offer")!.click();
    flushSync();
    await tick();
    expect(tradeDialog()).toBeTruthy();
    button("Counter")!.click();
    flushSync();
    await tick();
    expect(tradeDialog()).toBeTruthy();
    closeTradeSheet();
    flushSync();

    patchHost!({
      gameState: state(),
      playerId: "ada",
      myTurn: true,
      myMove: true,
    });
    flushSync();
    await tick();
    expect(tradeDialog()).toBeFalsy();
    expect(button("Trade")).toBeTruthy();
    button("Trade")!.click();
    flushSync();
    await tick();
    expect(tradeDialog()).toBeTruthy();
  });

  it("reopens the offer view after closing the sheet from counter mode", async () => {
    await mountHost({
      gameState: openTradeOffer(),
      playerId: "bea",
      myTurn: false,
      myMove: true,
    });
    expect(tradeDialog()).toBeTruthy();
    button("Counter")!.click();
    flushSync();
    await tick();
    expect(document.getElementById("trade-title")?.textContent).toBe("Counter trade");
    closeTradeSheet();
    flushSync();

    button("Respond to trade offer")!.click();
    flushSync();
    await tick();
    expect(tradeDialog()).toBeTruthy();
    expect(document.getElementById("trade-title")?.textContent).toBe("Trade offer");
    expect(button("Accept")).toBeTruthy();
  });

  it("closes the trade sheet when switching from acting partner to the waiting turn owner", async () => {
    await mountHost({
      gameState: openTradeOffer(),
      playerId: "bea",
      myTurn: false,
      myMove: true,
    });
    expect(tradeDialog()).toBeTruthy();

    patchHost!({
      playerId: "ada",
      myTurn: true,
      myMove: false,
    });
    flushSync();
    await tick();
    expect(tradeDialog()).toBeFalsy();
    expect(document.body.textContent).toContain("Waiting for Bea to respond to the trade");
    expect(button("Resume")).toBeUndefined();
  });
});