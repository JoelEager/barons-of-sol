import type { GroupId } from "./board";
import { orreryMoonClusters, type OrreryRing } from "./boardLayout";

interface GasGiantOrbit {
  id: GroupId;
  name: string;
  /** Moon-orbit nodes. Phoebe is routed from Venus and is not part of Saturn's ring fit. */
  nodes: string[];
}

/** Fixed disc radius inside the moon ring (tilted-orrery layout). */
const GIANT_DISC_R: Record<"Jupiter" | "Saturn" | "Uranus" | "Neptune", number> = {
  Jupiter: 40,
  Saturn: 34,
  Uranus: 25,
  Neptune: 25,
};

export const GAS_GIANT_ORBITS: GasGiantOrbit[] = [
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

export const SOL_MARKER = { cx: 0, cy: 0, r: 69 };

export interface GasGiantMarker {
  id: GroupId;
  name: string;
  cx: number;
  cy: number;
  r: number;
}

export function gasGiantMarkers(
  clusters: Record<string, OrreryRing> = orreryMoonClusters,
): GasGiantMarker[] {
  return GAS_GIANT_ORBITS.map((giant) => {
    const cluster = clusters[giant.id];
    if (!cluster) throw new Error(`orrery cluster missing for ${giant.id}`);
    const discR = GIANT_DISC_R[giant.id as keyof typeof GIANT_DISC_R];
    return {
      id: giant.id,
      name: giant.name,
      cx: cluster.cx,
      cy: cluster.cy,
      r: discR,
    };
  });
}