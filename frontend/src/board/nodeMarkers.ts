import type { BoardNode, NodeKind } from "./board";

/** Deed-bearing bodies use spheres; facilities use their category icon. */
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
  return node.kind === "body" && Boolean(node.deed);
}

export function nodeImportanceRadius(node: BoardNode): number {
  if (node.start) return 16;
  if (node.kind === "station") return 13;
  if (node.deed) return 14;
  if (node.kind === "body") return 12;
  if (node.kind === "dock" || node.kind === "lab") return 11;
  if (node.kind === "well_orbit" || node.kind === "well_pull") return 8;
  if (node.kind === "space") return 7;
  return 9;
}

/** Icon scale factor on the map (paths are authored at ~14px). */
export const LOCATION_ICON_SCALE = 1.35;

/** Deed moons render smaller than their parent planets. */
export const MOON_BODY_DISK_RADIUS = 8 * LOCATION_ICON_SCALE;

const INNER_PLANET_DISK_RADIUS = 17;

const MOON_BODY_IDS = new Set([
  "Earth_Moon",
  "Mars_Phobos",
  "Mars_Deimos",
  "Pluto_Charon",
]);

/**
 * Drawn disk radius. Earth, Venus, and Mars are emphasized; moons share one size.
 */
export function bodyDiskRadius(node: BoardNode): number {
  if (node.id === "Earth" || node.id === "Venus" || node.id === "Mars") {
    return INNER_PLANET_DISK_RADIUS;
  }
  if (MOON_BODY_IDS.has(node.id)) return MOON_BODY_DISK_RADIUS;
  return nodeImportanceRadius(node);
}

/** Space lanes and gravity wells are smaller so route markers do not dominate the map. */
export const LANE_WELL_ICON_SCALE = 1;

export function locationIconScale(kind: NodeKind): number {
  if (kind === "space" || kind === "well_orbit" || kind === "well_pull") {
    return LANE_WELL_ICON_SCALE;
  }
  return LOCATION_ICON_SCALE;
}

/** Circle that rings an owned location, outside the icon, in node-local units. */
export function ownerRingRadius(node: BoardNode): number {
  if (usesDeedMarker(node) || node.start) return bodyDiskRadius(node) + 2.2;
  const scale = LOCATION_ICON_SCALE;
  switch (node.kind) {
    case "station":
      return 10.2 * scale + 2.6;
    case "dock":
      return 7.6 * scale + 2.6;
    case "lab":
      return 8.2 * scale + 2.6;
    default:
      return 8 * scale + 2.6;
  }
}

export const FUEL_DEPOT_PATH =
  "M-6.4,-6.8 V-14.6 H-2.5 V-17.2 H-4.7 V-20.4 H4.7 V-17.2 H2.5 V-14.6 H6.4 V-6.8 A6.4,4.2 0 0 1 -6.4,-6.8 Z";

/** Highest point of a marker, in node-local units, so badges can clear it. */
export function markerTop(node: BoardNode): number {
  if (usesDeedMarker(node) || node.start) return -bodyDiskRadius(node);
  const scale = LOCATION_ICON_SCALE;
  switch (node.kind) {
    case "station":
      return -8.6 * scale;
    case "dock":
      return -6.2 * scale;
    case "lab":
      return -5 * scale;
    case "body":
      return -8 * scale;
    case "space":
    case "well_orbit":
    case "well_pull":
      return -7.4 * locationIconScale(node.kind);
    default:
      return -7.4 * scale;
  }
}

/** Thin ring. The inner circle winds opposite the outer one so the hole stays open. */
const DONUT =
  "M0,-7.4 A7.4,7.4 0 1,1 0,7.4 A7.4,7.4 0 1,1 0,-7.4 M0,-5 A5,5 0 1,0 0,5 A5,5 0 1,0 0,-5";

/** Diagonal bar inscribed in the ring, so its corners do not poke past the rim. */
const WELL_BAR = "M-5.8,-4.2 L-4.2,-5.8 L5.8,4.2 L4.2,5.8 Z";

/** SVG path data for legible location icons (centered at 0,0). */
export function locationIconPath(kind: NodeKind, node: BoardNode): string | null {
  if (usesDeedMarker(node)) return null;
  switch (kind) {
    case "body":
      return "M0,-8 A8,8 0 1,1 0,8 A8,8 0 1,1 0,-8";
    case "station":
      // Pointed hexagonal habitat with long, thin solar wings.
      return "M0,-8.6 L4.4,-4.2 L4.4,4.2 L0,8.6 L-4.4,4.2 L-4.4,-4.2 Z M-10.2,-1.45 H10.2 V1.45 H-10.2 Z";
    case "dock":
      // Open docking collar: a thick ring with a berth at the top.
      return "M4.8,-5.8 A7.5,7.5 0 1,1 -4.8,-5.8 L-3,-3.5 A4.6,4.6 0 1,0 3,-3.5 Z";
    case "lab":
      // Observatory: a semicircular dome on a wider plinth.
      return "M-8,7.4 H8 V2.2 H5.6 V0.6 A5.6,5.6 0 0 0 -5.6,0.6 V2.2 H-8 Z";
    case "space":
      return DONUT;
    case "well_orbit":
    case "well_pull":
      return `${DONUT} ${WELL_BAR}`;
    default:
      return DONUT;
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
      return "#f06595";
    default:
      return "#868e96";
  }
}