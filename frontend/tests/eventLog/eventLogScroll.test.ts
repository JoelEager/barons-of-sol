// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventLog from "../../src/eventLog/EventLog.svelte";
import MobileGameSheet from "../../src/layout/MobileGameSheet.svelte";
import type { GameSnapshot } from "../../src/api";
import { shouldScrollToNewEvents } from "../../src/eventLog/eventLogScroll";

let rendered: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("event log auto-scroll", () => {
  it("scrolls only when the event count grows", () => {
    expect(shouldScrollToNewEvents(3, 3)).toBe(false);
    expect(shouldScrollToNewEvents(3, 5)).toBe(true);
    expect(shouldScrollToNewEvents(0, 0)).toBe(false);
    expect(shouldScrollToNewEvents(0, 1)).toBe(true);
  });

  it("pins the header outside the scroll body and groups events under turn headers", () => {
    rendered = mount(EventLog, {
      target: document.body,
      props: {
        events: [
          { kind: "moved", player_id: "ada", node_id: "Mars", dice: [3, 4] },
          { kind: "choose_move", player_id: "ada", dice: [2, 5] },
        ],
        names: { ada: "Ada" },
      },
    });
    flushSync();

    const heading = document.querySelector("h3")!;
    expect(heading.closest(".log-body")).toBeNull();
    expect(document.querySelector(".log-head")?.contains(heading)).toBe(true);
    expect(document.querySelector(".log-body")?.scrollHeight).toBeGreaterThanOrEqual(
      document.querySelector(".log-body")?.clientHeight ?? 0,
    );
    const entries = [...document.querySelectorAll(".turn-events li")].map(
      (row) => row.textContent,
    );
    expect(entries).toContain("Ada rolled 3 + 4; moved to Mars");
    expect(entries).toContain("Ada rolled 2 + 5; choose a landing");
    expect(document.querySelector(".turn-head")?.textContent).toContain("Ada");
  });

  it("renders game started and winner as unnumbered standalone lines", () => {
    rendered = mount(EventLog, {
      target: document.body,
      props: {
        events: [
          { kind: "game_started", player_id: "ada" },
          { kind: "moved", player_id: "ada", node_id: "Mars", dice: [3, 4] },
          { kind: "game_over", player_id: "bea" },
        ],
        names: { ada: "Ada", bea: "Bea" },
      },
    });
    flushSync();

    const standaloneText = [...document.querySelectorAll(".standalone li")]
      .map((row) => row.textContent);
    expect(standaloneText).toEqual(["Game started", "Bea wins"]);
    expect(document.querySelectorAll(".standalone")).toHaveLength(2);
    expect(document.querySelector(".turn-events")?.textContent).not.toContain("wins");
  });

  it("names Solar Flare cards and explains an advance to the current space", () => {
    rendered = mount(EventLog, {
      target: document.body,
      props: {
        events: [
          { kind: "moved", player_id: "bea", node_id: "Venus", dice: [3, 2] },
          { kind: "solar_flare", player_id: "bea", dice: [3, 3] },
          {
            kind: "flare_drawn",
            player_id: "bea",
            node_id: "Morning star",
            detail: "SF_ADV_VENUS",
          },
          {
            kind: "flare_advance",
            player_id: "bea",
            node_id: "Venus",
            amount: 2,
            detail: "SF_ADV_VENUS",
          },
        ],
        names: { bea: "Bea" },
      },
    });
    flushSync();

    const entries = [...document.querySelectorAll(".turn-events li")].map(
      (row) => row.textContent,
    );
    expect(entries).toContain("Bea drew Solar Flare: Morning star");
    expect(entries).toContain(
      "Bea advanced to Venus; already there; cost 2 Fusion Pellets",
    );
  });

  it("clarifies deed changes, discoveries, and meteor costs from Solar Flares", () => {
    rendered = mount(EventLog, {
      target: document.body,
      props: {
        events: [
          { kind: "flare_lost_deed", player_id: "ada", node_id: "Mars" },
          { kind: "flare_won_deed", player_id: "ada", node_id: "Mercury" },
          { kind: "flare_stole_deed", player_id: "ada", node_id: "Venus", other_id: "bea" },
          { kind: "flare_discover", player_id: "ada", amount: 400 },
          { kind: "flare_meteor", player_id: "ada", amount: 3 },
          { kind: "flare_fuel_short", player_id: "ada", amount: 2 },
          { kind: "flare_no_effect", player_id: "ada" },
        ],
        names: { ada: "Ada", bea: "Bea" },
      },
    });
    flushSync();

    const text = document.querySelector(".turn-events")?.textContent ?? "";
    expect(text).toContain("Ada returned Mars to The Syndicate");
    expect(text).toContain("Ada claimed Mercury from The Syndicate");
    expect(text).toContain("Ada took Venus from Bea");
    expect(text).toContain("Ada discovered 400 Credits");
    expect(text).toContain("Ada weathered a meteor; cost 3 Fusion Pellets");
    expect(text).toContain("Ada could not pay the Solar Flare's 2-pellet cost");
    expect(text).toContain("Ada's Solar Flare had no effect");
    expect(text).not.toContain("Ada: flare_");
  });

  it("does not render hidden ai_action lines", () => {
    rendered = mount(EventLog, {
      target: document.body,
      props: {
        events: [
          { kind: "moved", player_id: "ada", node_id: "Mars", dice: [1, 2] },
          { kind: "ai_action", player_id: "bea", detail: "end_turn" },
          { kind: "turn_ended", player_id: "ada", other_id: "bea" },
        ],
        names: { ada: "Ada", bea: "Bea" },
        aiPlayers: { bea: true },
      },
    });
    flushSync();
    expect(document.body.textContent).not.toMatch(/\(AI\):\s*end turn/i);
    expect(document.body.textContent).not.toContain("bea (AI):");
  });

  it("scrolls the mobile sheet body to the bottom when the log tab opens", async () => {
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    const events = [
      { kind: "game_started", player_id: "ada" },
      { kind: "moved", player_id: "ada", node_id: "Mars", dice: [1, 2] },
    ];
    const snapshot: GameSnapshot = {
      gameId: "game",
      version: 1,
      state: {
        phase: "pre_roll",
        currentPlayerId: "ada",
        players: [
          {
            id: "ada",
            name: "Ada",
            node_id: "Earth",
            credits: 1000,
            fuel: 10,
            unplaced_stations: 0,
            eliminated: false,
          },
        ],
        deeds: {},
        log: events,
      },
    };
    rendered = mount(MobileGameSheet, {
      target: document.body,
      props: {
        snapshot,
        names: { ada: "Ada" },
        aiPlayers: {},
        playerId: "ada",
        myTurn: true,
        hasToken: true,
        pickDice: () => [1, 1] as [number, number],
        act: () => {},
        deeds: {},
      },
    });
    flushSync();

    const body = document.querySelector<HTMLElement>(".body")!;
    Object.defineProperty(body, "scrollHeight", { value: 500, configurable: true });
    const logTab = [...document.querySelectorAll<HTMLButtonElement>("[role=tab]")]
      .find((button) => button.textContent === "Log")!;
    logTab.click();
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(body.scrollTop).toBe(500);
  });
});
