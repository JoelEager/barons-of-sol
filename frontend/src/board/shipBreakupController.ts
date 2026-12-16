import type { GameEvent, PlayerRow } from "../api";
import { playSoundEffect } from "../audio/soundEffects";
import {
  eliminationBreakupTriggersForEvents,
  shouldAnimateEliminationBreakup,
} from "./eliminationBreakupModel";
import { runShipBreakupPreview } from "./shipBreakupPreview";
import type { ShipPose } from "./shipMotion";

export interface BreakupEntry {
  key: string;
  playerId: string;
  nodeId: string;
  /** pending = cue delay or doomed flight, ship still drawn; wreck = ship hidden + wreck animating; holding = post-wreck hold (preview only). */
  phase: "pending" | "wreck" | "holding";
  /** True once the elimination sound cue's scheduled delay has elapsed. */
  wreckReady: boolean;
  /** Preview entries are released by the preview restore, not the wreck's onDone. */
  preview: boolean;
  x: number;
  y: number;
  seed: number;
}

interface ShipBreakupControllerOptions {
  getBreakups: () => BreakupEntry[];
  setBreakups: (next: BreakupEntry[]) => void;
  getShipPose: (playerId: string) => ShipPose | undefined;
  getPlayers: () => PlayerRow[];
  /** Ring-slot position for the wreck, or null when the node is not on the map. */
  placeWreck: (entry: BreakupEntry) => { x: number; y: number } | null;
  syncShips: () => void;
}

/** Log cursor, cue timers, and dev preview for ship-breakup wrecks. */
export function createShipBreakupController({
  getBreakups,
  setBreakups,
  getShipPose,
  getPlayers,
  placeWreck,
  syncShips,
}: ShipBreakupControllerOptions) {
  let logGameId = "";
  let logCursor = -1;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let previewCancel: (() => void) | null = null;
  let previewSequence = 0;

  function clearPreview() {
    previewCancel?.();
    previewCancel = null;
    setBreakups(getBreakups().filter((breakup) => !breakup.preview));
  }

  /** Moves a breakup entry to its ship's ring slot and starts the wreck. */
  function startWreck(key: string) {
    const breakup = getBreakups().find((row) => row.key === key);
    if (!breakup) return;
    const placed = placeWreck(breakup);
    if (!placed) {
      setBreakups(getBreakups().filter((row) => row.key !== key));
      return;
    }
    breakup.x = placed.x;
    breakup.y = placed.y;
    breakup.phase = "wreck";
  }

  function consumeLog(events: GameEvent[], gameId: string, viewerId: string) {
    if (logGameId !== gameId) {
      logGameId = gameId;
      logCursor = events.length;
      return;
    }
    const previousCursor = logCursor;
    if (previousCursor < 0 || previousCursor > events.length) {
      logCursor = events.length;
      return;
    }
    const appended = events.slice(previousCursor);
    logCursor = events.length;
    if (appended.length === 0) return;
    const priorEvent = previousCursor > 0 ? events[previousCursor - 1] : undefined;
    const triggers = eliminationBreakupTriggersForEvents(
      appended,
      viewerId,
      priorEvent ? [priorEvent] : [],
      previousCursor,
    );
    if (
      !shouldAnimateEliminationBreakup(
        triggers.length,
        typeof document !== "undefined" && document.hidden,
      )
    ) {
      return;
    }
    const trigger = triggers[0];
    const key = `breakup-${trigger.logIndex}-${trigger.playerId}`;
    setBreakups([
      ...getBreakups(),
      {
        key,
        playerId: trigger.playerId,
        nodeId: trigger.nodeId,
        phase: "pending",
        wreckReady: false,
        preview: false,
        x: 0,
        y: 0,
        seed: trigger.logIndex,
      },
    ]);
    // With a pending breakup the animator flies the eliminated ship to the
    // node it loses on; the wreck waits for that flight and the cue delay.
    syncShips();
    const timer = setTimeout(() => {
      const entry = getBreakups().find((row) => row.key === key);
      if (entry) entry.wreckReady = true;
    }, trigger.delayMs);
    timers.push(timer);
  }

  function advanceReadyWrecks() {
    for (const breakup of getBreakups()) {
      if (breakup.preview || breakup.phase !== "pending" || !breakup.wreckReady) continue;
      const pose = getShipPose(breakup.playerId);
      if (pose && (pose.nodeId !== breakup.nodeId || pose.hopping)) continue;
      startWreck(breakup.key);
    }
  }

  function preview(playerId: string) {
    const player = getPlayers().find((row) => row.id === playerId);
    if (!player || player.eliminated || !player.node_id) return;

    const sequence = ++previewSequence;
    clearPreview();
    previewSequence = sequence;
    const wreckKey = `preview-breakup-${sequence}-${playerId}`;
    const nodeId = player.node_id;

    previewCancel = runShipBreakupPreview({
      onHideShipAndBreakup: () => {
        if (previewSequence !== sequence) return;
        setBreakups([
          ...getBreakups(),
          {
            key: wreckKey,
            playerId,
            nodeId,
            phase: "wreck",
            wreckReady: false,
            preview: true,
            x: 0,
            y: 0,
            seed: sequence,
          },
        ]);
        startWreck(wreckKey);
        playSoundEffect("elimination");
      },
      onRestoreShip: () => {
        if (previewSequence !== sequence) return;
        setBreakups(getBreakups().filter((breakup) => breakup.key !== wreckKey));
        previewCancel = null;
      },
    });
  }

  function destroy() {
    clearPreview();
    for (const timer of timers) clearTimeout(timer);
    timers.length = 0;
  }

  return { consumeLog, advanceReadyWrecks, preview, destroy };
}
