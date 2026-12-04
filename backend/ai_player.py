"""A naive server-controlled player.

The policy is deterministic apart from dice: take the first offered choice,
buy what it can afford, refuel for an immediate departure, and liquidate
assets before declaring bankruptcy. It never waits for a browser decision.
"""

from board import get_board
from fuel import for_sale
from turn import (
    BUY,
    CHOOSE_FLARE_LOSE,
    CHOOSE_FLARE_STEAL,
    CHOOSE_FLARE_WIN,
    CHOOSE_MOVE,
    DEBT,
    FLARE_MULTIPLIER,
    GAME_OVER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    STRANDED,
    TAKEOVER,
    GameState,
    TurnError,
    current_player,
)


def plan_ai_step(state: GameState) -> tuple[str, dict] | None:
    """Choose one legal action for the current AI seat, or None for a human."""
    player = current_player(state)
    if not player.is_ai or player.eliminated or state.phase == GAME_OVER:
        return None
    if state.phase == PRE_ROLL:
        return _free_action_step(state, player, pre_roll=True)
    if state.phase == POST_ROLL:
        return _free_action_step(state, player, pre_roll=False)
    if state.phase == CHOOSE_MOVE:
        return ("choose_destination", {"destination_id": state.pending.destinations[0]})
    if state.phase == BUY:
        action = "buy_deed" if player.credits >= state.pending.price else "decline_buy"
        return (action, {})
    if state.phase == TAKEOVER:
        action = "accept_takeover" if player.credits >= state.pending.price else "decline_takeover"
        return (action, {})
    if state.phase == SOLAR_FLARE:
        return ("play_solar_flare", {})
    if state.phase == FLARE_MULTIPLIER:
        return ("complete_flare_multiplier", {})
    if state.phase == CHOOSE_FLARE_LOSE:
        return ("flare_return_deed", {"node_id": _owned_deeds(state, player.id)[0]})
    if state.phase == CHOOSE_FLARE_WIN:
        node_id = next(nid for nid, deed in state.deeds.items() if deed.owner_id is None)
        return ("flare_claim_deed", {"node_id": node_id})
    if state.phase == CHOOSE_FLARE_STEAL:
        node_id, deed = next(
            (nid, deed)
            for nid, deed in state.deeds.items()
            if deed.owner_id not in (None, player.id)
        )
        return ("flare_steal_deed", {"victim_id": deed.owner_id, "node_id": node_id})
    if state.phase == STRANDED:
        return ("resolve_stranded", {})
    if state.phase == DEBT:
        if player.unplaced_stations:
            return ("sell_tokens", {"count": player.unplaced_stations})
        owned = _owned_deeds(state, player.id)
        if owned:
            return ("sell_deed", {"node_id": owned[0]})
        return ("declare_bankruptcy", {})
    raise TurnError(f"AI cannot act during {state.phase}")


def _free_action_step(state, player, *, pre_roll):
    board = get_board()
    target = board.rules.min_fuel_to_depart if pre_roll else board.rules.max_fuel
    sale = for_sale(state.deeds, player.node_id, player.id, board)
    if sale is not None and player.fuel < target:
        pellets = min(target, board.rules.max_fuel) - player.fuel
        if player.credits >= sale.price * pellets:
            return ("refuel", {"pellets": pellets})
    if player.unplaced_stations:
        targets = [
            node_id
            for node_id in state.deeds
            if _can_place_station(state, player.id, node_id, board)
        ]
        if targets:
            return ("place_station", {"node_id": targets[0]})
    return ("roll" if pre_roll else "end_turn", {})


def _can_place_station(state, player_id, node_id, board):
    node = board.node(node_id)
    held = state.deeds[node_id]
    return (
        node.kind == "body"
        and node.deed is not None
        and held.owner_id == player_id
        and not held.has_station
    )


def _owned_deeds(state, player_id):
    return [node_id for node_id, deed in state.deeds.items() if deed.owner_id == player_id]
