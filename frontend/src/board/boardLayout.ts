import layoutDoc from "./board_layout.json";
import { board, nodesById, type BoardNode, type GroupId } from "./board";
import { GROUP_COLORS } from "../config";
import { NODE_NAMES } from "./nodeNames";

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
}

export interface OrreryRing {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface OrreryLayoutMeta {
  orbit_squash: number;
  orbit_rx: Record<string, number>;
}

interface LayoutDocument {
  nodes: LayoutNode[];
  meta?: OrreryLayoutMeta;
  clusters?: Record<string, OrreryRing>;
  sat_rings?: Record<string, OrreryRing>;
}

export interface BoardEdge {
  from: string;
  to: string;
}

const NAMED_COLORS: Record<string, string> = {
  green: "#2f9e44",
  gold: "#f59f00",
  brown: "#8d7355",
  purple: "#9c36b5",
  red: "#e03131",
  orange: "#fd7e14",
  yellow: "#fab005",
  blue: "#339af0",
  cyan: "#15aabf",
  gray: "#868e96",
  grey: "#868e96",
  white: "#dee2e6",
};

export const PLAYER_SHIP_COLORS: Record<string, string> = {
  ada: "#fa5252",
  bea: "#4dabf7",
  cy: "#51cf66",
  dee: "#ff922b",
};

const DEFAULT_SHIP_COLOR = "#e9ecef";

function parseLayoutNodes(nodes: unknown): LayoutNode[] {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new Error("board layout nodes missing");
  }
  return nodes.map((row) => {
    if (!row || typeof row !== "object") throw new Error("layout node invalid");
    const { id, x, y } = row as { id?: unknown; x?: unknown; y?: unknown };
    if (typeof id !== "string" || !Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`layout node ${String(id)} invalid`);
    }
    return { id, x: Number(x), y: Number(y) };
  });
}

function parseRingMap(raw: unknown): Record<string, OrreryRing> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, OrreryRing> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const { cx, cy, rx, ry } = value as OrreryRing;
    if ([cx, cy, rx, ry].every((n) => Number.isFinite(n))) {
      out[key] = { cx: Number(cx), cy: Number(cy), rx: Number(rx), ry: Number(ry) };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function parseLayoutDocument(data: unknown): LayoutDocument {
  if (!data || typeof data !== "object") throw new Error("board layout must be an object");
  const doc = data as LayoutDocument;
  const nodes = parseLayoutNodes(doc.nodes);
  const metaRaw = (doc as { meta?: unknown }).meta;
  let meta: OrreryLayoutMeta | undefined;
  if (metaRaw && typeof metaRaw === "object") {
    const squash = (metaRaw as OrreryLayoutMeta).orbit_squash;
    const orbitRx = (metaRaw as OrreryLayoutMeta).orbit_rx;
    if (Number.isFinite(squash) && orbitRx && typeof orbitRx === "object") {
      meta = { orbit_squash: Number(squash), orbit_rx: orbitRx };
    }
  }
  return {
    nodes,
    meta,
    clusters: parseRingMap((doc as LayoutDocument).clusters),
    sat_rings: parseRingMap((doc as LayoutDocument).sat_rings),
  };
}

export function parseLayout(data: unknown): LayoutNode[] {
  return parseLayoutDocument(data).nodes;
}

const layoutDocument = parseLayoutDocument(layoutDoc);

export const boardLayout: LayoutNode[] = layoutDocument.nodes;
export const orreryLayoutMeta = layoutDocument.meta;
export const orreryMoonClusters = layoutDocument.clusters;
export const orrerySatRings = layoutDocument.sat_rings;

/** Layout generator enforces this minimum center-to-center gap (see tools/orrery-layout/layout.py). */
export const LAYOUT_MIN_NODE_DISTANCE = 28;

export const layoutById = (): Map<string, LayoutNode> =>
  new Map(boardLayout.map((node) => [node.id, node]));

function orient2d(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

export interface LayoutEdgeCrossing {
  a: BoardEdge;
  b: BoardEdge;
}

/** Undirected edges that cross at a point interior to both segments (shared endpoints OK). */
export interface LayoutNodesTooClose {
  a: string;
  b: string;
  distance: number;
}

export function findLayoutNodesTooClose(
  minDistance = LAYOUT_MIN_NODE_DISTANCE,
  coords: Map<string, LayoutNode> = layoutById(),
): LayoutNodesTooClose[] {
  const ids = [...coords.keys()];
  const tooClose: LayoutNodesTooClose[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = coords.get(ids[i])!;
      const b = coords.get(ids[j])!;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance < minDistance) {
        tooClose.push({ a: ids[i], b: ids[j], distance });
      }
    }
  }
  return tooClose;
}

export function findLayoutEdgeCrossings(
  coords: Map<string, LayoutNode> = layoutById(),
  edges: BoardEdge[] = buildBoardEdges(),
): LayoutEdgeCrossing[] {
  const crossings: LayoutEdgeCrossing[] = [];
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const e1 = edges[i];
      const e2 = edges[j];
      if (e1.from === e2.from || e1.from === e2.to || e1.to === e2.from || e1.to === e2.to) {
        continue;
      }
      const a = coords.get(e1.from);
      const b = coords.get(e1.to);
      const c = coords.get(e2.from);
      const d = coords.get(e2.to);
      if (!a || !b || !c || !d) continue;
      const o1 = orient2d(a.x, a.y, b.x, b.y, c.x, c.y);
      const o2 = orient2d(a.x, a.y, b.x, b.y, d.x, d.y);
      const o3 = orient2d(c.x, c.y, d.x, d.y, a.x, a.y);
      const o4 = orient2d(c.x, c.y, d.x, d.y, b.x, b.y);
      if (o1 * o2 < 0 && o3 * o4 < 0) {
        crossings.push({ a: e1, b: e2 });
      }
    }
  }
  return crossings;
}

export function buildBoardEdges(nodes: BoardNode[] = board.nodes): BoardEdge[] {
  const edges: BoardEdge[] = [];
  const seen = new Set<string>();
  for (const node of nodes) {
    for (const nextId of node.next) {
      const key = [node.id, nextId].sort().join("\0");
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: node.id, to: nextId });
    }
  }
  return edges;
}

export function layoutViewBox(padding = 40): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of boardLayout) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x);
    maxY = Math.max(maxY, node.y);
  }
  return `${minX - padding} ${minY - padding} ${maxX - minX + padding * 2} ${maxY - minY + padding * 2}`;
}

export function groupColor(group: GroupId | string | undefined): string {
  if (!group) return "#495057";
  const named = GROUP_COLORS[group as GroupId] ?? group;
  return NAMED_COLORS[named.toLowerCase()] ?? named;
}

export function playerShipColor(playerId: string): string {
  return PLAYER_SHIP_COLORS[playerId] ?? DEFAULT_SHIP_COLOR;
}

export function nodeDisplayLabel(node: BoardNode): string {
  if (node.kind === "space") {
    const parts = node.id.split("_");
    if (parts[0] === "Space" && parts.length >= 3) {
      return parts.slice(1).join("·");
    }
    return node.id.replace(/^Space_/, "").replaceAll("_", " ");
  }
  if (node.kind === "well_orbit" || node.kind === "well_pull") {
    return node.id.replace(/^Well_/, "W·").replaceAll("_", " ");
  }
  const name = NODE_NAMES[node.id] ?? node.id;
  if (name.length <= 16) return name;
  return name.replace(/\s+/g, "\u2009");
}

export function assertLayoutCoversBoard(): void {
  const coords = layoutById();
  const ids = nodesById();
  for (const id of ids.keys()) {
    if (!coords.has(id)) {
      throw new Error(`layout missing coordinates for ${id}`);
    }
  }
  if (boardLayout.length !== ids.size) {
    throw new Error(`layout has ${boardLayout.length} nodes, board has ${ids.size}`);
  }
}

assertLayoutCoversBoard();