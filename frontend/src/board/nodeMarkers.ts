import type { BoardNode, NodeKind } from "./board";
import markerArt from "./markerArt.json";

/** Deed-bearing bodies use spheres; facilities use their category icon. */
export const LOCATION_KINDS: NodeKind[] = [
  "body",
  "station",
  "dock",
  "lab",
  "space",
  "space_bar",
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
  if (node.kind === "well_orbit" || node.kind === "well_pull" || node.kind === "space_bar") return 8;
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
  if (kind === "space" || kind === "space_bar" || kind === "well_orbit" || kind === "well_pull") {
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

export const FUEL_DEPOT_PATH = markerArt.fuelDepotPath;

/** Ship silhouette; shared with the README banner generator. */
export const ROCKET_PATH = markerArt.rocketPath;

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
    case "space_bar":
    case "well_orbit":
    case "well_pull":
      return -7.4 * locationIconScale(node.kind);
    default:
      return -7.4 * scale;
  }
}

/** Thin ring. The inner circle winds opposite the outer one so the hole stays open. */
const DONUT = markerArt.donutPath;

/** Diagonal bar inscribed in the ring, so its corners do not poke past the rim. */
const WELL_BAR = markerArt.wellBarPath;

/** Long, slender horizontal bar, like the space bar of a keyboard. */
const SPACE_BAR = markerArt.spaceBarPath;

/** SVG path data for legible location icons (centered at 0,0). */
export function locationIconPath(kind: NodeKind, node: BoardNode): string | null {
  if (usesDeedMarker(node)) return null;
  switch (kind) {
    case "body":
      return markerArt.locationIcons.body;
    case "station":
      // Pointed hexagonal habitat with long, thin solar wings.
      return markerArt.locationIcons.station;
    case "dock":
      // Open docking collar: a thick ring with a berth at the top.
      return markerArt.locationIcons.dock;
    case "lab":
      // Observatory: a semicircular dome on a wider plinth.
      return markerArt.locationIcons.lab;
    case "space":
      return DONUT;
    case "space_bar":
      return SPACE_BAR;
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
      return markerArt.locationIconFills.body;
    case "station":
      return markerArt.locationIconFills.station;
    case "dock":
      return markerArt.locationIconFills.dock;
    case "lab":
      return markerArt.locationIconFills.lab;
    case "space":
      return markerArt.locationIconFills.space;
    case "space_bar":
      return markerArt.locationIconFills.spaceBar;
    case "well_orbit":
    case "well_pull":
      return markerArt.locationIconFills.well;
    default:
      return markerArt.locationIconFills.default;
  }
}