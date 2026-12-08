// @vitest-environment jsdom
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { GameEvent } from "../../src/api";
import {
  collapseSoundCues,
  configureSoundEffects,
  consumeNewSoundEvents,
  EVENT_CUE_GAP_MS,
  installUiSoundEffects,
  loadSoundPreferences,
  MAX_QUEUED_SOUNDS,
  playSoundEffect,
  soundCuesForEvents,
  SOUND_EFFECT_FILES,
  SOUND_PREFERENCES_KEY,
} from "../../src/audio/soundEffects";

function event(kind: string, extra: Partial<GameEvent> = {}): GameEvent {
  return { kind, player_id: "ada", ...extra };
}

function storage(values: Record<string, string> = {}) {
  return {
    getItem(key: string) {
      return values[key] ?? null;
    },
  };
}

describe("sound event cues", () => {
  it("orders a dice roll before the solar-flare alarm and card", () => {
    const cues = soundCuesForEvents([
      event("solar_flare", { dice: [4, 4] }),
      event("flare_drawn"),
    ], "ada");
    expect(cues.map((cue) => cue.key)).toEqual(["dice-roll", "flare-alarm", "flare-card"]);
    expect(cues[0].delayMs).toBeLessThan(cues[1].delayMs);
    expect(cues[1].delayMs).toBeLessThan(cues[2].delayMs);
  });

  it("only plays flare sounds for the affected player", () => {
    const flare = event("solar_flare", { dice: [4, 4] });
    expect(soundCuesForEvents([flare], "bea")).toEqual([]);

    const badFlare = event("flare_meteor");
    expect(soundCuesForEvents([badFlare], "bea")).toEqual([]);
    expect(soundCuesForEvents([badFlare], "ada")[0].key).toBe("negative-outcome");

    const goodFlare = event("flare_discover");
    expect(soundCuesForEvents([goodFlare], "bea")).toEqual([]);
    expect(soundCuesForEvents([goodFlare], "ada")[0].key).toBe("positive-outcome");
  });

  it("plays rent as outgoing for the payer, incoming for the payee, silent otherwise", () => {
    const paid = event("rent_paid", { player_id: "ada", other_id: "bea", amount: 80 });
    expect(soundCuesForEvents([paid], "ada")[0].key).toBe("credits-out");
    expect(soundCuesForEvents([paid], "bea")[0].key).toBe("credits-in");
    expect(soundCuesForEvents([paid], "cy")).toEqual([]);
  });

  it("stays silent for events that only affect other players", () => {
    const events = [
      event("moved", { dice: [2, 3] }),
      event("placed_station"),
      event("bought"),
      event("refueled"),
      event("sold_deed"),
      event("passed_earth"),
      event("stranded"),
      event("takeover", { other_id: "bea" }),
      event("rent_paid", { other_id: "bea" }),
    ];
    expect(soundCuesForEvents(events, "cy")).toEqual([]);
  });

  it("still plays shared events for other players", () => {
    const events = [
      event("flare_drawn"),
      event("eliminated"),
      event("takeover", { other_id: "bea" }),
    ];
    expect(soundCuesForEvents(events, "bea").map((cue) => cue.key)).toEqual([
      "flare-card",
      "elimination",
      "takeover",
    ]);
  });

  it("selects victory only when the viewer wins", () => {
    const over = event("game_over", { player_id: "ada" });
    expect(soundCuesForEvents([over], "ada")[0].key).toBe("victory");
    expect(soundCuesForEvents([over], "bea")[0].key).toBe("defeat");
  });

  it("delays post-movement outcomes until the ship has had time to land", () => {
    const cues = soundCuesForEvents([
      event("moved", { dice: [2, 3], path: ["Earth", "Luna", "Mars"] }),
      event("rent_paid", { other_id: "bea" }),
    ], "ada");
    expect(cues.map((cue) => cue.key)).toEqual(["dice-roll", "credits-out"]);
    expect(cues[1].delayMs).toBeGreaterThan(500);
  });

  it("does not repeat the dice sound after a landing choice", () => {
    const choice = event("choose_move", { dice: [2, 3] });
    const moved = event("moved", { dice: [2, 3], path: ["Earth", "Mars"] });
    expect(soundCuesForEvents([moved], "ada", [choice]).map((cue) => cue.key)).toEqual([]);
    expect(soundCuesForEvents([choice, moved], "ada").map((cue) => cue.key)).toEqual(["dice-roll"]);
  });
});

describe("sound event log cursor", () => {
  it("suppresses the historical log on first use", () => {
    const result = consumeNewSoundEvents([event("game_started")], -1);
    expect(result.events).toEqual([]);
    expect(result.cursor).toBe(1);
  });

  it("returns only appended events", () => {
    const log = [event("game_started"), event("moved")];
    expect(consumeNewSoundEvents(log, 1).events).toEqual([log[1]]);
    expect(consumeNewSoundEvents(log, 1).cursor).toBe(2);
  });
});

describe("large batch collapse", () => {
  it("compresses a flood of cues into the queued-sound window", () => {
    const events = Array.from({ length: 40 }, () => event("flare_drawn"));
    const cues = collapseSoundCues(soundCuesForEvents(events, "bea"));
    expect(cues).toHaveLength(MAX_QUEUED_SOUNDS);
    expect(cues[0].delayMs).toBe(0);
    expect(cues[cues.length - 1].delayMs).toBeLessThanOrEqual(
      (MAX_QUEUED_SOUNDS - 1) * EVENT_CUE_GAP_MS,
    );
  });

  it("keeps the game-over cue when sampling a large batch", () => {
    const events = [
      ...Array.from({ length: 40 }, () => event("flare_drawn")),
      event("game_over", { player_id: "bea" }),
    ];
    const cues = collapseSoundCues(soundCuesForEvents(events, "bea"));
    expect(cues[cues.length - 1].key).toBe("victory");
  });

  it("shrinks a sparse schedule that overshoots the queue window", () => {
    const events = [
      ...Array.from({ length: 12 }, () =>
        event("moved", { player_id: "bea", path: ["Earth", "Luna", "Mars"] }),
      ),
      event("flare_drawn"),
    ];
    const raw = soundCuesForEvents(events, "ada");
    expect(raw.length).toBeLessThanOrEqual(MAX_QUEUED_SOUNDS);
    expect(raw[raw.length - 1].delayMs).toBeGreaterThan(
      (MAX_QUEUED_SOUNDS - 1) * EVENT_CUE_GAP_MS,
    );
    const cues = collapseSoundCues(raw);
    expect(cues[cues.length - 1].delayMs).toBeLessThanOrEqual(
      (MAX_QUEUED_SOUNDS - 1) * EVENT_CUE_GAP_MS,
    );
  });

  it("leaves an ordinary turn's cues untouched", () => {
    const cues = soundCuesForEvents(
      [event("flare_drawn"), event("eliminated"), event("game_over")],
      "bea",
    );
    expect(collapseSoundCues(cues)).toEqual(cues);
  });
});

describe("queued sound bound", () => {
  it("keeps only the most recent cues once the queue is full", () => {
    configureSoundEffects({ enabled: true, volume: 0.8 });
    vi.useFakeTimers();
    const played: string[] = [];
    const play = vi
      .spyOn(window.HTMLMediaElement.prototype, "play")
      .mockImplementation(function (this: HTMLMediaElement) {
        played.push(this.src);
        return Promise.resolve();
      });
    try {
      for (let i = 0; i < MAX_QUEUED_SOUNDS + 4; i++) {
        playSoundEffect("credits-in", { delayMs: 1000 + i });
      }
      playSoundEffect("victory", { delayMs: 2000 });
      vi.runAllTimers();
      expect(played).toHaveLength(MAX_QUEUED_SOUNDS);
      expect(played[played.length - 1]).toContain("notification-success-pluck");
    } finally {
      play.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("UI sound gating", () => {
  it("does not play clicks while inactive", () => {
    configureSoundEffects({ enabled: true, volume: 0.8 });
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play");
    play.mockClear();
    const button = document.createElement("button");
    button.textContent = "Test";
    document.body.appendChild(button);
    let active = false;
    const uninstall = installUiSoundEffects(document, () => active);

    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(play).not.toHaveBeenCalled();

    active = true;
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(play).toHaveBeenCalledTimes(1);

    uninstall();
    button.remove();
    play.mockRestore();
  });
});

describe("sound assets", () => {
  it("ships each selected sound in Ogg and AAC formats", () => {
    for (const file of Object.values(SOUND_EFFECT_FILES)) {
      const id = path.basename(file).replace(/\.(ogg|m4a)$/, "");
      expect(existsSync(path.join("static", "sfx", `${id}.ogg`)), `${id}.ogg`).toBe(true);
      expect(existsSync(path.join("static", "sfx", `${id}.m4a`)), `${id}.m4a`).toBe(true);
    }
  });
});

describe("sound preferences", () => {
  it("uses defaults without a stored preference", () => {
    expect(loadSoundPreferences(storage())).toEqual({ enabled: true, volume: 0.8 });
  });

  it("sanitizes stored preferences", () => {
    const preferences = loadSoundPreferences(storage({
      [SOUND_PREFERENCES_KEY]: JSON.stringify({ enabled: false, volume: 42 }),
    }));
    expect(preferences).toEqual({ enabled: false, volume: 1 });
  });
});
