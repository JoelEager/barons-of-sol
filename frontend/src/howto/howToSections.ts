import { board } from "../board/board";
import {
  BANK_NAME,
  CURRENCY_NAME,
  FLARE_DECK_NAME,
  FUEL_DEPOT_NAME,
  FUEL_DEPOT_NAME_PLURAL,
  FUEL_UNIT_NAME,
} from "../config";

export type HowToSectionId =
  | "intro"
  | "turn"
  | "trading"
  | "solar-flare"
  | "locations"
  | "losing"
  | "advanced";

export interface HowToTextSegment {
  text: string;
  em: boolean;
}

export interface HowToSection {
  id: HowToSectionId;
  /** `null` for the intro block (no heading). */
  title: string | null;
  /** `body` and `bullets` may contain `*italic*` spans. */
  body?: string[];
  bullets?: string[];
}

export function parseHowToText(text: string): HowToTextSegment[] {
  const segments: HowToTextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(/\*([^*]+)\*/g)) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index), em: false });
    segments.push({ text: match[1], em: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), em: false });
  return segments;
}

export function buildHowToSections(): HowToSection[] {
  return [
    {
      id: "intro",
      title: null,
      body: [
        "Buy deeds, collect rent, and outlast everyone. *The last player still in the game wins.*",
        `Each player starts with ${board.rules.startCredits} ${CURRENCY_NAME} for currency, ${board.rules.startFuel} ${FUEL_UNIT_NAME} for fuel, and ${board.rules.startStations} ${FUEL_DEPOT_NAME_PLURAL} for placement on planets or moons they buy.`,
      ],
    },
    {
      id: "turn",
      title: "Your turn",
      bullets: [
        "Roll two dice to move. Small rolls keep you in orbit and large ones cause you to leave. Some rolls give you a choice of where to land.",
        `When you land on an unowned deed, you can buy it. You pay rent when landing on another player's deed, and landing on a Trader Station or the Earth gives you income. Passing by Earth grants you less income.`,
        `Leaving a planet or moon costs as many ${FUEL_UNIT_NAME} as your dice roll. If you don't have enough, you stay where you are, possibly causing you to pay rent again.`,
        `Optionally, place ${FUEL_DEPOT_NAME_PLURAL} on planets or moons you own or sell deeds back to ${BANK_NAME}.`,
      ],
    },
    {
      id: "trading",
      title: "Trading",
      bullets: [
        "Only the player whose turn it is can open a trade, and only before rolling, after landing, or while settling a debt. The turn does not pass.",
        `Deeds and ${CURRENCY_NAME} can be traded. A placed ${FUEL_DEPOT_NAME} stays on its deed. Unplaced ${FUEL_DEPOT_NAME_PLURAL} and ${FUEL_UNIT_NAME} cannot be traded. Each side gives something, and at least one deed changes hands.`,
        "The other player can counter up to two times, three offers in all. Whoever the offer is waiting on can accept or decline.",
        "Each other player can decline only two negotiations you open with them during your turn. Accepted trades do not count, so several small sales can cover a debt.",
        "An AI player never opens a trade. It answers immediately when one is offered.",
      ],
    },
    {
      id: "solar-flare",
      title: "Solar Flares",
      body: [
        `Rolling doubles activates a ${FLARE_DECK_NAME} card instead of moving. Cards can move you, grant you income, cost you fuel, or change ownership of a deed.`,
      ],
    },
    {
      id: "locations",
      title: "Location specifics",
      bullets: [
        `You can refuel at space docks, Earth, and other planets or moons with installed ${FUEL_DEPOT_NAME_PLURAL}. Fuel is free on deeds you own.`,
        `At Trader Stations you can buy or sell ${FUEL_DEPOT_NAME_PLURAL} for ${board.rules.stationPrice} ${CURRENCY_NAME} each. If you purchase a station, it charges no rent. Instead, the income that would go to another player who lands there goes to you.`,
        `At Space Bars you draw a ${FLARE_DECK_NAME} card instead of rolling.`,
      ],
    },
    {
      id: "losing",
      title: "How you lose",
      bullets: [
        `Out of money: if you can't pay rent, you have to sell ${FUEL_DEPOT_NAME_PLURAL} and/or deeds back to ${BANK_NAME}. If that still doesn't cover the debt, you're bankrupt, and what's left goes to the player you owed.`,
        `Out of fuel: you need at least ${board.rules.minFuelToDepart} ${FUEL_UNIT_NAME} to leave a planet or moon. Trying to leave one with less than that or drawing a ${FLARE_DECK_NAME} card that costs more fuel than you have strands you.`,
        `Camping: you will be eliminated if you end your turn on the same space ${board.rules.campTurnLimit} times in a row.`,
      ],
    },
    {
      id: "advanced",
      title: "Advanced: low-fuel takeover",
      body: [
        `If you land on another player's planet or moon that has no ${FUEL_DEPOT_NAME} while you have ${board.rules.lowFuelThreshold} or fewer ${FUEL_UNIT_NAME}, you can buy that deed instead of paying rent. This allows you to place your own ${FUEL_DEPOT_NAME} there and fill your tank.`,
      ],
    },
  ];
}