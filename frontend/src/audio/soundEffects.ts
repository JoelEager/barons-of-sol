import type { GameEvent } from "../api";
import { hopDurationMs } from "../board/shipMotion";
import { rollAlreadyHeard } from "../dice/diceRollModel";

const SOUND_EFFECT_KEYS = [
  "deed-card",
  "ui-click",
  "turn-notification",
  "dice-roll",
  "ship-move",
  "purchase",
  "credits-in",
  "credits-out",
  "refuel",
  "station-place",
  "flare-card",
  "flare-alarm",
  "positive-outcome",
  "negative-outcome",
  "takeover",
  "elimination",
  "game-start",
  "victory",
  "defeat",
] as const;

export type SoundEffectKey = (typeof SOUND_EFFECT_KEYS)[number];

function preferredSoundFileExtension(): "ogg" | "m4a" {
  if (typeof document === "undefined") return "ogg";
  try {
    const probe = document.createElement("audio");
    if (probe.canPlayType('audio/ogg; codecs="vorbis"')) return "ogg";
  } catch {
    // Use the AAC fallback when media feature detection is unavailable.
  }
  return "m4a";
}

const SOUND_FILE_EXTENSION = preferredSoundFileExtension();

function soundFile(id: string): string {
  return `/sfx/${id}.${SOUND_FILE_EXTENSION}`;
}

export const SOUND_EFFECT_FILES: Record<SoundEffectKey, string> = {
  "deed-card": soundFile("digital-blip-subtle"),
  "ui-click": soundFile("click-button-soft"),
  "turn-notification": soundFile("notification-attention-soft"),
  "dice-roll": soundFile("mechanical-ratchet-heavy"),
  "ship-move": soundFile("bass-rumble-short"),
  purchase: soundFile("money-card-tap"),
  "credits-in": soundFile("money-coin-stack"),
  "credits-out": soundFile("money-coins-pour"),
  refuel: soundFile("transform-fill"),
  "station-place": soundFile("bass-sub-drop-short"),
  "flare-card": soundFile("digital-scramble"),
  "flare-alarm": soundFile("digital-breach"),
  "positive-outcome": soundFile("notification-success-ding-ding"),
  "negative-outcome": soundFile("notification-failure-pluck"),
  takeover: soundFile("cinematic-slam-big"),
  elimination: soundFile("digital-power-down"),
  "game-start": soundFile("digital-power-up"),
  victory: soundFile("notification-success-pluck"),
  defeat: soundFile("notification-failure-minor"),
};

export interface SoundPreferences {
  enabled: boolean;
  volume: number;
}

export const SOUND_PREFERENCES_KEY = "barons-of-sol.sound-preferences.v1";
export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = { enabled: true, volume: 0.8 };

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;

let preferences = { ...DEFAULT_SOUND_PREFERENCES };
const audioElements = new Map<SoundEffectKey, HTMLAudioElement>();

/** Cap on delayed cues awaiting their timer; beyond it the game has usually moved on. */
export const MAX_QUEUED_SOUNDS = 16;

const queuedSoundTimers: Array<ReturnType<typeof setTimeout>> = [];

function clampSoundVolume(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_SOUND_PREFERENCES.volume;
  return Math.min(1, Math.max(0, numeric));
}

export function loadSoundPreferences(storage?: StorageReader): SoundPreferences {
  if (!storage) return { ...DEFAULT_SOUND_PREFERENCES };
  try {
    const raw = storage.getItem(SOUND_PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_SOUND_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<SoundPreferences>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_SOUND_PREFERENCES.enabled,
      volume: clampSoundVolume(parsed.volume),
    };
  } catch {
    return { ...DEFAULT_SOUND_PREFERENCES };
  }
}

export function saveSoundPreferences(storage: StorageWriter, next: SoundPreferences): void {
  try {
    storage.setItem(SOUND_PREFERENCES_KEY, JSON.stringify({
      enabled: Boolean(next.enabled),
      volume: clampSoundVolume(next.volume),
    }));
  } catch {
    // Sound preferences are optional when browser storage is unavailable.
  }
}

export function configureSoundEffects(next: SoundPreferences): void {
  preferences = {
    enabled: Boolean(next.enabled),
    volume: clampSoundVolume(next.volume),
  };
}

function soundBaseElement(key: SoundEffectKey): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  let element = audioElements.get(key);
  if (!element) {
    element = new Audio(SOUND_EFFECT_FILES[key]);
    element.preload = "auto";
    audioElements.set(key, element);
  }
  return element;
}

export function prepareSoundEffects(): void {
  for (const key of SOUND_EFFECT_KEYS) soundBaseElement(key);
}

export interface PlaySoundOptions {
  delayMs?: number;
  volumeScale?: number;
}

function playNow(key: SoundEffectKey, volumeScale: number): void {
  const base = soundBaseElement(key);
  if (!base) return;
  const instance = base.cloneNode(true) as HTMLAudioElement;
  instance.volume = Math.min(1, Math.max(0, preferences.volume * volumeScale));
  try {
    const playback = instance.play();
    if (playback && typeof playback.catch === "function") {
      void playback.catch(() => {
        // Browsers can reject playback until the user has interacted with the page.
      });
    }
  } catch {
    // Sound is cosmetic; playback failure should never affect the game.
  }
}

function queueSoundEffect(key: SoundEffectKey, volumeScale: number, delayMs: number): void {
  if (queuedSoundTimers.length >= MAX_QUEUED_SOUNDS) {
    clearTimeout(queuedSoundTimers.shift());
  }
  const timer = setTimeout(() => {
    const index = queuedSoundTimers.indexOf(timer);
    if (index >= 0) queuedSoundTimers.splice(index, 1);
    if (preferences.enabled) playNow(key, volumeScale);
  }, delayMs);
  queuedSoundTimers.push(timer);
}

export function playSoundEffect(
  key: SoundEffectKey,
  { delayMs = 0, volumeScale = 1 }: PlaySoundOptions = {},
): void {
  if (!preferences.enabled) return;
  if (delayMs > 0) {
    queueSoundEffect(key, volumeScale, delayMs);
    return;
  }
  playNow(key, volumeScale);
}

function interactiveElement(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  const element = target.closest('button, select, input, summary, a[href], [role="button"]');
  if (!element || element.closest("[data-no-ui-sound]")) return null;
  if ((element as HTMLButtonElement).disabled) return null;
  return element;
}

export function installUiSoundEffects(
  doc: Document = document,
  shouldPlay: () => boolean = () => true,
): () => void {
  const onClick = (event: Event) => {
    if (!shouldPlay() || !interactiveElement(event.target)) return;
    playSoundEffect("ui-click", { volumeScale: 0.72 });
  };
  doc.addEventListener("click", onClick, true);
  return () => {
    doc.removeEventListener("click", onClick, true);
  };
}

export interface SoundCue {
  key: SoundEffectKey;
  delayMs: number;
  volumeScale: number;
}

export const EVENT_CUE_GAP_MS = 260;
const LANDING_PAD_MS = 160;

function movementSoundMs(event: GameEvent): number {
  const hopCount = Math.max(1, (event.path?.length ?? 2) - 1);
  return hopCount * hopDurationMs(hopCount);
}

function rentSound(event: GameEvent, viewerId: string): SoundEffectKey {
  return viewerId && event.other_id === viewerId ? "credits-in" : "credits-out";
}

export { sameDice, isMoveChoice, rollAlreadyHeard } from "../dice/diceRollModel";

function scheduleSoundCue(
  cursorMs: number,
  emit: ((key: SoundEffectKey, volumeScale?: number, delayMs?: number) => void) | undefined,
  key: SoundEffectKey,
  volumeScale = 1,
  spacingMs = EVENT_CUE_GAP_MS,
): number {
  if (emit) emit(key, volumeScale, cursorMs);
  return cursorMs + spacingMs;
}

function applyEventToSoundSchedule(
  event: GameEvent,
  previousEvent: GameEvent | undefined,
  viewerId: string,
  cursorMs: number,
  emit?: (key: SoundEffectKey, volumeScale?: number, delayMs?: number) => void,
): number {
  switch (event.kind) {
    case "game_started":
      return scheduleSoundCue(cursorMs, emit, "game-start");
    case "moved": {
      if (!rollAlreadyHeard(previousEvent, event) && event.player_id === viewerId) {
        cursorMs = scheduleSoundCue(cursorMs, emit, "dice-roll", 0.9);
      }
      return cursorMs + movementSoundMs(event) + LANDING_PAD_MS;
    }
    case "choose_move":
    case "stayed":
    case "flare_multiplier_choice":
    case "flare_multiplier_stay":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "dice-roll", 0.9);
      }
      break;
    case "solar_flare":
      if (event.player_id === viewerId) {
        cursorMs = scheduleSoundCue(cursorMs, emit, "dice-roll", 0.9, 430);
        return scheduleSoundCue(cursorMs, emit, "flare-alarm");
      }
      break;
    case "flare_drawn":
      return scheduleSoundCue(cursorMs, emit, "flare-card");
    case "flare_discover":
    case "flare_won_deed":
    case "flare_stole_deed":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "positive-outcome");
      }
      break;
    case "flare_meteor":
    case "flare_fuel_short":
    case "flare_lost_deed":
    case "flare_no_effect":
    case "stranded":
    case "debt":
    case "bankrupt":
    case "station_unavailable":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "negative-outcome");
      }
      break;
    case "debt_paid":
    case "rent_paid":
      if (event.player_id === viewerId || event.other_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, rentSound(event, viewerId));
      }
      break;
    case "station_bonus":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(
          cursorMs,
          emit,
          event.detail === "free_station" ? "positive-outcome" : "credits-in",
        );
      }
      break;
    case "passed_earth":
    case "landed_earth":
    case "sold_tokens":
    case "sold_deed":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "credits-in");
      }
      break;
    case "bought":
    case "bought_stations":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "purchase");
      }
      break;
    case "refueled":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "refuel");
      }
      break;
    case "placed_station":
      if (event.player_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "station-place");
      }
      break;
    case "takeover":
      if (event.player_id === viewerId || event.other_id === viewerId) {
        return scheduleSoundCue(cursorMs, emit, "takeover");
      }
      break;
    case "eliminated":
      return scheduleSoundCue(cursorMs, emit, "elimination");
    case "game_over":
      return scheduleSoundCue(
        cursorMs,
        emit,
        event.player_id === viewerId ? "victory" : "defeat",
      );
    default:
      break;
  }
  return cursorMs;
}

/** Advance the sound cue timeline through one log event (for shared elimination timing). */
export function advanceSoundScheduleCursor(
  event: GameEvent,
  previousEvent: GameEvent | undefined,
  viewerId: string,
  cursorMs: number,
): number {
  return applyEventToSoundSchedule(event, previousEvent, viewerId, cursorMs);
}

export function soundCuesForEvents(
  events: readonly GameEvent[],
  viewerId = "",
  precedingEvents: readonly GameEvent[] = [],
): SoundCue[] {
  const cues: SoundCue[] = [];
  let cursorMs = 0;
  let previousEvent = precedingEvents[precedingEvents.length - 1];
  const emit = (key: SoundEffectKey, volumeScale = 1, delayMs = cursorMs) => {
    cues.push({ key, delayMs, volumeScale });
  };

  for (const event of events) {
    cursorMs = applyEventToSoundSchedule(event, previousEvent, viewerId, cursorMs, emit);
    previousEvent = event;
  }
  return cues;
}

/**
 * Fit an oversized cue schedule into the sound queue's capacity: sample at most
 * `maxQueued` cues (always keeping the last one, often the game-over cue) and
 * rescale their delays to one normal gap each. A giant log delta — e.g. the
 * rest of an AI game arriving in a single poll — replays as a short summary
 * instead of trickling sounds long after the game ended.
 */
export function collapseSoundCues(
  cues: readonly SoundCue[],
  maxQueued: number = MAX_QUEUED_SOUNDS,
): SoundCue[] {
  const lastIndex = cues.length - 1;
  const lastDelayMs = cues[lastIndex]?.delayMs ?? 0;
  const maxDelayMs = Math.max(0, (maxQueued - 1) * EVENT_CUE_GAP_MS);
  if (cues.length <= maxQueued && lastDelayMs <= maxDelayMs) return [...cues];
  const picked =
    cues.length > maxQueued
      ? maxQueued <= 1
        ? [cues[lastIndex]]
        : Array.from({ length: maxQueued }, (_, i) =>
            cues[Math.round((i * lastIndex) / (maxQueued - 1))],
          )
      : cues;
  const scale = lastDelayMs > 0 ? Math.min(1, maxDelayMs / lastDelayMs) : 1;
  return picked.map((cue) => ({ ...cue, delayMs: Math.round(cue.delayMs * scale) }));
}

export function playEventSoundCues(
  events: readonly GameEvent[],
  viewerId = "",
  precedingEvents: readonly GameEvent[] = [],
): void {
  for (const cue of collapseSoundCues(soundCuesForEvents(events, viewerId, precedingEvents))) {
    playSoundEffect(cue.key, { delayMs: cue.delayMs, volumeScale: cue.volumeScale });
  }
}

export function consumeNewSoundEvents(
  log: readonly GameEvent[],
  cursor: number,
): { events: GameEvent[]; cursor: number } {
  if (cursor < 0 || cursor > log.length) {
    return { events: [], cursor: log.length };
  }
  return { events: log.slice(cursor), cursor: log.length };
}
