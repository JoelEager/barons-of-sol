// Presentation constants for the app shell, kept in one place so display
// strings aren't repeated across components. This is deduplication, not
// theming: game rules live in backend/data/board.json, card names and
// flavor in backend/data/solar_flare.json, and board node labels in
// board/nodeNames.ts — renaming a constant here won't retheme the game.

import type { GroupId } from "./board/board";
import flareDeck from "../../backend/data/solar_flare.json";

export const GAME_TITLE = "Barons of Sol";
export const GITHUB_REPO_URL = "https://github.com/JoelEager/barons-of-sol";

export const CURRENCY_NAME = "Credits";
export const FUEL_UNIT_NAME = "Fusion Pellets";
export const FUEL_UNIT_NAME_SINGULAR = "Fusion Pellet";
export const FUEL_DEPOT_NAME = "Fuel Depot";
export const FUEL_DEPOT_NAME_PLURAL = "Fuel Depots";
export const FLARE_DECK_NAME: string = flareDeck.deck;
export const FLARE_DECK_SIZE: number = flareDeck.cards.length;

/** Card id → card data, from backend/data/solar_flare.json at build time. */
export const FLARE_CARDS: Record<string, (typeof flareDeck.cards)[number]> =
  Object.fromEntries(flareDeck.cards.map((card) => [card.id, card]));
export const BANK_NAME = "The Syndicate";

export const GROUP_NAMES: Record<GroupId, string> = {
  Earth: "Earth",
  Mercury: "Mercury",
  Venus: "Venus",
  Mars: "Mars",
  Jupiter: "Jupiter",
  Saturn: "Saturn",
  Uranus: "Uranus",
  Neptune: "Neptune",
  Pluto: "Pluto",
  Labs: "Research Labs",
  Docks: "Space Docks",
};

export const GROUP_COLORS: Record<GroupId, string> = {
  Earth: "green",
  Mercury: "brown",
  Venus: "purple",
  Mars: "red",
  Jupiter: "orange",
  Saturn: "yellow",
  Uranus: "turquoise",
  Neptune: "blue",
  Pluto: "pink",
  Labs: "grey",
  Docks: "white",
};

export const SPECTATOR_ID = "spectator";

export const LAST_SEAT_KEY = "barons-of-sol-last-seat";
export const RECENT_GAMES_KEY = "barons-of-sol-recent-games";
export const SEEN_HOW_TO_PLAY_KEY = "barons-of-sol-seen-how-to-play";
export const EVENT_LOG_OPEN_KEY = "barons-event-log-open";

export type { DeedFlavorEntry } from "./deeds/deedFlavor";
export { DEED_FLAVOR } from "./deeds/deedFlavor";
