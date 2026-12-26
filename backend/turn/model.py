"""State, pending-choice, and event data for one turn."""

from dataclasses import dataclass, field

from seats import load_seat_ids

PRE_ROLL = "pre_roll"

CHOOSE_MOVE = "choose_move"

BUY = "buy"

TAKEOVER = "takeover"

POST_ROLL = "post_roll"

SOLAR_FLARE = "solar_flare"

FLARE_MULTIPLIER = "flare_multiplier"

CHOOSE_FLARE_DEED = "choose_flare_deed"

DEBT = "debt"

TRADE_OFFER = "trade_offer"

STRANDED = "stranded"

GAME_OVER = "game_over"

GAME_SEAT_IDS = load_seat_ids()

_MIN_PLAYERS = 2

_MAX_PLAYERS = len(GAME_SEAT_IDS)

_MAX_NAME_LENGTH = 40

_FREE_ACTIONS = frozenset({PRE_ROLL, POST_ROLL})

class TurnError(ValueError):
    """The action does not fit the current phase, or the arguments are wrong."""

@dataclass(frozen=True)
class Player:
    id: str
    name: str
    node_id: str
    credits: int
    fuel: int
    unplaced_stations: int = 0
    eliminated: bool = False
    is_ai: bool = False
    is_hotseat: bool = False
    camp_node_id: str = ""
    camp_turns: int = 0

@dataclass(frozen=True)
class DeedState:
    """One deed. `owner_id` None means The Syndicate still holds it.

    `has_station` is a Fuel Depot on that body. The owner placed it, or
    it was left behind on a deed The Syndicate holds. Buying from The
    Syndicate adds `station_price` when the flag is set. This slice places
    Fuel Depots; it does not take one off.
    """

    owner_id: str | None = None
    has_station: bool = False

@dataclass(frozen=True)
class ChooseMove:
    """A destination pick: dice choices carry no `card_id`.

    `card_id` is set when a Solar Flare card offers the pick: an advance
    card teleports to the chosen node, while a multiplier card flies the
    rolled dice times its multiplier, free of the body-departure fuel toll.
    """

    destinations: tuple
    card_id: str | None = None
    kind: str = "choose_move"

@dataclass(frozen=True)
class BuyOffer:
    node_id: str
    price: int
    kind: str = "buy"

@dataclass(frozen=True)
class TakeoverOffer:
    """Buy this deed from its owner instead of paying rent. Price is the deed price."""

    node_id: str
    price: int
    owner_id: str
    kind: str = "takeover"

@dataclass(frozen=True)
class FlareReveal:
    """A drawn card waiting on the player's confirm before its effect lands."""

    card_id: str
    kind: str = "solar_flare"

@dataclass(frozen=True)
class FlareMultiplierPending:
    card_id: str
    multiplier: int
    fuel_cost: int
    kind: str = "flare_multiplier"

@dataclass(frozen=True)
class FlareChooseDeed:
    """A drawn card asking the player to pick a deed.

    The card's kind fixes the rule: `lose_syndicate` surrenders one of the
    player's deeds, `win_syndicate` grants an unowned one, `win_player`
    seizes a rival's. `flare_deed_targets` lists the legal picks.
    """

    card_id: str
    kind: str = "choose_flare_deed"

@dataclass(frozen=True)
class DebtDue:
    debtor_id: str
    creditor_id: str
    amount: int
    node_id: str
    kind: str = "debt"

@dataclass(frozen=True)
class StrandedPending:
    player_id: str
    kind: str = "stranded"

@dataclass(frozen=True)
class TradeOffer:
    """One negotiation. Give and get are from the opener's perspective.

    `acting_id` is the seat that must accept, decline, or counter.
    `prior_phase` and `prior_pending` are restored when the negotiation ends.
    """

    opener_id: str
    partner_id: str
    acting_id: str
    give_deeds: tuple
    give_credits: int
    get_deeds: tuple
    get_credits: int
    counters_used: int = 0
    ai_countered: bool = False
    prior_phase: str = PRE_ROLL
    prior_pending: object | None = None
    kind: str = "trade_offer"

@dataclass(frozen=True)
class Event:
    kind: str
    player_id: str
    node_id: str | None = None
    amount: int | None = None
    other_id: str | None = None
    dice: tuple | None = None
    detail: str | None = None
    # Nodes visited by a move, origin and destination included. A dice walk
    # can leave the directed lane or be pulled back by a well, so the map
    # animates this path instead of guessing from the two endpoints.
    path: tuple | None = None
    # Trade events carry the opener's terms: opener_id, partner_id, the two
    # deed tuples, and the two credit amounts.
    terms: dict | None = None
    # Bankrupt events carry what the creditor took: credits, the deed node
    # ids, and the unplaced Fuel Depots.
    holdings: dict | None = None

@dataclass(frozen=True)
class GameState:
    players: tuple
    turn_index: int
    phase: str
    deeds: dict
    station_supply: int
    deck: tuple = ()
    pending: object | None = None
    last_roll: tuple | None = None
    log: tuple = ()
    # Recipient id → declined negotiations the turn owner opened with them.
    trade_declines: dict = field(default_factory=dict)
