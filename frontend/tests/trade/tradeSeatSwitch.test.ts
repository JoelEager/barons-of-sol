// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicState } from "../../src/api";
import TradePanelStateHost, { type TradePanelPatch } from "./TradePanelStateHost.svelte";

let rendered: ReturnType<typeof mount> | undefined;
let patchHost: ((next: TradePanelPatch) => void) | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
});

function base(overrides: Partial<PublicState> = {}): PublicState {
  const row = (id: string, name: string) => ({
    id, name, node_id: "Earth", credits: 2000, fuel: 20, unplaced_stations: 0, eliminated: false,
  });
  return {
    phase: "pre_roll",
    currentPlayerId: "ada",
    actingPlayerId: "ada",
    players: [row("ada", "Ada"), row("bea", "Bea")],
    deeds: { Venus: { owner_id: "ada", has_station: true } },
    ...overrides,
  };
}

const offered = () =>
  base({
    phase: "trade_offer",
    actingPlayerId: "bea",
    pending: {
      kind: "trade_offer", opener_id: "ada", partner_id: "bea", acting_id: "bea",
      give_deeds: ["Venus"], give_credits: 0, get_deeds: [], get_credits: 25, counters_used: 0,
    },
  });

const dialog = () => document.querySelector('[role="dialog"][aria-labelledby="trade-title"]');
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("trade sheet across seat switches", () => {
  it("opens the offer for the partner seat after the opener composed in the same panel", async () => {
    rendered = mount(TradePanelStateHost, {
      target: document.body,
      props: {
        seed: { gameState: base(), playerId: "ada", myTurn: true, myMove: true },
        onReady: (api) => (patchHost = api.patch),
      },
    });
    flushSync();
    await tick();

    button("Trade")!.click();
    flushSync();
    await tick();
    expect(dialog()).toBeTruthy();
    const inputs = document.querySelectorAll<HTMLInputElement>("input[type=text]");
    for (const [index, value] of [["0", "10"], ["1", "25"]]) {
      inputs[Number(index)].value = value;
      inputs[Number(index)].dispatchEvent(new Event("input", { bubbles: true }));
    }
    flushSync();
    document.querySelector<HTMLInputElement>("input[type=checkbox]")!.click();
    flushSync();
    button("Offer trade")!.click();
    flushSync();
    await tick();
    expect(dialog()).toBeFalsy();

    patchHost!({ gameState: offered(), myMove: false, myTurn: true });
    flushSync();
    await tick();
    patchHost!({ playerId: "bea", myMove: true, myTurn: false });
    flushSync();
    await tick();

    expect(button("Respond to trade offer")).toBeTruthy();
    expect(dialog()).toBeTruthy();
  });
});
