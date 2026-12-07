// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActionPanel from "../../src/actions/ActionPanel.svelte";
import HowToPlaySheet from "../../src/howto/HowToPlaySheet.svelte";
import GameMenuPill from "../../src/layout/GameMenuPill.svelte";
import { SEEN_HOW_TO_PLAY_KEY } from "../../src/config";
import type { PublicState } from "../../src/api";
import type { PlayerRow } from "../../src/api";
import { hasSeenHowToPlay, markHowToPlaySeen } from "../../src/howto/howToPlayStorage";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
  localStorage.clear();
});

function player(overrides: Partial<PlayerRow> = {}): PlayerRow {
  return {
    id: "ada",
    name: "Ada",
    credits: 10_000,
    fuel: 1,
    node_id: "Mars",
    unplaced_stations: 0,
    eliminated: false,
    ...overrides,
  };
}

describe("how to play seen storage", () => {
  it("is unseen until marked, then stays seen", () => {
    const storage = window.localStorage;
    expect(hasSeenHowToPlay(storage)).toBe(false);
    markHowToPlaySeen(storage);
    expect(storage.getItem(SEEN_HOW_TO_PLAY_KEY)).toBe("1");
    expect(hasSeenHowToPlay(storage)).toBe(true);
  });
});

describe("game menu help control", () => {
  it("places the help button inside the pill before the menu icon", () => {
    rendered = mount(GameMenuPill, {
      target: document.body,
      props: {
        gameId: "abc123",
        version: 1,
        phase: "pre_roll",
        joinUrl: "http://example.com",
        copyHint: "",
        busy: false,
        token: "t",
        playerId: "ada",
        playerName: "Ada",
        devDiceAvailable: false,
        diceOverride: false,
        dieA: 1,
        dieB: 1,
        humanSeats: [],
        onCopyLink: vi.fn(),
        onQuit: vi.fn(),
        onRename: vi.fn(),
        onSwitchSeat: vi.fn(),
        onDiceOverride: vi.fn(),
        soundEnabled: true,
        soundVolume: 0.8,
        onSoundEnabled: vi.fn(),
        onSoundVolume: vi.fn(),
        onOpenHowTo: vi.fn(),
      },
    });
    flushSync();
    const pill = document.querySelector(".pill");
    const help = pill?.querySelector("button.help-btn");
    const menu = pill?.querySelector("button.pill-menu");
    expect(help).not.toBeNull();
    expect(menu).not.toBeNull();
    expect(
      help && menu ? help.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING : false,
    ).toBeTruthy();
    expect(document.querySelector(".menu-wrap > button.help-btn")).toBeNull();
  });
});

describe("how to play sheet", () => {
  it("scroll target section is present when opened to a section", () => {
    rendered = mount(HowToPlaySheet, {
      target: document.body,
      props: { open: true, scrollTo: "losing", onClose: vi.fn() },
    });
    flushSync();
    expect(document.getElementById("howto-losing")).not.toBeNull();
    expect(document.getElementById("howto-turn")).not.toBeNull();
  });
});

describe("action panel Details link", () => {
  it("opens how-to at the tagged section", () => {
    const onOpenHowTo = vi.fn();
    const deeds = { Mars: { owner_id: "ada", has_station: true } };
    const state: PublicState = {
      phase: "pre_roll",
      currentPlayerId: "ada",
      players: [player({ fuel: 1, node_id: "Mars" })],
      deeds,
      station_supply: 10,
    };
    rendered = mount(ActionPanel, {
      target: document.body,
      props: {
        gameState: state,
        playerId: "ada",
        myTurn: true,
        hasToken: true,
        showDiceInputs: false,
        dieA: 1,
        dieB: 1,
        pickDice: () => null,
        act: () => {},
        onOpenHowTo,
      },
    });
    flushSync();

    const details = document.querySelector<HTMLButtonElement>("button.details-link");
    expect(details).not.toBeNull();
    details?.click();
    expect(onOpenHowTo).toHaveBeenCalledWith("turn");
  });
});