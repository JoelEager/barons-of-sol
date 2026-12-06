export const HOP_MS = 250;
export const LONG_MOVE_MS = 1800;
export const FASTEST_HOP_MS = 70;

export function hopDurationMs(hopCount: number): number {
  if (hopCount <= 0) return HOP_MS;
  return Math.max(FASTEST_HOP_MS, Math.min(HOP_MS, Math.ceil(LONG_MOVE_MS / hopCount)));
}

export interface ShipPose {
  nodeId: string;
  hopping: boolean;
}

export interface PositionChange {
  playerId: string;
  from: string;
  to: string;
}

export function detectPositionChanges(
  previous: Record<string, string>,
  players: { id: string; node_id: string; eliminated?: boolean }[],
): PositionChange[] {
  const changes: PositionChange[] = [];
  for (const player of players) {
    if (player.eliminated) continue;
    const from = previous[player.id];
    const to = player.node_id;
    if (!to) continue;
    if (from && from !== to) {
      changes.push({ playerId: player.id, from, to });
    }
  }
  return changes;
}

/**
 * The endpoint from which a ship is drawn before its route is advanced.
 * Reserve this position while a move is pending so a snapshot that already
 * contains the destination cannot render a teleport before the first hop.
 */
export function reserveShipOrigins(
  current: Record<string, ShipPose>,
  players: { id: string; node_id: string; eliminated?: boolean }[],
  known: Record<string, string>,
  settleImmediately: boolean,
): { poses: Record<string, ShipPose>; moves: PositionChange[] } {
  const poses = { ...current };
  const moves: PositionChange[] = [];
  for (const player of players) {
    if (player.eliminated || !player.node_id) continue;
    const previous = known[player.id];
    if (!previous) {
      known[player.id] = player.node_id;
      poses[player.id] = { nodeId: player.node_id, hopping: false };
      continue;
    }
    if (previous === player.node_id) continue;
    if (settleImmediately) {
      known[player.id] = player.node_id;
      poses[player.id] = { nodeId: player.node_id, hopping: false };
      continue;
    }
    // Keep drawing the ship at its old node. The animation advances this
    // pose and owns `known` until it has reached the destination.
    poses[player.id] = { nodeId: previous, hopping: true };
    moves.push({ playerId: player.id, from: previous, to: player.node_id });
  }
  return { poses, moves };
}

export function shouldSnapMoves(changeCount: number, animating: boolean, queued: number): boolean {
  return changeCount > 1 || (animating && queued > 0);
}

export async function animateHopPath(
  path: string[],
  onStep: (nodeId: string) => void,
  hopMs: number,
): Promise<void> {
  if (path.length <= 1) return;
  for (let i = 1; i < path.length; i++) {
    onStep(path[i]);
    await sleep(hopMs);
  }
}

/**
 * The server's route, origin and destination included. A missing route is
 * a direct hop: inventing intermediate nodes can take the wrong orbit lane.
 */
export function hopPath(
  from: string,
  to: string,
  serverPath?: readonly string[] | null,
): string[] {
  if (
    serverPath &&
    serverPath.length >= 2 &&
    serverPath[0] === from &&
    serverPath[serverPath.length - 1] === to
  ) {
    return [...serverPath];
  }
  return [from, to];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Like sleep, but only counts time while isPaused() is false. */
export async function sleepWhileVisible(ms: number, isPaused: () => boolean): Promise<void> {
  let remaining = ms;
  while (remaining > 0) {
    while (isPaused()) {
      await sleep(32);
    }
    const slice = Math.min(remaining, 32);
    await sleep(slice);
    if (!isPaused()) {
      remaining -= slice;
    }
  }
}

/** Hash player id to a stable bob phase delay in seconds. */
export function bobDelayForPlayer(playerId: string): number {
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = (hash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  return (hash % 180) / 100;
}