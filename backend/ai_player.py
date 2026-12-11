"""A naive server-controlled player with a fixed, short-sighted strategy.

During a free-action phase, the AI buys Fuel Depots until it holds three
unplaced while at a Trader Station, limited by its Credits and the supply.
If it has few fuel pellets on its own station-eligible body, it first places
a Fuel Depot there and then refuels for free. It otherwise refuels before
rolling toward a tunable target, selling a deed when the Credits in hand
cannot cover the fill; after moving it buys as much of a full tank as the
Credits cover. A partial buy still lifts the tank to the departure minimum.
It never places Fuel Depots on remote properties.

It chooses randomly among offered destinations and deed claims, always
accepts affordable purchase and takeover offers, and resolves other
required choices without further planning. When in debt, it sells just
enough unplaced Fuel Depots to cover what it owes while keeping one in
reserve, then owned deeds one at a time, and the last depot only once the
deeds are gone, before declaring bankruptcy. It never opens a trade. When
a trade is waiting on it, it answers from `ai_trade` and does not wait
for a browser decision.
"""

import secrets

from ai_trade import plan_ai_trade
from board import get_board
from flare import get_card
from fuel import for_sale
from turn import (
    BUY,
    CHOOSE_FLARE_DEED,
    CHOOSE_MOVE,
    DEBT,
    FLARE_MULTIPLIER,
    GAME_OVER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    STRANDED,
    TAKEOVER,
    TRADE_OFFER,
    GameState,
    TurnError,
    acting_player,
    flare_deed_targets,
)

STATION_TOKEN_TARGET = 3
FUEL_DEPOT_PLACEMENT_THRESHOLD = 16
PRE_ROLL_FUEL_TARGET = 9
DEBT_TOKEN_RESERVE = 1


def plan_ai_step(state: GameState) -> tuple[str, dict] | None:
    """Choose one legal action for the acting AI seat, or None for a human."""
    player = acting_player(state)
    if not player.is_ai or player.eliminated or state.phase == GAME_OVER:
        return None
    if state.phase == TRADE_OFFER:
        return plan_ai_trade(state)
    if state.phase == PRE_ROLL:
        return _free_action_step(state, player, pre_roll=True)
    if state.phase == POST_ROLL:
        return _free_action_step(state, player, pre_roll=False)
    if state.phase == CHOOSE_MOVE:
        return ("choose_destination", {"destination_id": _choice(state.pending.destinations)})
    if state.phase == BUY:
        action = "buy_deed" if player.credits >= state.pending.price else "decline_buy"
        return (action, {})
    if state.phase == TAKEOVER:
        affordable = player.credits >= state.pending.price
        action = "accept_takeover" if affordable else "decline_takeover"
        return (action, {})
    if state.phase == SOLAR_FLARE:
        return ("play_solar_flare", {})
    if state.phase == FLARE_MULTIPLIER:
        return ("complete_flare_multiplier", {})
    if state.phase == CHOOSE_FLARE_DEED:
        card = get_card(state.pending.card_id)
        node_id = _choice(flare_deed_targets(state, card))
        return ("choose_flare_deed", {"node_id": node_id})
    if state.phase == STRANDED:
        return ("resolve_stranded", {})
    if state.phase == DEBT:
        board = get_board()
        needed = max(
            0,
            -(-(state.pending.amount - player.credits) // board.rules.station_price),
        )
        sellable = player.unplaced_stations - DEBT_TOKEN_RESERVE
        if needed and sellable > 0:
            return ("sell_tokens", {"count": min(sellable, needed)})
        owned = _owned_deeds(state, player.id)
        if owned:
            return ("sell_deed", {"node_id": _choice(owned)})
        if needed and player.unplaced_stations:
            return ("sell_tokens", {"count": min(player.unplaced_stations, needed)})
        return ("declare_bankruptcy", {})
    raise TurnError(f"AI cannot act during {state.phase}")


def _free_action_step(state, player, *, pre_roll):
    board = get_board()
    if pre_roll:
        target = max(PRE_ROLL_FUEL_TARGET, board.rules.min_fuel_to_depart)
    else:
        target = board.rules.max_fuel
    if board.node(player.node_id).kind == "station":
        needed = max(0, STATION_TOKEN_TARGET - player.unplaced_stations)
        count = min(needed, state.station_supply, player.credits // board.rules.station_price)
        if count:
            return ("buy_stations", {"count": count})
    if (
        player.fuel < target
        and player.fuel < FUEL_DEPOT_PLACEMENT_THRESHOLD
        and player.unplaced_stations
        and _can_place_station(state, player.id, player.node_id, board)
    ):
        return ("place_station", {"node_id": player.node_id})
    sale = for_sale(state.deeds, player.node_id, player.id, board)
    if sale is not None and player.fuel < target:
        pellets = min(target, board.rules.max_fuel) - player.fuel
        if pre_roll and sale.price and player.credits < sale.price * pellets:
            owned = _owned_deeds(state, player.id)
            if owned:
                return ("sell_deed", {"node_id": _choice(owned)})
        if sale.price:
            pellets = min(pellets, player.credits // sale.price)
        pellets = max(pellets, board.rules.min_fuel_to_depart - player.fuel)
        if pellets and player.credits >= sale.price * pellets:
            return ("refuel", {"pellets": pellets})
    return ("roll" if pre_roll else "end_turn", {})


def _can_place_station(state, player_id, node_id, board):
    node = board.node(node_id)
    held = state.deeds.get(node_id)
    return (
        node.kind == "body"
        and node.deed is not None
        and held is not None
        and held.owner_id == player_id
        and not held.has_station
    )


def _owned_deeds(state, player_id):
    return [node_id for node_id, deed in state.deeds.items() if deed.owner_id == player_id]


def _choice(options):
    return options[secrets.randbelow(len(options))]
