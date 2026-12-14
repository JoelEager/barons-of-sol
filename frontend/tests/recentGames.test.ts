// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  describeLastPlayed,
  loadRecentGames,
  recordRecentGame,
  RECENT_GAMES_MAX,
  type RecentGame,
} from "../src/recentGames";
import { RECENT_GAMES_KEY } from "../src/config";
import { saveSession } from "../src/session";
import type { GameSnapshot } from "../src/api";

const api = vi.hoisted(() => ({
  createGame: vi.fn(),
  fetchConfig: vi.fn(),
  fetchGame: vi.fn(),
  joinGame: vi.fn(),
  sendAction: vi.fn(),
}));

vi.mock("../src/api", () => api);

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

let rendered: ReturnType<typeof mount> | undefined;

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

function entry(gameId: string, overrides: Partial<RecentGame> = {}): RecentGame {
  return {
    gameId,
    playerId: "ada",
    playerName: "Ada",
    token: `${gameId}-token`,
    lastPlayedAt: NOW,
    expiresAt: NOW + 90 * DAY_MS,
    ...overrides,
  };
}

function hostedGame(): GameSnapshot {
  return {
    gameId: "game-1",
    version: 1,
    expiresAt: Math.floor(NOW / 1000) + 90 * 24 * 60 * 60,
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

describe("recent games", () => {
  it("records games newest first and dedupes by game id", () => {
    const store = storage();
    recordRecentGame(store, entry("game-1"), NOW);
    recordRecentGame(store, entry("game-2"), NOW + 1000);
    recordRecentGame(store, { ...entry("game-1"), playerId: "bea", token: "new-token", played: true }, NOW + 2000);

    const games = loadRecentGames(store, NOW + 2000);
    expect(games.map((game) => game.gameId)).toEqual(["game-1", "game-2"]);
    expect(games[0].playerId).toBe("bea");
    expect(games[0].token).toBe("new-token");
  });

  it("trims the list to the most recent five", () => {
    const store = storage();
    for (let index = 0; index < RECENT_GAMES_MAX + 2; index += 1) {
      recordRecentGame(store, entry(`game-${index}`), NOW + index * 1000);
    }

    const games = loadRecentGames(store, NOW + RECENT_GAMES_MAX * 1000);
    expect(games).toHaveLength(RECENT_GAMES_MAX);
    expect(games[0].gameId).toBe(`game-${RECENT_GAMES_MAX + 1}`);
    expect(games.map((game) => game.gameId)).not.toContain("game-0");
    expect(games.map((game) => game.gameId)).not.toContain("game-1");
  });

  it("drops entries past their expiresAt time", () => {
    const store = storage();
    recordRecentGame(store, entry("game-1", { expiresAt: NOW + 90 * DAY_MS }), NOW);
    recordRecentGame(
      store,
      entry("game-2", { expiresAt: NOW + 140 * DAY_MS }),
      NOW + 50 * DAY_MS,
    );

    const games = loadRecentGames(store, NOW + 91 * DAY_MS);
    expect(games.map((game) => game.gameId)).toEqual(["game-2"]);

    const stored = JSON.parse(store.getItem(RECENT_GAMES_KEY) ?? "[]") as RecentGame[];
    expect(stored.map((game) => game.gameId)).toEqual(["game-2"]);
  });

  it("uses the server-provided expiresAt, refreshed when the game is played again", () => {
    const store = storage();
    recordRecentGame(store, entry("game-1", { expiresAt: NOW + 90 * DAY_MS }), NOW);
    recordRecentGame(
      store,
      entry("game-1", { expiresAt: NOW + 170 * DAY_MS }),
      NOW + 80 * DAY_MS,
    );

    const games = loadRecentGames(store, NOW + 91 * DAY_MS);
    expect(games).toHaveLength(1);
    expect(games[0].expiresAt).toBe(NOW + 170 * DAY_MS);
  });

  it("keeps lastPlayedAt across loads and bumps it only on a move", () => {
    const store = storage();
    recordRecentGame(store, entry("game-1"), NOW);
    recordRecentGame(store, entry("game-1"), NOW + 5 * 3_600_000);
    expect(loadRecentGames(store, NOW)[0].lastPlayedAt).toBe(NOW);

    recordRecentGame(
      store,
      { ...entry("game-1"), played: true },
      NOW + 12 * 3_600_000,
    );
    const games = loadRecentGames(store, NOW + 12 * 3_600_000);
    expect(games[0].lastPlayedAt).toBe(NOW + 12 * 3_600_000);
    expect(describeLastPlayed(games[0].lastPlayedAt, NOW + 12 * 3_600_000)).toBe(
      "0 hours ago",
    );
  });

  it("does not record a game whose server expiry has already passed", () => {
    const store = storage();
    recordRecentGame(store, entry("game-1", { expiresAt: NOW - 1 }), NOW);

    expect(loadRecentGames(store, NOW)).toEqual([]);
  });

  it("ignores malformed stored data", () => {
    const store = storage();
    store.setItem(RECENT_GAMES_KEY, "not json");
    expect(loadRecentGames(store, NOW)).toEqual([]);
    store.setItem(
      RECENT_GAMES_KEY,
      JSON.stringify([{ gameId: "game-1" }, entry("game-2"), "junk"]),
    );
    expect(loadRecentGames(store, NOW).map((game) => game.gameId)).toEqual(["game-2"]);
  });

  it("describes how long ago a game was played", () => {
    expect(describeLastPlayed(NOW, NOW + 60_000)).toBe("0 hours ago");
    expect(describeLastPlayed(NOW, NOW + 3_600_000)).toBe("1 hour ago");
    expect(describeLastPlayed(NOW, NOW + 23 * 3_600_000)).toBe("23 hours ago");
    expect(describeLastPlayed(NOW, NOW + DAY_MS)).toBe("1 day ago");
    expect(describeLastPlayed(NOW, NOW + 5 * DAY_MS)).toBe("5 days ago");
  });

  it("lists recent games in the lobby and resumes one on click", async () => {
    const { default: App } = await import("../src/App.svelte");
    saveSession(localStorage, { gameId: "game-1", playerId: "ada", token: "ada-token" });
    recordRecentGame(localStorage, {
      gameId: "game-1",
      playerId: "ada",
      playerName: "Ada",
      token: "ada-token",
      expiresAt: NOW + 90 * DAY_MS,
    });
    api.fetchGame.mockResolvedValue(hostedGame());

    rendered = mount(App, { target: document.body });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(document.body.textContent).toContain("Recent games");
    const button = document.querySelector<HTMLButtonElement>(".recent-game");
    expect(button).toBeDefined();
    button!.click();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();

    expect(api.fetchGame).toHaveBeenCalledWith("game-1");
    expect(document.body.textContent).not.toContain("Join a game");
  });
});
