// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSession, saveSession } from "../src/session";
import type { GameSnapshot } from "../src/api";

const api = vi.hoisted(() => ({
  createGame: vi.fn(),
  fetchConfig: vi.fn(),
  fetchGame: vi.fn(),
  joinGame: vi.fn(),
  sendAction: vi.fn(),
}));

vi.mock("../src/api", () => api);

let rendered: ReturnType<typeof mount> | undefined;

function playerRow(id: string, is_hotseat = false) {
  return {
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    node_id: "Earth",
    credits: 1995,
    fuel: 25,
    unplaced_stations: 3,
    eliminated: false,
    is_hotseat,
  };
}

function hotseatGame(
  currentPlayerId: string,
  players = [playerRow("ada"), playerRow("bea", true), playerRow("cy")],
): GameSnapshot {
  return {
    gameId: "game-1",
    version: 1,
    seats: [
      { playerId: "ada", token: "host-token" },
      { playerId: "cy", token: "cy-token" },
    ],
    state: {
      phase: "pre_roll",
      currentPlayerId,
      players,
      deeds: {},
      log: [],
    },
  };
}

function clickButton(label: string) {
  const button = [...document.querySelectorAll("button")].find((node) =>
    node.textContent?.trim().includes(label),
  );
  expect(button, `button matching ${label}`).toBeDefined();
  button!.click();
}

function pickPlayerCount(count: number) {
  const label = [...document.querySelectorAll("label.inline")].find((node) =>
    node.textContent?.includes("Players"),
  );
  const select = label!.querySelector("select")!;
  select.value = String(count);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function pickSeatKind(seatName: string, kind: string) {
  const label = [...document.querySelectorAll(".seat-config label.inline")].find(
    (node) => node.textContent?.trim() === seatName || node.textContent?.includes(seatName),
  );
  expect(label, `seat label ${seatName}`).toBeDefined();
  const select = label!.querySelector("select")!;
  select.value = kind;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200, writable: true });
  localStorage.clear();
  history.replaceState({}, "", "/");
  api.createGame.mockReset();
  api.fetchConfig.mockReset().mockResolvedValue({ stage: "local", devTools: false });
  api.fetchGame.mockReset();
  api.joinGame.mockReset();
  api.sendAction.mockReset();
});

afterEach(() => {
  if (rendered) unmount(rendered);
  rendered = undefined;
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("hot seat play", () => {
  it("creates hot seat players, follows their turns, and acts with the host token", async () => {
    const { default: App } = await import("../src/App.svelte");
    api.createGame.mockResolvedValue(
      hotseatGame("bea", [playerRow("ada"), playerRow("bea", true)]),
    );
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    pickSeatKind("Bea", "hotseat");
    flushSync();
    clickButton("Create game");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(api.createGame).toHaveBeenCalledWith(
      ["ada", "bea"],
      { ada: "Ada", bea: "Bea" },
      [],
      ["bea"],
      {},
    );

    // Bea's seat is hot seat and it is her turn: the device switches to her.
    expect(document.body.textContent).toContain("(your move)");
    expect(loadSession(localStorage, "game-1", "bea")?.token).toBe("host-token");

    api.sendAction.mockResolvedValue({
      ...hotseatGame("ada", [playerRow("ada"), playerRow("bea", true)]),
      version: 2,
    });
    clickButton("Roll");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(api.sendAction).toHaveBeenCalledWith(
      "game-1",
      "host-token",
      1,
      "roll",
      {},
      "bea",
    );

    // Her turn ended: the view hands back to the host seat.
    expect(document.body.textContent).toContain("(your move)");
    expect(loadSession(localStorage, "game-1", "ada")?.token).toBe("host-token");
  });

  it("does not hijack a remote player's seat", async () => {
    const { default: App } = await import("../src/App.svelte");
    saveSession(localStorage, { gameId: "game-1", playerId: "cy", token: "cy-token" });
    localStorage.setItem(
      "barons-of-sol-last-seat",
      JSON.stringify({ gameId: "game-1", playerId: "cy" }),
    );
    api.fetchGame.mockResolvedValue(hotseatGame("bea"));
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(document.body.textContent).toContain("Waiting for Bea");
    expect(document.body.textContent).not.toContain("(your move)");
    expect(loadSession(localStorage, "game-1", "bea")).toBeNull();
  });

  it("keeps the host's seat while a remote player acts", async () => {
    const { default: App } = await import("../src/App.svelte");
    api.createGame.mockResolvedValue(hotseatGame("cy"));
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    pickPlayerCount(3);
    pickSeatKind("Bea", "hotseat");
    flushSync();
    clickButton("Create game");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(api.createGame).toHaveBeenCalledWith(
      ["ada", "bea", "cy"],
      { ada: "Ada", bea: "Bea", cy: "Cy" },
      [],
      ["bea"],
      {},
    );

    // Cy is a remote human: the host device stays on Ada's seat.
    expect(document.body.textContent).toContain("Waiting for Cy");
    expect(loadSession(localStorage, "game-1", "bea")).toBeNull();
  });
});
