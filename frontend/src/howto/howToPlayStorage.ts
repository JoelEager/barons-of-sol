import { SEEN_HOW_TO_PLAY_KEY } from "../config";

export function hasSeenHowToPlay(storage: Storage): boolean {
  return storage.getItem(SEEN_HOW_TO_PLAY_KEY) !== null;
}

export function markHowToPlaySeen(storage: Storage): void {
  storage.setItem(SEEN_HOW_TO_PLAY_KEY, "1");
}