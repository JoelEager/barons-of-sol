import type { GroupId } from "./board";
import { layoutById, type LayoutNode } from "./boardLayout";

interface GasGiantOrbit {
  id: GroupId;
  name: string;
  /** Moon-orbit nodes. The gravity-well exit is left out so it does not pull the center. */
  nodes: string[];
}

/** Room left between the disk edge and the nearest orbit icon. */
const ORBIT_CLEARANCE = 34;

/** Applied after the orbit fit so every giant sits a little smaller in its ring. */
const GIANT_SCALE = 0.86;

const GAS_GIANT_ORBITS: GasGiantOrbit[] = [
  {
    id: "Jupiter",
    name: "Jupiter",
    nodes: [
      "Jupiter_Io",
      "Dock_Jupiter",
      "Space_Jupiter_1",
      "Jupiter_Elara",
      "Jupiter_Callisto",
      "Station_2",
      "Jupiter_Thebe",
      "Space_Jupiter_2",
      "Jupiter_Metis",
      "Jupiter_Ganymede",
      "Lab_Jupiter",
      "Jupiter_Himalia",
      "Jupiter_Europa",
      "Jupiter_Amalthea",
      "Jupiter_Adrastea",
    ],
  },
  {
    id: "Saturn",
    name: "Saturn",
    nodes: [
      "Saturn_Phoebe",
      "Saturn_Mimas",
      "Dock_Saturn",
      "Saturn_Dione",
      "Space_Saturn_1",
      "Saturn_Iapetus",
      "Saturn_Rhea",
      "Saturn_Tethys",
      "Station_6",
      "Saturn_Janus",
      "Saturn_Enceladus",
      "Lab_Saturn",
      "Saturn_Hyperion",
      "Saturn_Titan",
      "Station_7",
    ],
  },
  {
    id: "Uranus",
    name: "Uranus",
    nodes: [
      "Uranus_Miranda",
      "Dock_Uranus",
      "Uranus_Umbriel",
      "Uranus_Oberon",
      "Uranus_Puck",
      "Lab_Uranus",
      "Space_Uranus_1",
      "Uranus_Ariel",
      "Station_4",
      "Uranus_Titania",
    ],
  },
  {
    id: "Neptune",
    name: "Neptune",
    nodes: [
      "Neptune_Nereid",
      "Space_Neptune_1",
      "Dock_Neptune",
      "Space_Neptune_2",
      "Lab_Neptune",
      "Space_Neptune_3",
      "Neptune_Triton",
      "Station_9",
      "Space_Neptune_4",
      "Space_Neptune_5",
    ],
  },
];

export const SOL_MARKER = { cx: 580, cy: 560, r: 118 };

export interface GasGiantMarker {
  id: GroupId;
  name: string;
  cx: number;
  cy: number;
  r: number;
}

export function gasGiantMarkers(
  positions: Map<string, LayoutNode> = layoutById(),
): GasGiantMarker[] {
  return GAS_GIANT_ORBITS.map((giant) => {
    const points = giant.nodes.map((id) => {
      const point = positions.get(id);
      if (!point) throw new Error(`orbit node missing from layout: ${id}`);
      return point;
    });
    const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    const nearest = Math.min(...points.map((point) => Math.hypot(point.x - cx, point.y - cy)));
    const r = giant.id === "Jupiter"
      ? SOL_MARKER.r * 0.78
      : (nearest - ORBIT_CLEARANCE) * GIANT_SCALE;
    return { id: giant.id, name: giant.name, cx, cy, r };
  }).map((marker, _index, markers) => {
    const uranus = markers.find((item) => item.id === "Uranus");
    return marker.id === "Neptune" && uranus ? { ...marker, r: uranus.r } : marker;
  });
}
