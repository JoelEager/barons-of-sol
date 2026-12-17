import type { GameEvent } from "../api";
import { hopDurationMs } from "../board/shipMotion";
import { rollAlreadyHeard } from "../dice/diceRollModel";

export type SoundEffectKey = keyof typeof SOUND_EFFECT_FILES;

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

export const SOUND_EFFECT_FILES = {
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
  for (const key of Object.keys(SOUND_EFFECT_FILES) as SoundEffectKey[]) soundBaseElement(key);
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

type SoundAudience = "actor" | "either" | "everyone";

interface SoundRule {
  sound: SoundEffectKey | ((event: GameEvent, viewerId: string) => SoundEffectKey);
  audience: SoundAudience;
  volumeScale?: number;
}

function diceRollRule(volumeScale = 0.9): SoundRule {
  return { sound: "dice-roll", audience: "actor", volumeScale };
}

const EVENT_SOUND_RULES: Record<string, SoundRule> = {
  game_started: { sound: "game-start", audience: "everyone" },
  flare_drawn: { sound: "flare-card", audience: "everyone" },
  eliminated: { sound: "elimination", audience: "everyone" },
  game_over: {
    sound: (event, viewerId) => (event.player_id === viewerId ? "victory" : "defeat"),
    audience: "everyone",
  },
  debt_paid: { sound: rentSound, audience: "either" },
  rent_paid: { sound: rentSound, audience: "either" },
  takeover: { sound: "takeover", audience: "either" },
  choose_move: diceRollRule(),
  stayed: diceRollRule(),
  flare_multiplier_choice: diceRollRule(),
  flare_multiplier_stay: diceRollRule(),
  flare_discover: { sound: "positive-outcome", audience: "actor" },
  flare_won_deed: { sound: "positive-outcome", audience: "actor" },
  flare_stole_deed: { sound: "positive-outcome", audience: "actor" },
  flare_meteor: { sound: "negative-outcome", audience: "actor" },
  flare_fuel_short: { sound: "negative-outcome", audience: "actor" },
  flare_lost_deed: { sound: "negative-outcome", audience: "actor" },
  flare_no_effect: { sound: "negative-outcome", audience: "actor" },
  stranded: { sound: "negative-outcome", audience: "actor" },
  debt: { sound: "negative-outcome", audience: "actor" },
  bankrupt: { sound: "negative-outcome", audience: "actor" },
  station_unavailable: { sound: "negative-outcome", audience: "actor" },
  station_bonus: {
    sound: (event) => (event.detail === "free_station" ? "positive-outcome" : "credits-in"),
    audience: "actor",
  },
  passed_earth: { sound: "credits-in", audience: "actor" },
  landed_earth: { sound: "credits-in", audience: "actor" },
  sold_tokens: { sound: "credits-in", audience: "actor" },
  sold_deed: { sound: "credits-in", audience: "actor" },
  bought: { sound: "purchase", audience: "actor" },
  bought_stations: { sound: "purchase", audience: "actor" },
  refueled: { sound: "refuel", audience: "actor" },
  placed_station: { sound: "station-place", audience: "actor" },
};

function audienceMatches(audience: SoundAudience, event: GameEvent, viewerId: string): boolean {
  switch (audience) {
    case "everyone":
      return true;
    case "actor":
      return event.player_id === viewerId;
    case "either":
      return event.player_id === viewerId || event.other_id === viewerId;
  }
}

function applyEventToSoundSchedule(
  event: GameEvent,
  previousEvent: GameEvent | undefined,
  viewerId: string,
  cursorMs: number,
  emit?: (key: SoundEffectKey, volumeScale?: number, delayMs?: number) => void,
): number {
  // Movement advances the cursor for everyone — even a silent move pads the
  // timeline so post-landing cues wait for the ship to arrive.
  if (event.kind === "moved") {
    if (!rollAlreadyHeard(previousEvent, event) && event.player_id === viewerId) {
      cursorMs = scheduleSoundCue(cursorMs, emit, "dice-roll", 0.9);
    }
    return cursorMs + movementSoundMs(event) + LANDING_PAD_MS;
  }
  // Solar flares chain the dice roll into the alarm with their own spacing.
  if (event.kind === "solar_flare") {
    if (event.player_id === viewerId) {
      cursorMs = scheduleSoundCue(cursorMs, emit, "dice-roll", 0.9, 430);
      return scheduleSoundCue(cursorMs, emit, "flare-alarm");
    }
    return cursorMs;
  }
  const rule = EVENT_SOUND_RULES[event.kind];
  if (!rule || !audienceMatches(rule.audience, event, viewerId)) return cursorMs;
  const sound = typeof rule.sound === "function" ? rule.sound(event, viewerId) : rule.sound;
  return scheduleSoundCue(cursorMs, emit, sound, rule.volumeScale ?? 1);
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
