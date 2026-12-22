// Local playtest cheats. The dev actions exist only on the local server
// (dev/playtest_actions.py registers them); the deployed API rejects them.

import type { CreateGameExtras, PublicState } from "../api";
import { board, isLandable, type BoardNode } from "../board/board";
import { FLARE_DECK_SIZE } from "../config";

/** True when the seat whose turn it is has a ship on the board map. */
export function currentTurnPlayerHasShip(state: PublicState): boolean {
  const player = state.players.find((row) => row.id === state.currentPlayerId);
  return Boolean(player && !player.eliminated && player.node_id);
}

/** Nodes a ship may sit on (orbit/pull wells are transit-only). */
export const LANDABLE_NODES: BoardNode[] = board.nodes
  .filter((node) => isLandable(node.kind))
  .sort((a, b) => a.id.localeCompare(b.id));

/** Nodes that carry a purchasable deed. */
export const DEED_NODES: BoardNode[] = board.nodes
  .filter((node) => node.deed)
  .sort((a, b) => a.id.localeCompare(b.id));

/** Depots only sit on bodies (planets and moons), matching the place_station rule. */
export function deedSupportsStation(nodeId: string): boolean {
  return board.nodes.find((node) => node.id === nodeId)?.kind === "body";
}

export interface TuneSeatFields {
  playerId: string;
  credits: string | number | null;
  fuel: string | number | null;
  unplacedStations: string | number | null;
  nodeId: string;
}

/** Only filled fields are sent; every arg is optional server-side. */
export function tuneSeatArgs(fields: TuneSeatFields): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  const credits = parseNonNegInt(fields.credits);
  const fuel = parseNonNegInt(fields.fuel);
  const unplacedStations = parseNonNegInt(fields.unplacedStations);
  if (fields.playerId) args.player_id = fields.playerId;
  if (credits !== null) args.credits = credits;
  if (fuel !== null) args.fuel = fuel;
  if (unplacedStations !== null) args.unplaced_stations = unplacedStations;
  if (fields.nodeId) args.node_id = fields.nodeId;
  return args;
}

export function placeShipArgs(
  nodeId: string,
  fuel: string | number | null,
): Record<string, unknown> | null {
  const pellets = parseNonNegInt(fuel);
  if (!nodeId || pellets === null) return null;
  return { node_id: nodeId, fuel: pellets };
}

export function grantDeedArgs(
  nodeId: string,
  ownerId: string,
  hasStation: boolean,
): Record<string, unknown> | null {
  if (!nodeId) return null;
  const args: Record<string, unknown> = {
    node_id: nodeId,
    has_station: hasStation,
  };
  if (ownerId) args.owner_id = ownerId;
  return args;
}

export interface LobbyDevFields {
  firstPlayer: string;
  flareCard: string;
  stateJson: string;
}

export function createGameExtras(fields: LobbyDevFields): CreateGameExtras {
  const extras: CreateGameExtras = {};
  if (fields.firstPlayer) extras.firstPlayer = fields.firstPlayer;
  if (fields.flareCard)
    extras.flareDeck = Array(FLARE_DECK_SIZE).fill(fields.flareCard);
  const seeded = fields.stateJson.trim();
  if (seeded) extras.devState = JSON.parse(seeded) as Record<string, unknown>;
  return extras;
}

/**
 * Parses a deployed game's join link carrying ?game=<code>; the URL's origin
 * becomes the seed source.
 */
export function parseSeedSource(
  input: string,
): { gameId: string; baseUrl: string } | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    const gameId = url.searchParams.get("game");
    if (
      !gameId ||
      (url.protocol !== "http:" && url.protocol !== "https:")
    ) {
      return null;
    }
    return { gameId, baseUrl: url.origin };
  } catch {
    return null;
  }
}

function parseNonNegInt(raw: string | number | null): number | null {
  if (raw === null) return null;
  const value = typeof raw === "number" ? raw : raw.trim() === "" ? NaN : Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
}
