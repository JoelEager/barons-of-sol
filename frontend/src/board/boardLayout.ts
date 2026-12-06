import layoutDoc from "./board_layout.json";
import { board, nodesById, type BoardNode, type GroupId } from "./board";
import { GROUP_COLORS } from "../config";
import { NODE_NAMES } from "./nodeNames";

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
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

export function parseLayout(data: unknown): LayoutNode[] {
  if (!data || typeof data !== "object") throw new Error("board layout must be an object");
  const nodes = (data as { nodes?: unknown }).nodes;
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

export const boardLayout: LayoutNode[] = parseLayout(layoutDoc);

export const layoutById = (): Map<string, LayoutNode> =>
  new Map(boardLayout.map((node) => [node.id, node]));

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