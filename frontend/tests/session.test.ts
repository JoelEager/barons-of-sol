import { describe, expect, it } from "vitest";
import { loadSession, saveSession } from "../src/game/session";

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
});
