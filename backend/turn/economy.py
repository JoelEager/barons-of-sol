"""Fuel, depot, deed-sale, debt, and elimination rules for a turn."""

from dataclasses import replace

from board import get_board
from fuel import FuelError, can_reach, for_sale, owners_in_group
from .core import (
    _finish_elimination,
    _node,
    find_player,
    _put_player,
    _require_count,
    _require_free_action,
    _require_phase,
    _settle_debt_if_paid,
    _with_log,
    current_player,
)
from .model import (
    DEBT,
    STRANDED,
    _FREE_ACTIONS,
    DebtDue,
    DeedState,
    Event,
    StrandedPending,
    TurnError,
)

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
        payee = find_player(state, sale.payee_id)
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
    if not owns_body(state, player.id, node):
        raise TurnError("a Fuel Depot goes on a planet or moon you own")
    if state.deeds[node_id].has_station:
        raise TurnError("that body already has a Fuel Depot")
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(owner_id=player.id, has_station=True)
    player = replace(player, unplaced_stations=player.unplaced_stations - 1)
    state = _put_player(replace(state, deeds=deeds), player)
    return _with_log(state, Event(
        kind="placed_station", player_id=player.id, node_id=node_id,
    ))

def owns_body(state, player_id, node) -> bool:
    held = state.deeds.get(node.id)
    return (
        node.kind == "body"
        and node.deed is not None
        and held is not None
        and held.owner_id == player_id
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
    refund.
    """
    board = get_board() if board is None else board
    if state.phase not in _FREE_ACTIONS and state.phase != DEBT:
        raise TurnError(f"deeds cannot be sold during {state.phase}")
    player = current_player(state)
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
    board = get_board() if board is None else board
    _require_phase(state, DEBT)
    pending = state.pending
    if not isinstance(pending, DebtDue):
        raise TurnError("no debt is owed")
    player = current_player(state)
    if player.credits >= pending.amount:
        raise TurnError("the debt can be paid")
    if player.credits + _liquidation_value(state, player.id, board) >= pending.amount:
        raise TurnError("sell deeds or Fuel Depots to cover the debt")
    creditor = find_player(state, pending.creditor_id)
    deeds = dict(state.deeds)
    taken = []
    for node_id, held in deeds.items():
        if held.owner_id == player.id:
            deeds[node_id] = DeedState(owner_id=creditor.id, has_station=held.has_station)
            taken.append(node_id)
    holdings = {
        "credits": player.credits,
        "deeds": tuple(taken),
        "stations": player.unplaced_stations,
    }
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
        holdings=holdings,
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
    player = find_player(state, pending.player_id)
    return _eliminate(state, player, "stranded")

def _liquidation_value(state, player_id, board):
    """What The Syndicate would pay for everything `player_id` still holds:
    unplaced Fuel Depots plus the buyback price of each owned deed."""
    player = find_player(state, player_id)
    total = player.unplaced_stations * board.rules.station_price
    for node_id, held in state.deeds.items():
        if held.owner_id == player_id:
            total += buyback_price(state, node_id, board)
    return total


def _eliminate(state, player, detail):
    """Drop `player` from the game; holdings return to The Syndicate.

    Deeds return to The Syndicate with any Fuel Depot still on them.
    Unplaced Fuel Depots return to the supply. Credits return to The Syndicate,
    which means they leave play.
    """
    deeds = dict(state.deeds)
    for node_id, held in deeds.items():
        if held.owner_id == player.id:
            deeds[node_id] = DeedState(owner_id=None, has_station=held.has_station)
    returned = player.unplaced_stations
    last_node_id = player.node_id
    player = replace(player, credits=0, unplaced_stations=0, eliminated=True, node_id="")
    state = _put_player(
        replace(state, deeds=deeds, station_supply=state.station_supply + returned),
        player,
    )
    state = _with_log(state, Event(
        kind="eliminated",
        player_id=player.id,
        detail=detail,
        node_id=last_node_id,
    ))
    return _finish_elimination(state, player.id)

def group_count(state, owner_id, group, board=None):
    """How many deeds in `group` `owner_id` holds."""
    board = get_board() if board is None else board
    return owners_in_group(state.deeds, board, owner_id, group)

def group_income(deeds, board, owner_id, group):
    """Sum of each owned deed's rent at the owner's count in `group`."""
    count = owners_in_group(deeds, board, owner_id, group)
    if count == 0:
        return 0
    total = 0
    for node_id, held in deeds.items():
        if held.owner_id != owner_id:
            continue
        node = board.node(node_id)
        if node.deed is None or node.deed.group != group or not node.deed.rent:
            continue
        if count > len(node.deed.rent):
            raise TurnError(f"rent table does not cover {count} deeds in {group}")
        total += node.deed.rent[count - 1]
    return total

def rent_due(state, node_id, payer_id, board=None):
    """Credits owed for landing on, or failing to leave, `node_id`.

    Zero on your own deed, on a Syndicate deed, on a deed with no rent
    table, and on a space with no deed. Otherwise the deed table indexed
    by how many of that group the owner holds.
    """
    board = get_board() if board is None else board
    node = _node(board, node_id)
    if node.deed is None or not node.deed.rent or node_id not in state.deeds:
        return 0
    owner_id = state.deeds[node_id].owner_id
    if owner_id is None or owner_id == payer_id:
        return 0
    count = group_count(state, owner_id, node.deed.group, board)
    if count < 1 or count > len(node.deed.rent):
        raise TurnError(f"rent table does not cover {count} deeds in {node.deed.group}")
    return node.deed.rent[count - 1]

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
    return _sticker_price(node, held, board)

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
    return _sticker_price(node, deed, board)

def _sticker_price(node, held, board):
    """Deed price plus `station_price` when a Fuel Depot is still on it."""
    price = node.deed.price
    if held.has_station:
        price += board.rules.station_price
    return price

def _can_escape_stranding(state, player, board):
    sale = _sale(state, player, board)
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
