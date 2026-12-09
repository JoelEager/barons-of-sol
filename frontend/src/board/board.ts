// Types for backend/data/board.json, the only copy of the flight map.
// Python loads that file in backend/board.py. This module checks the same
// bytes at runtime so a shape change fails `npm test` and `npm run check`.

import raw from "../../../backend/data/board.json";

export type NodeKind =
  | "body"
  | "dock"
  | "lab"
  | "space_bar"
  | "station"
  | "space"
  | "well_orbit"
  | "well_pull";

export type GroupId =
  | "Earth"
  | "Mercury"
  | "Venus"
  | "Mars"
  | "Jupiter"
  | "Saturn"
  | "Uranus"
  | "Neptune"
  | "Pluto"
  | "Labs"
  | "Docks"
  | "Stations";

type BonusType = "credits" | "free_station";

export interface Deed {
  price: number;
  group: GroupId;
  /**
   * Credits owed, indexed by how many deeds in the group the owner holds.
   * Absent when the deed charges no rent (Trader Stations).
   */
  rent?: number[];
  /**
   * Credits charged per Fusion Pellet, indexed the same way.
   * Empty when the deed does not sell pellets (research labs).
   */
  fuel: number[];
}

interface Bonus {
  type: BonusType;
  amount: number;
}

export interface BoardNode {
  id: string;
  kind: NodeKind;
  /** Exit lane first. A second id is the orbit lane. */
  next: string[];
  start: boolean;
  deed?: Deed;
  bonus?: Bonus;
}

interface BoardRules {
  startCredits: number;
  startFuel: number;
  maxFuel: number;
  startStations: number;
  totalStations: number;
  stationPrice: number;
  passEarthCredits: number;
  landEarthCredits: number;
  earthFuelPrice: number;
  /** Below this, a ship on a body is stranded at roll time. Not applied here. */
  minFuelToDepart: number;
  lowFuelThreshold: number;
  /** Ending this many turns in a row on one node is camping: elimination. */
  campTurnLimit: number;
}

export interface BoardData {
  id: string;
  groups: GroupId[];
  rules: BoardRules;
  nodes: BoardNode[];
}

const NODE_KINDS: readonly NodeKind[] = [
  "body",
  "dock",
  "lab",
  "space_bar",
  "station",
  "space",
  "well_orbit",
  "well_pull",
];

const GROUP_IDS: readonly GroupId[] = [
  "Earth",
  "Mercury",
  "Venus",
  "Mars",
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
  "Pluto",
  "Labs",
  "Docks",
  "Stations",
];

const RULE_KEYS: readonly (keyof BoardRules)[] = [
  "startCredits",
  "startFuel",
  "maxFuel",
  "startStations",
  "totalStations",
  "stationPrice",
  "passEarthCredits",
  "landEarthCredits",
  "earthFuelPrice",
  "minFuelToDepart",
  "lowFuelThreshold",
  "campTurnLimit",
];

export function consumesFuel(kind: NodeKind): boolean {
  return kind === "body";
}

export function isLandable(kind: NodeKind): boolean {
  return kind !== "well_orbit" && kind !== "well_pull";
}

export function parseBoard(data: unknown): BoardData {
  if (!isBoard(data)) {
    throw new Error("board.json does not match the flight-map schema");
  }
  return data;
}

export function startNode(data: BoardData = board): BoardNode {
  const found = data.nodes.filter((node) => node.start);
  if (found.length !== 1) {
    throw new Error(`expected one start node, found ${found.length}`);
  }
  return found[0];
}

export function nodesById(data: BoardData = board): Map<string, BoardNode> {
  return new Map(data.nodes.map((node) => [node.id, node]));
}

// JSON imports widen string literals, so the runtime guard is what locks
// the schema. `npm test` fails if it throws.
export const board: BoardData = parseBoard(raw);

function isBoard(data: unknown): data is BoardData {
  if (!isRecord(data)) return false;
  if (typeof data.id !== "string" || data.id.length === 0) return false;
  if (!Array.isArray(data.groups) || !sameMembers(data.groups, GROUP_IDS)) return false;
  if (!isRecord(data.rules) || !sameKeys(data.rules, RULE_KEYS)) return false;
  for (const key of RULE_KEYS) {
    if (!isWhole(data.rules[key])) return false;
  }
  if (!Array.isArray(data.nodes) || data.nodes.length === 0) return false;
  return data.nodes.every(isNode);
}

function isNode(value: unknown): value is BoardNode {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || value.id.length === 0) return false;
  if (typeof value.kind !== "string" || !NODE_KINDS.includes(value.kind as NodeKind)) return false;
  if (!Array.isArray(value.next) || value.next.length < 1 || value.next.length > 2) return false;
  if (!value.next.every((item) => typeof item === "string" && item.length > 0)) return false;
  if (typeof value.start !== "boolean") return false;
  if ("deed" in value && !isDeed(value.deed)) return false;
  if ("bonus" in value && !isBonus(value.bonus)) return false;
  return true;
}

function isDeed(value: unknown): value is Deed {
  if (!isRecord(value)) return false;
  if (!isWhole(value.price)) return false;
  if (typeof value.group !== "string" || !GROUP_IDS.includes(value.group as GroupId)) return false;
  if ("rent" in value && !isNumberList(value.rent)) return false;
  if (!isNumberList(value.fuel)) return false;
  return true;
}

function isBonus(value: unknown): value is Bonus {
  if (!isRecord(value)) return false;
  if (value.type !== "credits" && value.type !== "free_station") return false;
  return isWhole(value.amount, 1);
}

function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => isWhole(item));
}

function isWhole(value: unknown, minimum = 0): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= minimum;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const present = Object.keys(value).sort();
  const expected = [...keys].sort();
  return present.length === expected.length && present.every((key, index) => key === expected[index]);
}

function sameMembers(value: unknown[], members: readonly string[]): boolean {
  if (!value.every((item) => typeof item === "string")) return false;
  const present = [...(value as string[])].sort();
  const expected = [...members].sort();
  return present.length === expected.length && present.every((item, index) => item === expected[index]);
}
