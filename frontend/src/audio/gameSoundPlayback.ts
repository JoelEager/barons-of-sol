import type { GameEvent } from "../api";
import { createLogCursor } from "../logCursor";
import {
  playEventSoundCues,
  playSoundEffect,
  prepareSoundEffects,
} from "./soundEffects";

/** Log cursor and turn-chime state for one open table. */
export function createGameSoundPlayback() {
  const logCursor = createLogCursor();
  let turnSoundInitialized = false;
  let wasSeatTurn = false;

  return {
    reset(): void {
      logCursor.reset();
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
      const consumed = logCursor.consume(input.gameId, input.log);
      if (consumed.reset) return;
      if (consumed.appended.length > 0) {
        playEventSoundCues(
          consumed.appended,
          input.playerId,
          consumed.priorEvent ? [consumed.priorEvent] : [],
        );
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
