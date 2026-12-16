import type { GameEvent } from "../api";
import {
  consumeNewSoundEvents,
  playEventSoundCues,
  playSoundEffect,
  prepareSoundEffects,
} from "./soundEffects";

/** Log cursor and turn-chime state for one open table. */
export function createGameSoundPlayback() {
  let soundLogGameId = "";
  let soundLogCursor = -1;
  let turnSoundInitialized = false;
  let wasSeatTurn = false;

  return {
    reset(): void {
      soundLogGameId = "";
      soundLogCursor = -1;
      turnSoundInitialized = false;
      wasSeatTurn = false;
    },

    syncLog(input: {
      gameId: string;
      log: GameEvent[];
      playerId: string;
      soundEnabled: boolean;
    }): void {
      if (input.soundEnabled) prepareSoundEffects();
      const log = input.log;
      if (soundLogGameId !== input.gameId) {
        soundLogGameId = input.gameId;
        soundLogCursor = log.length;
        return;
      }
      const previousCursor = soundLogCursor;
      const consumed = consumeNewSoundEvents(log, soundLogCursor);
      soundLogCursor = consumed.cursor;
      if (consumed.events.length > 0) {
        const priorEvent = previousCursor > 0 ? log[previousCursor - 1] : undefined;
        playEventSoundCues(consumed.events, input.playerId, priorEvent ? [priorEvent] : []);
      }
    },

    syncTurn(input: { seatTurn: boolean; active: boolean }): void {
      if (!turnSoundInitialized) {
        turnSoundInitialized = input.active;
        wasSeatTurn = input.seatTurn;
        return;
      }
      if (input.seatTurn && !wasSeatTurn) {
        playSoundEffect("turn-notification", { volumeScale: 0.82 });
      }
      wasSeatTurn = input.seatTurn;
    },
  };
}
