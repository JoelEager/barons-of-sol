// Types for backend/data/board.json, the only copy of the flight map.
// Python loads that file in backend/board.py. This module checks the same
// bytes at runtime so a shape change fails `npm test` and `npm run check`.

import raw from "../../../backend/data/board.json";

export type NodeKind =
  | "body"
  | "dock"
  | "lab"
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
  | "Docks";

export type BonusType = "credits" | "free_station";

export interface Deed {
  price: number;
  group: GroupId;
  /** Credits owed, indexed by how many deeds in the group the owner holds. */
  rent: number[];
  /**
   * Credits charged per Fusion pellet, indexed the same way.
   * Empty when the deed does not sell pellets (research labs).
   */
  fuel: number[];
}

export interface Bonus {
  type: BonusType;
  amount: number;
}

export interface BoardNode {
  id: string;
  name: string;
  kind: NodeKind;
  /** Exit lane first. A second id is the orbit lane. */
  next: string[];
  start: boolean;
  deed?: Deed;
  bonus?: Bonus;
  /**
   * Pellets required in the tank to choose this landing.
   * Sinope is the only node that sets it.
   */
  arrivalMinFuel?: number;
}

export interface BoardGroup {
  name: string;
  color: string;
}

export interface BoardRules {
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
}

export interface BoardData {
  id: string;
  ruleset: "1986";
  currency: "Credits";
  fuelUnit: "Fusion pellets";
  bank: "The Syndicate";
  groups: Record<GroupId, BoardGroup>;
  rules: BoardRules;
  nodes: BoardNode[];
}

const NODE_KINDS: readonly NodeKind[] = [
  "body",
  "dock",
  "lab",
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
// ruleset, currency, fuel unit, and bank. `npm test` fails if it throws.
export const board: BoardData = parseBoard(raw);

function isBoard(data: unknown): data is BoardData {
  if (!isRecord(data)) return false;
  if (data.ruleset !== "1986") return false;
  if (data.currency !== "Credits") return false;
  if (data.fuelUnit !== "Fusion pellets") return false;
  if (data.bank !== "The Syndicate") return false;
  if (typeof data.id !== "string" || data.id.length === 0) return false;
  if (!isRecord(data.groups) || !sameKeys(data.groups, GROUP_IDS)) return false;
  for (const group of Object.values(data.groups)) {
    if (!isRecord(group)) return false;
    if (typeof group.name !== "string" || group.name.length === 0) return false;
    if (typeof group.color !== "string" || group.color.length === 0) return false;
  }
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
  if (typeof value.name !== "string" || value.name.length === 0) return false;
  if (typeof value.kind !== "string" || !NODE_KINDS.includes(value.kind as NodeKind)) return false;
  if (!Array.isArray(value.next) || value.next.length < 1 || value.next.length > 2) return false;
  if (!value.next.every((item) => typeof item === "string" && item.length > 0)) return false;
  if (typeof value.start !== "boolean") return false;
  if ("deed" in value && !isDeed(value.deed)) return false;
  if ("bonus" in value && !isBonus(value.bonus)) return false;
  if ("arrivalMinFuel" in value && !isWhole(value.arrivalMinFuel, 1)) return false;
  return true;
}

function isDeed(value: unknown): value is Deed {
  if (!isRecord(value)) return false;
  if (!isWhole(value.price)) return false;
  if (typeof value.group !== "string" || !GROUP_IDS.includes(value.group as GroupId)) return false;
  if (!isNumberList(value.rent) || !isNumberList(value.fuel)) return false;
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
