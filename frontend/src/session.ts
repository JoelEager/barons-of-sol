export interface GameSession {
  gameId: string;
  playerId: string;
  token: string;
}

function sessionKey(gameId: string, playerId: string): string {
  return `barons-of-sol-session:${gameId}:${playerId}`;
}

export function loadSession(
  storage: Storage,
  gameId: string,
  playerId: string,
): GameSession | null {
  try {
    const raw = storage.getItem(sessionKey(gameId, playerId));
    if (!raw) return null;
    const saved = JSON.parse(raw) as GameSession;
    if (
      saved.gameId !== gameId ||
      saved.playerId !== playerId ||
      typeof saved.token !== "string"
    ) {
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

/** The saved token for a seat, or "" when no stored session survives. */
export function storedToken(storage: Storage, gameId: string, playerId: string): string {
  return loadSession(storage, gameId, playerId)?.token ?? "";
}

export function saveSession(storage: Storage, session: GameSession): void {
  try {
    storage.setItem(sessionKey(session.gameId, session.playerId), JSON.stringify(session));
  } catch {
    // A blocked or full storage area should not stop play in this tab.
  }
}

export function clearSession(storage: Storage, gameId: string, playerId: string): void {
  try {
    storage.removeItem(sessionKey(gameId, playerId));
  } catch {
    // The caller still clears its in-memory credentials when storage is blocked.
  }
}
