"""One turn, as plain data.

Callers pass the dice. Nothing here reads a clock or a random source, and
nothing here writes DynamoDB. `new_game` deals the starting Credits,
Fusion Pellets, and Fuel Depots. `roll` then either moves, asks
for a destination, or stops on a hook this slice does not resolve:

- `solar_flare` — doubles. The roll draws the card, and the player
  confirms before its effect lands. Cards that need input (multiplier
  rolls and deed picks) skip the confirm and open their own phase.
- `debt` — rent the Credits in hand cannot cover. Sell unplaced Fuel Depots,
  then deeds, back to The Syndicate. Whatever is still owed after that is
  bankruptcy: the creditor takes what remains.
- `stranded` — on a body, under `min_fuel_to_depart`, and this space cannot
  sell enough pellets to close the gap. Resolving it removes the ship.
  If the space can sell them, `roll` refuses and stays in `pre_roll`.
- `takeover` — landed on another player's planet or moon with no fuel
  station and a tank in the gray band. The visitor may buy that deed from
  the owner instead of paying rent.

`pre_roll` and `post_roll` are the free-action windows: refuel where pellets
are sold, buy Fuel Depots on a Trader Station, place a Fuel Depot on a
planet or moon you own, and sell a deed back to The Syndicate from any
space. Unplaced Fuel Depots are sold at a Trader Station, or from anywhere
while a debt is being settled.

Landing order, which matters when a bonus has to fund the rent or a takeover:

1. Spend pellets and move, when the move actually leaves.
2. Earth pass or Earth land (the land bonus replaces the pass).
3. Trader Station bonus, only on the space where the ship stops.
4. Low-tank takeover, when it applies; otherwise rent, or an offer to buy
   an unowned deed.

A stay (unpaid fuel, or wells) skips the bonuses and charges rent again
when another player owns the space. It does not offer the deed for sale a
second time. A pull-well that leaves the ship on the node it already
occupied spends the pellets and is not a new landing.
"""

from dataclasses import dataclass, replace

from board import get_board
from flare import FlareError, get_card
from fuel import FuelError, can_reach, for_sale, owners_in_group, takeover_eligible
from movement import (
    MovementError,
    MoveOption,
    legal_moves,
    route_passes_earth,
    shortest_path,
)

PRE_ROLL = "pre_roll"
CHOOSE_MOVE = "choose_move"
BUY = "buy"
TAKEOVER = "takeover"
POST_ROLL = "post_roll"
SOLAR_FLARE = "solar_flare"
FLARE_MULTIPLIER = "flare_multiplier"
CHOOSE_FLARE_DEED = "choose_flare_deed"
DEBT = "debt"
STRANDED = "stranded"
GAME_OVER = "game_over"

_MIN_PLAYERS = 2
_MAX_PLAYERS = 6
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
    destinations: tuple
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
    """A drawn card waiting on the player's confirm before its effect lands.

    `card_id` is None only in saves written before the draw moved into
    `roll`; `play_solar_flare` draws at resolve time for those.
    """

    card_id: str | None = None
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


def new_game(
    player_ids, *, names=None, board=None, flare_deck=None, ai_players=(), first_player=None
):
    """Deal a game. Seat order is the order of `player_ids`.

    `first_player` names the seat that opens the game (default: the first
    seat). Callers that want a random opener pick one themselves — this
    module stays free of random sources.
    """
    board = get_board() if board is None else board
    ids = tuple(player_ids)
    if not _MIN_PLAYERS <= len(ids) <= _MAX_PLAYERS:
        raise TurnError(f"a game has {_MIN_PLAYERS} to {_MAX_PLAYERS} players")
    if len(set(ids)) != len(ids) or any(not isinstance(pid, str) or not pid for pid in ids):
        raise TurnError("player ids must be unique non-empty strings")
    ai_players = frozenset(ai_players)
    if not ai_players <= set(ids):
        raise TurnError("AI players must be seats in this game")
    if len(ai_players) >= len(ids):
        raise TurnError("at least one player must be human")
    if first_player is None:
        start_index = 0
    elif first_player in ids:
        start_index = ids.index(first_player)
    else:
        raise TurnError("first_player must be a seat in this game")
    names = {} if names is None else names
    rules = board.rules
    supply = rules.total_stations - rules.start_stations * len(ids)
    if supply < 0:
        raise TurnError("not enough Fuel Depots for this table")
    players = tuple(
        Player(
            id=pid,
            name=names[pid] if isinstance(names.get(pid), str) and names[pid] else pid,
            node_id=board.start_id,
            credits=rules.start_credits,
            fuel=rules.start_fuel,
            unplaced_stations=rules.start_stations,
            is_ai=pid in ai_players,
        )
        for pid in ids
    )
    deeds = {
        node.id: DeedState()
        for node in board.nodes.values()
        if node.deed is not None
    }
    if flare_deck is None:
        from flare import default_deck_order

        flare_deck = default_deck_order()
    else:
        flare_deck = tuple(flare_deck)
        if len(flare_deck) != 36:
            raise TurnError("flare_deck must list exactly 36 card ids")
    return GameState(
        players=players,
        turn_index=start_index,
        phase=PRE_ROLL,
        deeds=deeds,
        station_supply=supply,
        deck=flare_deck,
        log=(Event(kind="game_started", player_id=ids[start_index]),),
    )


def current_player(state):
    return state.players[state.turn_index]


def rename_player(state, player_id, name):
    """Change a seat's display name. Not a turn action: allowed any time."""
    if not isinstance(name, str):
        raise TurnError("name must be a string")
    name = name.strip()
    if not name:
        raise TurnError("name must be a non-empty string")
    if len(name) > _MAX_NAME_LENGTH:
        raise TurnError(f"names are limited to {_MAX_NAME_LENGTH} characters")
    player = _player(state, player_id)
    state = _put_player(state, replace(player, name=name))
    if player.name == name:
        return state
    return _with_log(state, Event(kind="renamed", player_id=player_id, detail=player.name))


def roll(state, dice, *, board=None):
    """Roll `dice`, a pair of ints from 1 to 6, for the player to move."""
    board = get_board() if board is None else board
    _require_phase(state, PRE_ROLL)
    dice = _require_dice(dice)
    player = current_player(state)
    if player.eliminated:
        raise TurnError("an eliminated player cannot roll")
    node = _node(board, player.node_id)
    if node.consumes_fuel and player.fuel < board.rules.min_fuel_to_depart:
        # The roll itself does not happen. Doubles are not checked.
        # A space that can still fill the tank up to the minimum is not a
        # stranding: the player refuels, then rolls.
        if _can_escape_stranding(state, player, board):
            raise TurnError("refuel before rolling; this space sells Fusion Pellets")
        return _with_log(
            replace(state, phase=STRANDED, pending=StrandedPending(player.id), last_roll=None),
            Event(kind="stranded", player_id=player.id, node_id=player.node_id, amount=player.fuel),
        )
    state = replace(state, last_roll=dice)
    if dice[0] == dice[1]:
        return _draw_flare(state, board, player, dice)
    try:
        plan = legal_moves(player.node_id, dice[0] + dice[1], fuel=player.fuel, board=board)
    except MovementError as exc:
        raise TurnError(str(exc)) from exc
    if plan.requires_choice:
        return _with_log(
            replace(state, phase=CHOOSE_MOVE, pending=ChooseMove(plan.destinations)),
            Event(
                kind="choose_move",
                player_id=player.id,
                dice=dice,
                detail=",".join(plan.destinations),
            ),
        )
    return _apply_plan(state, plan, board, player)


def choose_destination(state, destination_id, *, board=None):
    """Take one of the destinations `roll` offered."""
    board = get_board() if board is None else board
    _require_phase(state, CHOOSE_MOVE)
    pending = state.pending
    if not isinstance(pending, ChooseMove) or destination_id not in pending.destinations:
        raise TurnError(f"{destination_id!r} is not one of the offered destinations")
    player = current_player(state)
    distance = state.last_roll[0] + state.last_roll[1]
    try:
        plan = legal_moves(player.node_id, distance, fuel=player.fuel, board=board)
    except MovementError as exc:
        raise TurnError(str(exc)) from exc
    option = next((item for item in plan.options if item.destination_id == destination_id), None)
    if option is None:
        raise TurnError(f"{destination_id!r} is not a legal destination")
    return _apply_option(state, plan, option, board, player)


def buy_deed(state, *, board=None):
    """Pay The Syndicate for the deed just offered."""
    board = get_board() if board is None else board
    _require_phase(state, BUY)
    offer = state.pending
    if not isinstance(offer, BuyOffer):
        raise TurnError("no deed is on offer")
    player = current_player(state)
    price = purchase_price(state, offer.node_id, board)
    if price != offer.price:
        raise TurnError("the offered price no longer matches the deed")
    if player.credits < price:
        raise TurnError("not enough Credits")
    deed = state.deeds[offer.node_id]
    deeds = dict(state.deeds)
    deeds[offer.node_id] = DeedState(owner_id=player.id, has_station=deed.has_station)
    player = replace(player, credits=player.credits - price)
    state = _put_player(replace(state, deeds=deeds), player)
    return _enter_post(state, [Event(
        kind="bought", player_id=player.id, node_id=offer.node_id, amount=price,
    )])


def decline_buy(state, *, board=None):
    """Leave the offered deed with The Syndicate. No auction.

    `board` is unused. Every turn action takes it so a caller can pass one
    map through the whole turn.
    """
    del board
    _require_phase(state, BUY)
    offer = state.pending
    if not isinstance(offer, BuyOffer):
        raise TurnError("no deed is on offer")
    return _enter_post(state, [Event(
        kind="declined_buy",
        player_id=current_player(state).id,
        node_id=offer.node_id,
        amount=offer.price,
    )])


def refuel(state, pellets, *, board=None):
    """Buy `pellets` Fusion Pellets at the space the ship is on.

    Legal in `pre_roll` and `post_roll`. The count is exact: a partial fill
    is just a smaller count. The tank cannot pass `max_fuel`.
    """
    board = get_board() if board is None else board
    _require_free_action(state)
    pellets = _require_count(pellets, "pellets")
    player = current_player(state)
    if player.fuel + pellets > board.rules.max_fuel:
        raise TurnError("that fills the tank past full")
    sale = _sale(state, player, board)
    if sale is None:
        raise TurnError("Fusion Pellets are not sold here")
    cost = sale.price * pellets
    if player.credits < cost:
        raise TurnError("not enough Credits")
    player = replace(player, fuel=player.fuel + pellets, credits=player.credits - cost)
    state = _put_player(state, player)
    if cost and sale.payee_id and sale.payee_id != player.id:
        payee = _player(state, sale.payee_id)
        state = _put_player(state, replace(payee, credits=payee.credits + cost))
    return _with_log(state, Event(
        kind="refueled",
        player_id=player.id,
        node_id=player.node_id,
        amount=pellets,
        other_id=sale.payee_id,
        detail=str(cost),
    ))


def buy_stations(state, count=1, *, board=None):
    """Buy Fuel Depots from The Syndicate. Only while on a Trader Station."""
    board = get_board() if board is None else board
    _require_free_action(state)
    count = _require_count(count, "stations")
    player = current_player(state)
    if _node(board, player.node_id).kind != "station":
        raise TurnError("Fuel Depots are bought at a Trader Station")
    if state.station_supply < count:
        raise TurnError("the supply is short")
    cost = board.rules.station_price * count
    if player.credits < cost:
        raise TurnError("not enough Credits")
    player = replace(
        player,
        credits=player.credits - cost,
        unplaced_stations=player.unplaced_stations + count,
    )
    state = _put_player(state, player)
    state = replace(state, station_supply=state.station_supply - count)
    return _with_log(state, Event(
        kind="bought_stations", player_id=player.id, node_id=player.node_id, amount=count,
    ))


def place_station(state, node_id, *, board=None):
    """Put one unplaced Fuel Depot on a planet or moon you own.

    The ship does not have to be there. Earth, docks, and labs do not take
    one. A body keeps a single Fuel Depot.
    """
    board = get_board() if board is None else board
    _require_free_action(state)
    player = current_player(state)
    if player.unplaced_stations < 1:
        raise TurnError("no Fuel Depot to place")
    node = _node(board, node_id)
    held = state.deeds.get(node_id)
    if node.kind != "body" or node.deed is None or held is None or held.owner_id != player.id:
        raise TurnError("a Fuel Depot goes on a planet or moon you own")
    if held.has_station:
        raise TurnError("that body already has a Fuel Depot")
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(owner_id=player.id, has_station=True)
    player = replace(player, unplaced_stations=player.unplaced_stations - 1)
    state = _put_player(replace(state, deeds=deeds), player)
    return _with_log(state, Event(
        kind="placed_station", player_id=player.id, node_id=node_id,
    ))


def accept_takeover(state, *, board=None):
    """Pay the owner the deed price and take the planet or moon. No rent."""
    board = get_board() if board is None else board
    _require_phase(state, TAKEOVER)
    offer = state.pending
    if not isinstance(offer, TakeoverOffer):
        raise TurnError("no takeover is on offer")
    player = current_player(state)
    if player.credits < offer.price:
        raise TurnError("not enough Credits")
    held = state.deeds[offer.node_id]
    if held.owner_id != offer.owner_id:
        raise TurnError("that deed changed hands")
    owner = _player(state, offer.owner_id)
    player = replace(player, credits=player.credits - offer.price)
    owner = replace(owner, credits=owner.credits + offer.price)
    deeds = dict(state.deeds)
    deeds[offer.node_id] = DeedState(owner_id=player.id, has_station=held.has_station)
    state = _put_player(state, player)
    state = _put_player(state, owner)
    state = replace(state, deeds=deeds)
    return _enter_post(state, [Event(
        kind="takeover",
        player_id=player.id,
        other_id=offer.owner_id,
        node_id=offer.node_id,
        amount=offer.price,
    )])


def decline_takeover(state, *, board=None):
    """Refuse the deed and owe the rent instead."""
    board = get_board() if board is None else board
    _require_phase(state, TAKEOVER)
    offer = state.pending
    if not isinstance(offer, TakeoverOffer):
        raise TurnError("no takeover is on offer")
    player = current_player(state)
    return _charge_rent(state, player, board, [Event(
        kind="declined_takeover",
        player_id=player.id,
        other_id=offer.owner_id,
        node_id=offer.node_id,
        amount=offer.price,
    )])


def play_solar_flare(state, *, board=None):
    """Apply the Solar Flare card `roll` drew."""
    board = get_board() if board is None else board
    _require_phase(state, SOLAR_FLARE)
    pending = state.pending
    if not isinstance(pending, FlareReveal):
        raise TurnError("no Solar Flare card is pending")
    card_id = pending.card_id
    if card_id is None:
        # A save written before the draw moved into `roll` has no card
        # yet; draw now and resolve in the same step.
        if not state.deck:
            raise TurnError("Solar Flare deck is empty")
        card_id = state.deck[0]
        state = replace(state, deck=state.deck[1:] + (card_id,))
        state = _with_log(
            state,
            Event(
                kind="flare_drawn",
                player_id=current_player(state).id,
                detail=card_id,
            ),
        )
    return _resolve_flare_card(state, get_card(card_id), board)


def complete_flare_multiplier(state, dice, *, board=None):
    """Roll for a multiplier card already drawn."""
    board = get_board() if board is None else board
    pending = state.pending
    _require_phase(state, FLARE_MULTIPLIER)
    if not isinstance(pending, FlareMultiplierPending):
        raise TurnError("no multiplier card is waiting for dice")
    dice = _require_dice(dice)
    player = current_player(state)
    state, player, ok = _pay_flare_fuel(state, player, pending.fuel_cost, board)
    if not ok:
        return state
    distance = (dice[0] + dice[1]) * pending.multiplier
    state = replace(state, last_roll=dice, pending=None)
    try:
        plan = legal_moves(player.node_id, distance, fuel=player.fuel, board=board)
    except MovementError as exc:
        raise TurnError(str(exc)) from exc
    if plan.stayed:
        events = [Event(
            kind="flare_multiplier_stay",
            player_id=player.id,
            dice=dice,
            detail=plan.reason,
        )]
        return _resolve_landing(state, player, board, events, arrived=False, stayed=True)
    if plan.requires_choice:
        return _with_log(
            replace(state, phase=CHOOSE_MOVE, pending=ChooseMove(plan.destinations)),
            Event(kind="flare_multiplier_choice", player_id=player.id, dice=dice),
        )
    return _apply_option(state, plan, plan.options[0], board, player)


def choose_flare_deed(state, node_id, *, board=None):
    """Pick the deed a `choose_flare_deed` card resolves against.

    The card's kind fixes the rule (see `flare_deed_targets`); a seizure's
    victim is simply whoever owns the picked deed.
    """
    board = get_board() if board is None else board
    _require_phase(state, CHOOSE_FLARE_DEED)
    pending = state.pending
    if not isinstance(pending, FlareChooseDeed):
        raise TurnError("no deed pick is pending")
    card = get_card(pending.card_id)
    if node_id not in flare_deed_targets(state, card):
        raise TurnError("that deed is not a legal pick for this card")
    player = current_player(state)
    if card.kind == "lose_syndicate":
        owner_id, other_id, event_kind = None, None, "flare_lost_deed"
    elif card.kind == "win_syndicate":
        owner_id, other_id, event_kind = player.id, None, "flare_won_deed"
    else:
        owner_id = player.id
        other_id = state.deeds[node_id].owner_id
        event_kind = "flare_stole_deed"
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(
        owner_id=owner_id, has_station=state.deeds[node_id].has_station
    )
    return _with_log(
        replace(state, deeds=deeds, phase=POST_ROLL, pending=None),
        Event(
            kind=event_kind,
            player_id=player.id,
            other_id=other_id,
            node_id=node_id,
        ),
    )


def sell_tokens(state, count=1, *, board=None):
    """Sell unplaced Fuel Depots back to The Syndicate for `station_price` each.

    During a debt this is allowed from any space. Otherwise the ship has to
    be on a Trader Station. The Fuel Depots return to the supply.
    """
    board = get_board() if board is None else board
    count = _require_count(count, "tokens")
    player = current_player(state)
    if state.phase == DEBT:
        pass
    elif state.phase in _FREE_ACTIONS:
        if _node(board, player.node_id).kind != "station":
            raise TurnError("unplaced Fuel Depots are sold at a Trader Station")
    else:
        raise TurnError(f"Fuel Depots cannot be sold during {state.phase}")
    if count > player.unplaced_stations:
        raise TurnError("not enough unplaced Fuel Depots")
    proceeds = board.rules.station_price * count
    player = replace(
        player,
        credits=player.credits + proceeds,
        unplaced_stations=player.unplaced_stations - count,
    )
    state = _put_player(state, player)
    state = replace(state, station_supply=state.station_supply + count)
    state = _with_log(state, Event(
        kind="sold_tokens", player_id=player.id, amount=count, detail=str(proceeds),
    ))
    return _settle_debt_if_paid(state)


def sell_deed(state, node_id, *, board=None):
    """Sell a deed back to The Syndicate. Allowed from any space.

    A Fuel Depot on the deed stays there and adds `station_price` to the
    refund. During a debt, unplaced Fuel Depots have to be sold first.
    """
    board = get_board() if board is None else board
    if state.phase not in _FREE_ACTIONS and state.phase != DEBT:
        raise TurnError(f"deeds cannot be sold during {state.phase}")
    player = current_player(state)
    if state.phase == DEBT and player.unplaced_stations:
        raise TurnError("sell unplaced Fuel Depots before deeds")
    held = state.deeds.get(node_id)
    if held is None or held.owner_id != player.id:
        raise TurnError("you do not own that deed")
    price = buyback_price(state, node_id, board)
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(owner_id=None, has_station=held.has_station)
    player = replace(player, credits=player.credits + price)
    state = _put_player(replace(state, deeds=deeds), player)
    state = _with_log(state, Event(
        kind="sold_deed", player_id=player.id, node_id=node_id, amount=price,
    ))
    return _settle_debt_if_paid(state)


def declare_bankruptcy(state, *, board=None):
    """Hand everything still held to the creditor and leave the game.

    Placed Fuel Depots stay on their deeds. Credits, unplaced Fuel Depots, and
    the deeds themselves go to the creditor. The debt is not paid on top of
    that. Call this when selling to The Syndicate cannot cover the debt, or
    when the player would rather the creditor take the deeds than the Syndicate.
    """
    del board
    _require_phase(state, DEBT)
    pending = state.pending
    if not isinstance(pending, DebtDue):
        raise TurnError("no debt is owed")
    player = current_player(state)
    if player.credits >= pending.amount:
        raise TurnError("the debt can be paid")
    creditor = _player(state, pending.creditor_id)
    deeds = dict(state.deeds)
    for node_id, held in deeds.items():
        if held.owner_id == player.id:
            deeds[node_id] = DeedState(owner_id=creditor.id, has_station=held.has_station)
    creditor = replace(
        creditor,
        credits=creditor.credits + player.credits,
        unplaced_stations=creditor.unplaced_stations + player.unplaced_stations,
    )
    player = replace(player, credits=0, unplaced_stations=0, eliminated=True, node_id="")
    state = _put_player(replace(state, deeds=deeds), creditor)
    state = _put_player(state, player)
    state = _with_log(state, Event(
        kind="bankrupt",
        player_id=player.id,
        other_id=creditor.id,
        amount=pending.amount,
        node_id=pending.node_id,
    ))
    return _finish_elimination(state, player.id)


def resolve_stranded(state, *, board=None):
    """Remove a stranded ship.

    Deeds return to The Syndicate with any Fuel Depot still on them.
    Unplaced Fuel Depots return to the supply. Credits return to The Syndicate,
    which means they leave play. The player is eliminated.
    """
    del board
    _require_phase(state, STRANDED)
    pending = state.pending
    if not isinstance(pending, StrandedPending):
        raise TurnError("no ship is stranded")
    player = _player(state, pending.player_id)
    deeds = dict(state.deeds)
    for node_id, held in deeds.items():
        if held.owner_id == player.id:
            deeds[node_id] = DeedState(owner_id=None, has_station=held.has_station)
    returned = player.unplaced_stations
    player = replace(player, credits=0, unplaced_stations=0, eliminated=True, node_id="")
    state = _put_player(
        replace(state, deeds=deeds, station_supply=state.station_supply + returned),
        player,
    )
    state = _with_log(state, Event(kind="eliminated", player_id=player.id, detail="stranded"))
    return _finish_elimination(state, player.id)


def end_turn(state, *, board=None):
    """Hand the turn to the next player who is still in the game.

    `board` is unused. Every turn action takes it so a caller can pass one
    map through the whole turn.
    """
    del board
    _require_phase(state, POST_ROLL)
    return _advance(state)


def group_count(state, owner_id, group, board=None):
    """How many deeds in `group` `owner_id` holds."""
    board = get_board() if board is None else board
    return owners_in_group(state.deeds, board, owner_id, group)


def rent_due(state, node_id, payer_id, board=None):
    """Credits owed for landing on, or failing to leave, `node_id`.

    Zero on your own deed, on a Syndicate deed, and on a space with no deed.
    Otherwise the deed table indexed by how many of that group the owner holds.
    """
    board = get_board() if board is None else board
    node = _node(board, node_id)
    if node.deed is None or node_id not in state.deeds:
        return 0
    owner_id = state.deeds[node_id].owner_id
    if owner_id is None or owner_id == payer_id:
        return 0
    count = group_count(state, owner_id, node.deed.group, board)
    if count < 1 or count > len(node.deed.rent):
        raise TurnError(f"rent table does not cover {count} deeds in {node.deed.group}")
    return node.deed.rent[count - 1]


def flare_deed_targets(state, card):
    """Deeds a `choose_flare_deed` card can legally point at. Empty for
    cards that do not pick a deed and when the pick would fizzle."""
    player = current_player(state)
    if card.kind == "lose_syndicate":
        return [nid for nid, held in state.deeds.items() if held.owner_id == player.id]
    if card.kind == "win_syndicate":
        return [nid for nid, held in state.deeds.items() if held.owner_id is None]
    if card.kind == "win_player":
        others = {p.id for p in state.players if p.id != player.id and not p.eliminated}
        return [nid for nid, held in state.deeds.items() if held.owner_id in others]
    return []


def buyback_price(state, node_id, board=None):
    """What The Syndicate pays to take a deed back.

    The deed price, plus `station_price` when a Fuel Depot is still on it.
    The Fuel Depot stays on the deed.
    """
    board = get_board() if board is None else board
    node = _node(board, node_id)
    held = state.deeds.get(node_id)
    if node.deed is None or held is None:
        raise TurnError(f"{node_id} is not a deed")
    if held.owner_id is None:
        raise TurnError(f"{node_id} is already held by The Syndicate")
    price = node.deed.price
    if held.has_station:
        price += board.rules.station_price
    return price


def purchase_price(state, node_id, board=None):
    """What The Syndicate charges for an unowned deed.

    A Fuel Depot still on the deed adds `station_price`.
    """
    board = get_board() if board is None else board
    node = _node(board, node_id)
    if node.deed is None or node_id not in state.deeds:
        raise TurnError(f"{node_id} is not for sale")
    deed = state.deeds[node_id]
    if deed.owner_id is not None:
        raise TurnError(f"{node_id} is already owned")
    price = node.deed.price
    if deed.has_station:
        price += board.rules.station_price
    return price


def _apply_plan(state, plan, board, player):
    if plan.stayed:
        return _resolve_stay(state, plan, board, player)
    if len(plan.options) != 1:
        raise TurnError("the roll needs a destination choice")
    return _apply_option(state, plan, plan.options[0], board, player)


def _apply_option(state, plan, option, board, player):
    if plan.fuel_cost > player.fuel:
        raise TurnError("tank cannot pay this move")
    arrived = option.destination_id != plan.origin_id
    player = replace(
        player,
        node_id=option.destination_id,
        fuel=player.fuel - plan.fuel_cost,
    )
    state = _put_player(state, player)
    events = [Event(
        kind="moved",
        player_id=player.id,
        node_id=option.destination_id,
        amount=plan.fuel_cost,
        dice=state.last_roll,
        path=option.path,
    )]
    if arrived:
        state, player, bonus_events = _arrival_bonuses(state, player, option, board)
        events.extend(bonus_events)
    return _resolve_landing(state, player, board, events, arrived=arrived, stayed=False)


def _resolve_stay(state, plan, board, player):
    events = [Event(
        kind="stayed",
        player_id=player.id,
        node_id=player.node_id,
        dice=state.last_roll,
        detail=plan.reason,
    )]
    return _resolve_landing(state, player, board, events, arrived=False, stayed=True)


def _arrival_bonuses(state, player, option, board):
    """Earth first, then the Trader Station on the space where the ship stops.

    Landing on Earth pays the land bonus and not the pass bonus as well.
    """
    events = []
    rules = board.rules
    if option.lands_on_earth:
        player = replace(player, credits=player.credits + rules.land_earth_credits)
        state = _put_player(state, player)
        events.append(Event(
            kind="landed_earth", player_id=player.id, amount=rules.land_earth_credits,
        ))
    elif option.passes_earth:
        player = replace(player, credits=player.credits + rules.pass_earth_credits)
        state = _put_player(state, player)
        events.append(Event(
            kind="passed_earth", player_id=player.id, amount=rules.pass_earth_credits,
        ))
    node = _node(board, player.node_id)
    if node.bonus is None:
        return state, player, events
    if node.bonus.type == "credits":
        player = replace(player, credits=player.credits + node.bonus.amount)
        state = _put_player(state, player)
        events.append(Event(
            kind="station_bonus",
            player_id=player.id,
            node_id=node.id,
            amount=node.bonus.amount,
            detail="credits",
        ))
        return state, player, events
    if node.bonus.type != "free_station":
        raise TurnError(f"unknown station bonus {node.bonus.type!r}")
    grant = node.bonus.amount
    if state.station_supply < grant:
        events.append(Event(
            kind="station_unavailable",
            player_id=player.id,
            node_id=node.id,
            amount=grant,
        ))
        return state, player, events
    player = replace(player, unplaced_stations=player.unplaced_stations + grant)
    state = _put_player(state, player)
    state = replace(state, station_supply=state.station_supply - grant)
    events.append(Event(
        kind="station_bonus",
        player_id=player.id,
        node_id=node.id,
        amount=grant,
        detail="free_station",
    ))
    return state, player, events


def _resolve_landing(state, player, board, events, *, arrived, stayed):
    node = _node(board, player.node_id)
    deed = state.deeds.get(player.node_id)
    owned_by_other = (
        node.deed is not None
        and deed is not None
        and deed.owner_id not in (None, player.id)
    )
    # A low tank on a fresh landing may take the deed instead of paying rent.
    # Failing to leave is rent again, not a second chance at the deed.
    if arrived and takeover_eligible(state.deeds, player.node_id, player.id, player.fuel, board):
        price = node.deed.price
        events.append(Event(
            kind="takeover_offer",
            player_id=player.id,
            other_id=deed.owner_id,
            node_id=player.node_id,
            amount=price,
        ))
        pending = TakeoverOffer(player.node_id, price, deed.owner_id)
        return _with_log(replace(state, phase=TAKEOVER, pending=pending), *events)
    # Rent again only when the ship fails to leave. A new landing on someone
    # else's deed also owes rent. An unowned deed is offered only on arrival.
    if owned_by_other and (arrived or stayed):
        return _charge_rent(state, player, board, events)
    if arrived and node.deed is not None and deed is not None and deed.owner_id is None:
        price = purchase_price(state, player.node_id, board)
        events.append(Event(
            kind="buy_offer", player_id=player.id, node_id=player.node_id, amount=price,
        ))
        return _with_log(
            replace(state, phase=BUY, pending=BuyOffer(player.node_id, price)),
            *events,
        )
    return _enter_post(state, events)


def _charge_rent(state, player, board, events):
    node_id = player.node_id
    amount = rent_due(state, node_id, player.id, board)
    owner_id = state.deeds[node_id].owner_id
    if player.credits < amount:
        events.append(Event(
            kind="debt",
            player_id=player.id,
            other_id=owner_id,
            node_id=node_id,
            amount=amount,
        ))
        pending = DebtDue(
            debtor_id=player.id,
            creditor_id=owner_id,
            amount=amount,
            node_id=node_id,
        )
        return _with_log(replace(state, phase=DEBT, pending=pending), *events)
    owner = _player(state, owner_id)
    player = replace(player, credits=player.credits - amount)
    owner = replace(owner, credits=owner.credits + amount)
    state = _put_player(state, player)
    state = _put_player(state, owner)
    events.append(Event(
        kind="rent_paid",
        player_id=player.id,
        other_id=owner_id,
        node_id=node_id,
        amount=amount,
    ))
    return _enter_post(state, events)


def _advance(state):
    active = [index for index, player in enumerate(state.players) if not player.eliminated]
    previous = current_player(state).id
    if len(active) < 2:
        winner = state.players[active[0]].id if active else previous
        return _with_log(
            replace(state, phase=GAME_OVER, pending=None),
            Event(kind="game_over", player_id=winner),
        )
    nxt = (state.turn_index + 1) % len(state.players)
    while state.players[nxt].eliminated:
        nxt = (nxt + 1) % len(state.players)
    return _with_log(
        replace(state, turn_index=nxt, phase=PRE_ROLL, pending=None, last_roll=None),
        Event(kind="turn_ended", player_id=previous, other_id=state.players[nxt].id),
    )


def _enter_post(state, events):
    return _with_log(replace(state, phase=POST_ROLL, pending=None), *events)


def _settle_debt_if_paid(state):
    if state.phase != DEBT or not isinstance(state.pending, DebtDue):
        return state
    pending = state.pending
    player = current_player(state)
    if player.credits < pending.amount:
        return state
    creditor = _player(state, pending.creditor_id)
    player = replace(player, credits=player.credits - pending.amount)
    creditor = replace(creditor, credits=creditor.credits + pending.amount)
    state = _put_player(state, player)
    state = _put_player(state, creditor)
    state = _with_log(state, Event(
        kind="debt_paid",
        player_id=player.id,
        other_id=creditor.id,
        node_id=pending.node_id,
        amount=pending.amount,
    ))
    return _enter_post(state, [])


def _finish_elimination(state, player_id):
    active = [index for index, player in enumerate(state.players) if not player.eliminated]
    if len(active) < 2:
        winner = active[0] if active else state.turn_index
        return _with_log(
            replace(state, phase=GAME_OVER, pending=None, turn_index=winner),
            Event(kind="game_over", player_id=state.players[winner].id),
        )
    nxt = (state.turn_index + 1) % len(state.players)
    while state.players[nxt].eliminated:
        nxt = (nxt + 1) % len(state.players)
    return _with_log(
        replace(state, turn_index=nxt, phase=PRE_ROLL, pending=None, last_roll=None),
        Event(kind="turn_ended", player_id=player_id, other_id=state.players[nxt].id),
    )


def _with_log(state, *events):
    return replace(state, log=state.log + events)


def _put_player(state, player):
    players = tuple(player if item.id == player.id else item for item in state.players)
    return replace(state, players=players)


def _player(state, player_id):
    for player in state.players:
        if player.id == player_id:
            return player
    raise TurnError(f"unknown player {player_id!r}")


def _node(board, node_id):
    try:
        return board.node(node_id)
    except KeyError as exc:
        raise TurnError(str(exc)) from exc


def _require_phase(state, phase):
    if state.phase != phase:
        raise TurnError(f"action requires phase {phase}, currently {state.phase}")


def _require_free_action(state):
    if state.phase not in _FREE_ACTIONS:
        raise TurnError(
            "that action is available before the roll and after landing, "
            f"currently {state.phase}"
        )


def _require_count(value, label):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise TurnError(f"{label} must be a positive integer")
    return value


def _can_escape_stranding(state, player, board):
    try:
        sale = for_sale(state.deeds, player.node_id, player.id, board)
    except FuelError as exc:
        raise TurnError(str(exc)) from exc
    rules = board.rules
    return can_reach(
        sale,
        credits=player.credits,
        fuel=player.fuel,
        target=rules.min_fuel_to_depart,
        max_fuel=rules.max_fuel,
    )


def _sale(state, player, board):
    try:
        return for_sale(state.deeds, player.node_id, player.id, board)
    except FuelError as exc:
        raise TurnError(str(exc)) from exc


def _draw_flare(state, board, player, dice):
    """Doubles: draw the top card, then pause on the reveal or go straight
    to the card's interactive phase."""
    if not state.deck:
        raise TurnError("Solar Flare deck is empty")
    card_id = state.deck[0]
    card = get_card(card_id)
    state = replace(state, deck=state.deck[1:] + (card_id,))
    state = _with_log(
        state,
        Event(kind="solar_flare", player_id=player.id, node_id=player.node_id, dice=dice),
        Event(kind="flare_drawn", player_id=player.id, detail=card_id),
    )
    if _flare_needs_choice(state, card):
        return _resolve_flare_card(state, card, board)
    return replace(state, phase=SOLAR_FLARE, pending=FlareReveal(card_id))


def _flare_needs_choice(state, card):
    """Cards with their own prompt skip the confirm entirely."""
    if card.kind == "multiplier":
        return True
    return bool(flare_deed_targets(state, card))


def _resolve_flare_card(state, card, board):
    player = current_player(state)
    if card.kind == "advance":
        return _flare_advance(state, player, card, board)
    if card.kind == "multiplier":
        return replace(
            state,
            phase=FLARE_MULTIPLIER,
            pending=FlareMultiplierPending(card.id, card.multiplier, card.fuel_cost),
        )
    if card.kind == "discover":
        player = replace(player, credits=player.credits + card.credits)
        state = _put_player(state, player)
        return _with_log(
            replace(state, phase=PRE_ROLL, pending=None),
            Event(kind="flare_discover", player_id=player.id, amount=card.credits),
        )
    if card.kind == "meteor":
        return _flare_meteor(state, player, card, board)
    if card.kind in ("lose_syndicate", "win_syndicate", "win_player"):
        if not flare_deed_targets(state, card):
            return _enter_post(state, [Event(kind="flare_no_effect", player_id=player.id)])
        return replace(
            state,
            phase=CHOOSE_FLARE_DEED,
            pending=FlareChooseDeed(card.id),
        )
    raise TurnError(f"unknown Solar Flare card kind {card.kind!r}")


def _flare_advance(state, player, card, board):
    state, player, ok = _pay_flare_fuel(state, player, card.fuel_cost, board)
    if not ok:
        return state
    origin = player.node_id
    target = card.target
    path = shortest_path(origin, target, board=board)
    player = replace(player, node_id=target)
    state = _put_player(state, player)
    option = MoveOption(
        destination_id=target,
        path=path,
        passes_earth=route_passes_earth(origin, target, board=board),
        lands_on_earth=target == board.start_id,
        pulled_back=False,
    )
    events = [Event(
        kind="flare_advance",
        player_id=player.id,
        node_id=target,
        amount=card.fuel_cost,
        detail=card.id,
        path=path,
    )]
    state, player, bonus_events = _arrival_bonuses(state, player, option, board)
    events.extend(bonus_events)
    return _resolve_landing(state, player, board, events, arrived=True, stayed=False)


def _flare_meteor(state, player, card, board):
    if player.fuel < card.fuel_cost:
        return _with_log(
            replace(state, phase=STRANDED, pending=StrandedPending(player.id), last_roll=None),
            Event(kind="flare_meteor", player_id=player.id, detail="insufficient_fuel"),
        )
    player = replace(player, fuel=player.fuel - card.fuel_cost)
    state = _put_player(state, player)
    return _enter_post(state, [Event(
        kind="flare_meteor",
        player_id=player.id,
        amount=card.fuel_cost,
    )])


def _pay_flare_fuel(state, player, cost, board):
    if cost <= 0:
        return state, player, True
    if player.fuel < cost:
        state = _with_log(
            replace(state, phase=STRANDED, pending=StrandedPending(player.id), last_roll=None),
            Event(kind="flare_fuel_short", player_id=player.id, amount=cost),
        )
        return state, player, False
    player = replace(player, fuel=player.fuel - cost)
    state = _put_player(state, player)
    return state, player, True


def _require_dice(dice):
    if not isinstance(dice, (tuple, list)) or len(dice) != 2:
        raise TurnError("dice must be two integers from 1 to 6")
    first, second = dice
    if (
        isinstance(first, bool) or isinstance(second, bool)
        or not isinstance(first, int) or not isinstance(second, int)
        or not 1 <= first <= 6 or not 1 <= second <= 6
    ):
        raise TurnError("dice must be two integers from 1 to 6")
    return (first, second)
