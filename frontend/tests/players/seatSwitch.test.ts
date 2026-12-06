import { describe, expect, it, vi } from "vitest";
import { loadSession } from "../../src/session";
import { activateSeat, clearGameFromUrl, saveHostSeatTokens, syncGameInUrl } from "../../src/players/seatSwitch";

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

describe("local seat switching", () => {
  it("stores every host seat token only in local play", () => {
    const store = storage();
    const seats = [
      { playerId: "ada", token: "t-ada" },
      { playerId: "bea", token: "t-bea" },
    ];
    saveHostSeatTokens(store, false, "g1", seats);
    expect(loadSession(store, "g1", "ada")).toBeNull();

    saveHostSeatTokens(store, true, "g1", seats);
    expect(loadSession(store, "g1", "ada")?.token).toBe("t-ada");
    expect(loadSession(store, "g1", "bea")?.token).toBe("t-bea");
  });

  it("reuses cached token before calling join", async () => {
    const store = storage();
    const join = vi.fn();
    store.setItem(
      "barons-of-sol-session:g1:bea",
      JSON.stringify({ gameId: "g1", playerId: "bea", token: "cached-bea" }),
    );
    const token = await activateSeat(store, "g1", "bea", join);
    expect(token).toBe("cached-bea");
    expect(join).not.toHaveBeenCalled();
  });

  it("joins when no cached token and saves the result", async () => {
    const store = storage();
    const join = vi.fn().mockResolvedValue({ token: "fresh-cy" });
    const token = await activateSeat(store, "g1", "cy", join);
    expect(join).toHaveBeenCalledWith("g1", "cy");
    expect(token).toBe("fresh-cy");
    expect(loadSession(store, "g1", "cy")?.token).toBe("fresh-cy");
  });

  it("syncs only the game id in the URL and drops legacy seat params", () => {
    const url = syncGameInUrl("abc", "https://example.test/play?game=old&seat=ada");
    expect(url).toContain("game=abc");
    expect(url).not.toContain("seat=");
  });

  it("removes the saved game and seat from the URL when quitting", () => {
    const url = clearGameFromUrl("https://example.test/play?game=abc&seat=ada&keep=yes");
    expect(url).toBe("https://example.test/play?keep=yes");
  });
});