import type { BoardNode, NodeKind } from "./board";

/** Location kinds that use SVG icons when the node has no deed (deed `body` nodes use the deed marker). */
export const LOCATION_KINDS: NodeKind[] = [
  "body",
  "station",
  "dock",
  "lab",
  "space",
  "well_orbit",
  "well_pull",
];

export function usesDeedMarker(node: BoardNode): boolean {
  return Boolean(node.deed);
}

export function nodeImportanceRadius(node: BoardNode): number {
  if (node.start) return 16;
  if (node.kind === "station") return 13;
  if (node.deed) return 14;
  if (node.kind === "body") return 12;
  if (node.kind === "dock" || node.kind === "lab") return 11;
  if (node.kind === "well_orbit" || node.kind === "well_pull") return 9;
  if (node.kind === "space") return 8;
  return 9;
}

/** Icon scale factor on the map (paths are authored at ~14px). */
export const LOCATION_ICON_SCALE = 1.35;

/** SVG path data for legible location icons (centered at 0,0). */
export function locationIconPath(kind: NodeKind, node: BoardNode): string | null {
  if (usesDeedMarker(node)) return null;
  switch (kind) {
    case "body":
      return "M-8,0 A8,8 0 1,0 8,0 A8,8 0 1,0 -8,0 M-4,-1.5 A1.6,1.6 0 0,0 -4,2.5 A2.8,2.8 0 0,0 0,4 A3.2,3.2 0 0,0 4,1.5";
    case "station":
      return "M0,-9 L6.5,-2.5 L4,-2.5 L4,8 L-4,8 L-4,-2.5 L-6.5,-2.5 Z";
    case "dock":
      return "M-8,5 L8,5 L5.5,-5 L-5.5,-5 Z M-5,5 L5,5 L3,-2 L-3,-2 Z";
    case "lab":
      return "M-6.5,8 L6.5,8 L6.5,-3 L3,-3 L3,-8 L-3,-8 L-3,-3 L-6.5,-3 Z";
    case "space":
      return "M-7,0 L0,-5.5 L7,0 L0,5.5 Z M0,-5.5 L0,5.5";
    case "well_orbit":
      return "M0,-7 A7,7 0 1,1 0,7 A7,7 0 1,1 0,-7 M0,-3 A3,3 0 1,0 0,3 A3,3 0 1,0 0,-3";
    case "well_pull":
      return "M-5.5,7 L5.5,7 L0,-8 Z M0,-1 L0,7";
    default:
      return "M0,-7 A7,7 0 0,1 0,7 A7,7 0 0,1 0,-7";
  }
}

export function locationIconFill(kind: NodeKind): string {
  switch (kind) {
    case "body":
      return "#51cf66";
    case "station":
      return "#ff922b";
    case "dock":
      return "#74c0fc";
    case "lab":
      return "#b197fc";
    case "space":
      return "#adb5bd";
    case "well_orbit":
    case "well_pull":
      return "#ffd43b";
    default:
      return "#868e96";
  }
}