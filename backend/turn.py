"""One turn, as plain data.

Callers pass the dice. Nothing here reads a clock or a random source, and
nothing here writes DynamoDB. `new_game` deals the 1986 starting Credits,
Fusion pellets, and fuel-station tokens. `roll` then either moves, asks
for a destination, or stops on a hook this slice does not resolve:

- `solar_flare` — doubles. The ship stays put. The deck is a later step.
- `debt` — rent the tank of Credits cannot cover. No partial payment and
  no liquidation.
- `stranded` — a body and fewer pellets than `min_fuel_to_depart` at the
  moment of the roll. Assets stay where they are.

Pre-roll refuel, placing or buying fuel stations, and buy-back are the
same kind of hole: the phase exists (`pre_roll`), and this slice only
accepts `roll` from it. A ship that is already short on a body is stranded,
because nothing in this slice can refill the tank first.

Landing order, which matters when a bonus has to fund the rent:

1. Spend pellets and move, when the move actually leaves.
2. Earth pass or Earth land (the land bonus replaces the pass).
3. Trader Station bonus, only on the space where the ship stops.
4. Rent, or an offer to buy an unowned deed.

A stay (unpaid fuel, or wells) skips the bonuses and charges rent again
when another player owns the space. It does not offer the deed for sale a
second time. A pull-well that leaves the ship on the node it already
occupied spends the pellets and is not a new landing.
"""

from dataclasses import dataclass, replace

from board import get_board
from movement import MovementError, legal_moves

PRE_ROLL = "pre_roll"
CHOOSE_MOVE = "choose_move"
BUY = "buy"
POST_ROLL = "post_roll"
SOLAR_FLARE = "solar_flare"
DEBT = "debt"
STRANDED = "stranded"
GAME_OVER = "game_over"

_MIN_PLAYERS = 2
_MAX_PLAYERS = 6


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


@dataclass(frozen=True)
class DeedState:
    """One deed. `owner_id` None means The Syndicate still holds it.

    `has_station` is the fuel station left on a deed the Syndicate took
    back. Nothing in this slice places or removes one; buying still adds
    `station_price` when the flag is set, which is the 1986 price.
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
class SolarFlareDraw:
    kind: str = "solar_flare"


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


@dataclass(frozen=True)
class GameState:
    players: tuple
    turn_index: int
    phase: str
    deeds: dict
    station_supply: int
    pending: object | None = None
    last_roll: tuple | None = None
    log: tuple = ()


def new_game(player_ids, *, names=None, board=None):
    """Deal a game. Seat order is the order of `player_ids`.

    The opening roll that picks who goes first is not part of this slice.
    Put that player first in the tuple.
    """
    board = get_board() if board is None else board
    ids = tuple(player_ids)
    if not _MIN_PLAYERS <= len(ids) <= _MAX_PLAYERS:
        raise TurnError(f"a game has {_MIN_PLAYERS} to {_MAX_PLAYERS} players")
    if len(set(ids)) != len(ids) or any(not isinstance(pid, str) or not pid for pid in ids):
        raise TurnError("player ids must be unique non-empty strings")
    names = {} if names is None else names
    rules = board.rules
    supply = rules.total_stations - rules.start_stations * len(ids)
    if supply < 0:
        raise TurnError("not enough fuel stations for this table")
    players = tuple(
        Player(
            id=pid,
            name=names[pid] if isinstance(names.get(pid), str) and names[pid] else pid,
            node_id=board.start_id,
            credits=rules.start_credits,
            fuel=rules.start_fuel,
            unplaced_stations=rules.start_stations,
        )
        for pid in ids
    )
    deeds = {
        node.id: DeedState()
        for node in board.nodes.values()
        if node.deed is not None
    }
    return GameState(
        players=players,
        turn_index=0,
        phase=PRE_ROLL,
        deeds=deeds,
        station_supply=supply,
        log=(Event(kind="game_started", player_id=ids[0]),),
    )


def current_player(state):
    return state.players[state.turn_index]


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
        return _with_log(
            replace(state, phase=STRANDED, pending=StrandedPending(player.id), last_roll=None),
            Event(kind="stranded", player_id=player.id, node_id=player.node_id, amount=player.fuel),
        )
    state = replace(state, last_roll=dice)
    if dice[0] == dice[1]:
        return _with_log(
            replace(state, phase=SOLAR_FLARE, pending=SolarFlareDraw()),
            Event(kind="solar_flare", player_id=player.id, node_id=player.node_id, dice=dice),
        )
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
    count = 0
    for node_id, deed in state.deeds.items():
        if deed.owner_id != owner_id:
            continue
        if board.node(node_id).deed.group == group:
            count += 1
    return count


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


def purchase_price(state, node_id, board=None):
    """What The Syndicate charges for an unowned deed.

    A fuel station still on the deed adds `station_price`.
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
