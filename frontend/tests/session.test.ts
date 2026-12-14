// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, loadSession, saveSession } from "../src/session";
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

function clickButton(label: string) {
  const button = [...document.querySelectorAll("button")].find((node) =>
    node.textContent?.trim().includes(label),
  );
  expect(button, `button matching ${label}`).toBeDefined();
  button!.click();
}

function openGameMenu() {
  const toggle =
    document.querySelector<HTMLButtonElement>("button.pill-menu") ??
    document.querySelector<HTMLButtonElement>("button.pill-main");
  expect(toggle).toBeTruthy();
  toggle!.click();
  flushSync();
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

function hostedGame(): GameSnapshot {
  return {
    gameId: "game-1",
    version: 1,
    seats: [{ playerId: "ada", token: "ada-token" }],
    state: {
      phase: "pre_roll",
      currentPlayerId: "ada",
      players: [
        {
          id: "ada",
          name: "Ada",
          node_id: "Earth",
          credits: 1995,
          fuel: 25,
          unplaced_stations: 3,
          eliminated: false,
        },
        {
          id: "bea",
          name: "Bea",
          node_id: "Earth",
          credits: 1995,
          fuel: 25,
          unplaced_stations: 3,
          eliminated: false,
        },
      ],
      deeds: {},
      log: [],
    },
  };
}

function storage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => data.delete(key),
    setItem: (key, value) => data.set(key, value),
  };
}

describe("game sessions", () => {
  it("keeps credentials separate for each game and seat", () => {
    const store = storage();
    saveSession(store, { gameId: "game-1", playerId: "ada", token: "ada-token" });
    saveSession(store, { gameId: "game-1", playerId: "bea", token: "bea-token" });
    saveSession(store, { gameId: "game-2", playerId: "ada", token: "other-token" });

    expect(loadSession(store, "game-1", "ada")?.token).toBe("ada-token");
    expect(loadSession(store, "game-1", "bea")?.token).toBe("bea-token");
    expect(loadSession(store, "game-2", "ada")?.token).toBe("other-token");
    expect(loadSession(store, "game-1", "cy")).toBeNull();
  });

  it("clears only the selected game and seat", () => {
    const store = storage();
    saveSession(store, { gameId: "game-1", playerId: "ada", token: "ada-token" });
    saveSession(store, { gameId: "game-1", playerId: "bea", token: "bea-token" });
    saveSession(store, { gameId: "game-2", playerId: "ada", token: "other-token" });

    clearSession(store, "game-1", "ada");

    expect(loadSession(store, "game-1", "ada")).toBeNull();
    expect(loadSession(store, "game-1", "bea")?.token).toBe("bea-token");
    expect(loadSession(store, "game-2", "ada")?.token).toBe("other-token");
  });

  it("ignores a malformed or mismatched stored session", () => {
    const store = storage();
    store.setItem("barons-of-sol-session:game-1:ada", "not json");
    expect(loadSession(store, "game-1", "ada")).toBeNull();
    store.setItem(
      "barons-of-sol-session:game-1:ada",
      JSON.stringify({ gameId: "game-1", playerId: "bea", token: "wrong-seat" }),
    );
    expect(loadSession(store, "game-1", "ada")).toBeNull();
  });

  it("polls only while another player can update the game", async () => {
    const { default: App } = await import("../src/App.svelte");
    api.createGame.mockResolvedValue({
      ...hostedGame(),
      state: { ...hostedGame().state, phase: "post_roll" },
    });
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    const hostButton = [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "Create game")!;
    hostButton.click();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.fetchGame).not.toHaveBeenCalled();

    api.sendAction.mockResolvedValue({
      ...hostedGame(),
      version: 2,
      state: { ...hostedGame().state, phase: "post_roll", currentPlayerId: "bea" },
    });
    api.fetchGame.mockResolvedValue({
      ...hostedGame(),
      version: 3,
      state: { ...hostedGame().state, phase: "game_over", currentPlayerId: "bea" },
    });
    clickButton("End turn");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.fetchGame).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(api.fetchGame).toHaveBeenCalledTimes(1);
  });

  it("shows a loading screen instead of the lobby while the saved game loads", async () => {
    const { default: App } = await import("../src/App.svelte");
    saveSession(localStorage, { gameId: "game-1", playerId: "ada", token: "ada-token" });
    localStorage.setItem(
      "barons-of-sol-last-seat",
      JSON.stringify({ gameId: "game-1", playerId: "ada" }),
    );
    let resolveFetch!: (snapshot: GameSnapshot) => void;
    api.fetchGame.mockReturnValue(
      new Promise<GameSnapshot>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    rendered = mount(App, { target: document.body });
    flushSync();

    expect(document.body.textContent).toContain("Loading game");
    expect(document.body.textContent).not.toContain("Join a game");

    resolveFetch(hostedGame());
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(document.body.textContent).not.toContain("Loading game");
    expect(document.body.textContent).not.toContain("Join a game");
    expect(document.body.textContent).toContain("Event log");
  });

  it("clears the saved seat token when the loaded game is over", async () => {
    const { default: App } = await import("../src/App.svelte");
    saveSession(localStorage, { gameId: "game-1", playerId: "ada", token: "ada-token" });
    localStorage.setItem(
      "barons-of-sol-last-seat",
      JSON.stringify({ gameId: "game-1", playerId: "ada" }),
    );
    api.fetchGame.mockResolvedValue({
      ...hostedGame(),
      state: { ...hostedGame().state, phase: "game_over" },
    });
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(loadSession(localStorage, "game-1", "ada")).toBeNull();
    expect(document.body.textContent).toContain("Event log");
    expect(document.body.textContent).not.toContain("Join a game");
  });

  it("ignores an in-flight refresh after quitting", async () => {
    const { default: App } = await import("../src/App.svelte");
    saveSession(localStorage, { gameId: "game-1", playerId: "ada", token: "ada-token" });
    localStorage.setItem(
      "barons-of-sol-last-seat",
      JSON.stringify({ gameId: "game-1", playerId: "ada" }),
    );
    let resolveFetch!: (snapshot: GameSnapshot) => void;
    const waitingForBea = {
      ...hostedGame(),
      state: { ...hostedGame().state, currentPlayerId: "bea" },
    };
    api.fetchGame
      .mockResolvedValueOnce(waitingForBea)
      .mockReturnValueOnce(new Promise<GameSnapshot>((resolve) => {
        resolveFetch = resolve;
      }));
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    await vi.advanceTimersByTimeAsync(2000);
    flushSync();
    expect(api.fetchGame).toHaveBeenCalledTimes(2);

    openGameMenu();
    clickButton("Quit game");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    resolveFetch(hostedGame());
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(document.body.textContent).toContain("Join a game");
    expect(document.body.textContent).toContain("Start a game");
    expect(document.body.textContent).not.toContain("Event log");
    expect(api.fetchGame).toHaveBeenCalledTimes(2);
  });

  it("quits the current seat and returns to a fresh lobby", async () => {
    const { default: App } = await import("../src/App.svelte");
    saveSession(localStorage, { gameId: "game-1", playerId: "bea", token: "bea-token" });
    api.createGame.mockResolvedValue(hostedGame());
    api.fetchGame.mockResolvedValue(hostedGame());
    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    const hostButton = [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "Create game")!;
    hostButton.click();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(loadSession(localStorage, "game-1", "ada")?.token).toBe("ada-token");

    openGameMenu();
    clickButton("Quit game");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(document.body.textContent).toContain("Join a game");
    expect(document.body.textContent).toContain("Start a game");
    expect(document.body.textContent).not.toContain("Event log");
    expect(loadSession(localStorage, "game-1", "ada")).toBeNull();
    expect(loadSession(localStorage, "game-1", "bea")?.token).toBe("bea-token");
    expect(localStorage.getItem("barons-of-sol-last-seat")).toBeNull();
    expect(location.search).toBe("");
    expect(api.fetchGame).not.toHaveBeenCalled();

    api.createGame.mockResolvedValue({ ...hostedGame(), gameId: "game-2" });
    const newGameButton = [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "Create game") as HTMLButtonElement;
    expect(newGameButton.disabled).toBe(false);
    newGameButton.click();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(api.createGame).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain("game-2");
  });
});
