import type { GameEvent } from "./api";

export interface LogCursorConsumeResult {
  /** True when the cursor was (re)initialized this call — consumers must not process events. */
  reset: boolean;
  appended: GameEvent[];
  previousCursor: number;
  priorEvent: GameEvent | undefined;
}

/**
 * Tracks how far a consumer has read into a game's event log. When the game
 * changes or the cursor falls outside the log, the cursor is (re)initialized
 * to the end of the log and the consumer is told to skip this batch — the
 * historical log is never replayed.
 */
export function createLogCursor() {
  let cursorGameId = "";
  let cursor = -1;

  return {
    reset(): void {
      cursorGameId = "";
      cursor = -1;
    },

    consume(gameId: string, log: readonly GameEvent[]): LogCursorConsumeResult {
      if (cursorGameId !== gameId || cursor < 0 || cursor > log.length) {
        cursorGameId = gameId;
        cursor = log.length;
        return { reset: true, appended: [], previousCursor: cursor, priorEvent: undefined };
      }
      const previousCursor = cursor;
      const appended = log.slice(previousCursor);
      cursor = log.length;
      const priorEvent = previousCursor > 0 ? log[previousCursor - 1] : undefined;
      return { reset: false, appended, previousCursor, priorEvent };
    },
  };
}
