import type { BoardEdge } from "./boardLayout";

export type Adjacency = Map<string, string[]>;

export function buildAdjacency(edges: BoardEdge[]): Adjacency {
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    const list = adj.get(a) ?? [];
    if (!list.includes(b)) list.push(b);
    adj.set(a, list);
  };
  for (const edge of edges) {
    link(edge.from, edge.to);
    link(edge.to, edge.from);
  }
  return adj;
}

/** Shortest hop path between nodes (inclusive). Empty when already there or unreachable. */
export function shortestPath(adj: Adjacency, from: string, to: string): string[] {
  if (from === to) return [from];
  const queue: string[] = [from];
  const prev = new Map<string, string | null>([[from, null]]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    for (const next of adj.get(node) ?? []) {
      if (prev.has(next)) continue;
      prev.set(next, node);
      if (next === to) {
        const path: string[] = [];
        let walk: string | null = to;
        while (walk) {
          path.unshift(walk);
          walk = prev.get(walk) ?? null;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return [from, to];
}