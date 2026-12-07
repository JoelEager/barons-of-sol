// Presentation constants for the app shell. The game rules live in
// backend/data/board.json; everything here is how the front end speaks
// about them, not what they are.

import type { GroupId } from "./board/board";

export const GAME_TITLE = "Barons of Sol";
export const GITHUB_REPO_URL = "https://github.com/JoelEager/barons-of-sol";

export const CURRENCY_NAME = "Credits";
export const FUEL_UNIT_NAME = "Fusion Pellets";
export const FUEL_UNIT_NAME_SINGULAR = "Fusion Pellet";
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
export const DICE_OVERRIDE_KEY = "barons-dev-dice";
export const EVENT_LOG_OPEN_KEY = "barons-event-log-open";

export type { DeedFlavorEntry } from "./deeds/deedFlavor";
export { DEED_FLAVOR } from "./deeds/deedFlavor";
