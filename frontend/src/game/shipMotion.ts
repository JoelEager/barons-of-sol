import { shortestPath, type Adjacency } from "./shipGraph";

export const HOP_MS = 250;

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

export function shouldSnapMoves(changeCount: number, animating: boolean, queued: number): boolean {
  return changeCount > 1 || (animating && queued > 0);
}

export async function animateHopPath(
  adj: Adjacency,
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

export function hopPath(adj: Adjacency, from: string, to: string): string[] {
  const path = shortestPath(adj, from, to);
  if (path.length === 0) return [to];
  if (path[0] !== from) return [from, ...path];
  return path;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Hash player id to a stable bob phase delay in seconds. */
export function bobDelayForPlayer(playerId: string): number {
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = (hash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  return (hash % 180) / 100;
}