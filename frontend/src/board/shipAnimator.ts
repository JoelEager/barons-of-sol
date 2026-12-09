import { playSoundEffect } from "../audio/soundEffects";
import type { DeedRow, GameEvent, PlayerRow } from "../api";
import {
  deedStateBeforeArrival,
  moveEventIndex,
  sortMovesByEventOrder,
} from "../deeds/deedPlayback";
import {
  hopDurationMs,
  hopPath,
  reserveShipOrigins,
  sleepWhileVisible,
  type ShipPose,
} from "./shipMotion";

interface ShipAnimatorOptions {
  getPlayers: () => PlayerRow[];
  getEvents: () => GameEvent[];
  getDeeds: () => Record<string, DeedRow>;
  getShipPoses: () => Record<string, ShipPose>;
  setShipPoses: (poses: Record<string, ShipPose>) => void;
  isMotionPaused: () => boolean;
  setPlaybackDeeds: (deeds: Record<string, DeedRow> | null) => void;
  setAnimatingPlayerId: (playerId: string) => void;
  onAnimationPlayerChange?: (playerId: string) => void;
}

export function createShipAnimator({
  getPlayers,
  getEvents,
  getDeeds,
  getShipPoses,
  setShipPoses,
  isMotionPaused,
  setPlaybackDeeds,
  setAnimatingPlayerId,
  onAnimationPlayerChange,
}: ShipAnimatorOptions) {
  let knownNodes: Record<string, string> = {};
  let animating = false;
  let currentAnimatingPlayerId = "";

  function setCurrentAnimatingPlayer(playerId: string) {
    currentAnimatingPlayerId = playerId;
    setAnimatingPlayerId(playerId);
    onAnimationPlayerChange?.(playerId);
  }

  function snapToPlayers(origins: Record<string, string> = {}) {
    const poses: Record<string, ShipPose> = {};
    const known: Record<string, string> = {};
    for (const player of getPlayers()) {
      if (player.eliminated || !player.node_id) continue;
      const nodeId = origins[player.id] ?? player.node_id;
      poses[player.id] = { nodeId, hopping: false };
      known[player.id] = nodeId;
    }
    setShipPoses(poses);
    knownNodes = known;
  }

  function flownPath(playerId: string, from: string, to: string): string[] | null {
    const events = getEvents();
    const index = moveEventIndex(events, { playerId, from, to });
    return index >= 0 ? (events[index].path ?? null) : null;
  }

  async function animateChange(playerId: string, from: string, to: string) {
    const path = hopPath(from, to, flownPath(playerId, from, to));
    const hopMs = hopDurationMs(path.length - 1);
    setShipPoses({ ...getShipPoses(), [playerId]: { nodeId: from, hopping: true } });
    for (let i = 1; i < path.length; i++) {
      await sleepWhileVisible(hopMs, isMotionPaused);
      setShipPoses({ ...getShipPoses(), [playerId]: { nodeId: path[i], hopping: true } });
    }
    setShipPoses({ ...getShipPoses(), [playerId]: { nodeId: to, hopping: false } });
    if (path.length > 1) playSoundEffect("ship-move", { volumeScale: 0.72 });
    knownNodes[playerId] = to;
  }

  function sync(currentPlayers = getPlayers()) {
    const list = currentPlayers;
    // A hidden tab settles moves at once so the next turn isn't blocked on animation.
    const { poses, moves } = reserveShipOrigins(
      getShipPoses(),
      list,
      knownNodes,
      animating || isMotionPaused(),
    );
    setShipPoses(poses);
    if (moves.length === 0 || animating) {
      if (moves.length > 0) snapToPlayers();
      return;
    }

    const orderedMoves = sortMovesByEventOrder(moves, getEvents());
    void (async () => {
      animating = true;
      try {
        for (const change of orderedMoves) {
          setCurrentAnimatingPlayer(change.playerId);
          setPlaybackDeeds(deedStateBeforeArrival(getDeeds(), getEvents(), change));
          await animateChange(change.playerId, change.from, change.to);
        }
      } finally {
        animating = false;
        setCurrentAnimatingPlayer("");
        setPlaybackDeeds(null);
      }
      const { poses: settled, moves: follow } = reserveShipOrigins(
        getShipPoses(),
        list,
        knownNodes,
        false,
      );
      setShipPoses(settled);
      if (follow.length > 0) snapToPlayers();
    })();
  }

  function destroy() {
    animating = false;
    if (currentAnimatingPlayerId) setCurrentAnimatingPlayer("");
  }

  return { snapToPlayers, sync, destroy };
}
