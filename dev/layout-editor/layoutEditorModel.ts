import layoutDocJson from "../../frontend/src/board/board_layout.json";
import { board, type BoardNode } from "../../frontend/src/board/board";
import {
  buildBoardEdges,
  parseLayoutDocument,
  type LayoutNode,
  type OrreryRing,
} from "../../frontend/src/board/boardLayout";
import type { Viewport } from "../../frontend/src/board/boardViewport";
import { GAS_GIANT_ORBITS } from "../../frontend/src/board/gasGiants";

export type Point = { x: number; y: number };
export type Positions = Record<string, Point>;

export const initialDoc = parseLayoutDocument(JSON.parse(JSON.stringify(layoutDocJson)));
export const initialMeta = (layoutDocJson as { meta?: Record<string, unknown> }).meta ?? {};
export const initialPositions = positionsFromDocument(initialDoc.nodes);
export const edges = buildBoardEdges(board.nodes);
export const directionEdges = board.nodes.flatMap((node) =>
  node.next.map((to) => ({ from: node.id, to })),
);
export const orbitSquash = initialDoc.meta?.orbit_squash ?? 0.5;
export const planetOrbits = Object.entries(initialDoc.meta?.orbit_rx ?? {});
export const planetOrbitById = new Map(
  planetOrbits
    .filter(([name]) => board.nodes.some((node) => node.id === name))
    .map(([name, rx]) => [name, { rx: Number(rx), ry: Number(rx) * orbitSquash }]),
);
export const initialClusters = initialDoc.clusters ?? {};

export const PREVIEW_PLAYERS = [
  { id: "ada", name: "Ada" },
  { id: "bea", name: "Bea" },
  { id: "cy", name: "Cy" },
  { id: "dee", name: "Dee" },
];

export function positionsFromDocument(nodes: LayoutNode[]): Positions {
  return Object.fromEntries(nodes.map((node) => [node.id, { x: node.x, y: node.y }]));
}

export function copyPositions(source: Positions): Positions {
  return Object.fromEntries(
    Object.entries(source).map(([id, point]) => [id, { x: point.x, y: point.y }]),
  );
}

export function positionsFingerprint(source: Positions): string {
  return board.nodes
    .map((node) => {
      const point = source[node.id];
      return `${node.id}:${point?.x ?? 0},${point?.y ?? 0}`;
    })
    .join("|");
}

export function computeClusters(pos: Positions): Record<string, OrreryRing> {
  const out: Record<string, OrreryRing> = {};
  for (const giant of GAS_GIANT_ORBITS) {
    const points = giant.nodes.map((id) => pos[id]).filter(Boolean);
    if (points.length === 0) continue;
    const baseline = initialClusters[giant.id];
    const unchanged = giant.nodes.every((id) => {
      const before = initialPositions[id];
      const now = pos[id];
      return before && now && before.x === now.x && before.y === now.y;
    });
    if (baseline && unchanged) {
      out[giant.id] = { ...baseline };
      continue;
    }
    const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    let rx: number;
    let ry: number;
    if (baseline) {
      const scale = Math.max(
        ...points.map((point) => Math.hypot((point.x - cx) / baseline.rx, (point.y - cy) / baseline.ry)),
      );
      rx = baseline.rx * scale;
      ry = baseline.ry * scale;
    } else {
      rx = Math.max(1, ...points.map((point) => Math.abs(point.x - cx)));
      ry = Math.max(1, ...points.map((point) => Math.abs(point.y - cy)));
    }
    out[giant.id] = { cx, cy, rx, ry };
  }
  return out;
}

export function fitViewportFor(
  pos: Positions,
  padding = 48,
  size?: { width: number; height: number },
): Viewport {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of Object.values(pos)) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const base = {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2,
  };
  if (!size || size.width <= 0 || size.height <= 0) return base;
  const scale = Math.max(base.width / size.width, base.height / size.height);
  const width = scale * size.width;
  const height = scale * size.height;
  const cx = base.x + base.width / 2;
  const cy = base.y + base.height / 2;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

export function aspectMatchedViewport(
  current: Viewport,
  size: { width: number; height: number },
): Viewport {
  if (size.width <= 0 || size.height <= 0) return current;
  const height = current.width * (size.height / size.width);
  const cx = current.x + current.width / 2;
  const cy = current.y + current.height / 2;
  return { x: cx - current.width / 2, y: cy - height / 2, width: current.width, height };
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function projectToOrbit(nodeId: string, point: Point): Point {
  const orbit = planetOrbitById.get(nodeId);
  if (!orbit) return point;
  const norm = Math.hypot(point.x / orbit.rx, point.y / orbit.ry);
  if (norm === 0) return point;
  return { x: round1(point.x / norm), y: round1(point.y / norm) };
}

export function computeEdgeLengthStats(positions: Positions) {
  let min = Infinity;
  let max = 0;
  let total = 0;
  let count = 0;
  for (const edge of edges) {
    const a = positions[edge.from];
    const b = positions[edge.to];
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    min = Math.min(min, length);
    max = Math.max(max, length);
    total += length;
    count += 1;
  }
  return count ? { min, mean: total / count, max } : null;
}

export function computeMapBounds(positions: Positions) {
  const points = Object.values(positions);
  if (points.length === 0) return null;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  return { width, height, aspect: width / height };
}

export function computeRouteClearance(positions: Positions, nodes: BoardNode[]) {
  let best: { edge: { from: string; to: string }; nodeId: string; distance: number } | null = null;
  for (const edge of edges) {
    const a = positions[edge.from];
    const b = positions[edge.to];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) continue;
    for (const node of nodes) {
      if (node.id === edge.from || node.id === edge.to) continue;
      const point = positions[node.id];
      if (!point) continue;
      const t = Math.max(
        0,
        Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared),
      );
      const distance = Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
      if (!best || distance < best.distance) {
        best = { edge, nodeId: node.id, distance };
      }
    }
  }
  return best;
}

export function layoutPayload(
  positions: Positions,
  clusters: Record<string, OrreryRing>,
  crossingCount: number,
) {
  const clusterIds = [
    ...Object.keys(initialClusters),
    ...Object.keys(clusters).filter((id) => !(id in initialClusters)),
  ];
  const clusterPayload = Object.fromEntries(
    clusterIds.filter((id) => clusters[id]).map((id) => [
      id,
      {
        cx: round1(clusters[id].cx),
        cy: round1(clusters[id].cy),
        rx: round1(clusters[id].rx),
        ry: round1(clusters[id].ry),
      },
    ]),
  );
  return {
    source: "Hand-edited solar-system layout (Sun at 0,0; +x right, +y down). Positions only; graph topology unchanged.",
    meta: {
      ...initialMeta,
      crossings: crossingCount,
    },
    clusters: clusterPayload,
    nodes: board.nodes.map((node) => ({
      id: node.id,
      x: round1(positions[node.id].x),
      y: round1(positions[node.id].y),
    })),
  };
}
