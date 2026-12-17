"""Dice-driven movement actions and turn handoff."""

from dataclasses import replace

from board import get_board
from flare import get_card
from movement import MovementError, legal_moves
from .core import (
    _end_turn_or_game,
    _node,
    _put_player,
    _require_dice,
    _require_phase,
    _strand,
    _with_log,
    current_player,
)
from .economy import _can_escape_stranding, _eliminate
from .flares import _draw_flare, choose_flare_destination
from .model import (
    CHOOSE_MOVE,
    POST_ROLL,
    PRE_ROLL,
    ChooseMove,
    Event,
    TurnError,
)
from .travel import _apply_option, _apply_plan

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
        return _strand(
            state,
            player.id,
            Event(
                kind="stranded",
                player_id=player.id,
                node_id=player.node_id,
                amount=player.fuel,
            ),
        )
    if node.kind == "space_bar":
        return _draw_flare(state, board, player, None, event_kind="space_bar")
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
    """Take one of the offered destinations — the roll's, or a flare card's."""
    board = get_board() if board is None else board
    _require_phase(state, CHOOSE_MOVE)
    pending = state.pending
    if not isinstance(pending, ChooseMove) or destination_id not in pending.destinations:
        raise TurnError(f"{destination_id!r} is not one of the offered destinations")
    player = current_player(state)
    fuel = player.fuel
    if pending.card_id is not None:
        card = get_card(pending.card_id)
        if card.kind != "multiplier":
            return choose_flare_destination(state, destination_id, board=board)
        distance = (state.last_roll[0] + state.last_roll[1]) * card.multiplier
        fuel = None
    else:
        distance = state.last_roll[0] + state.last_roll[1]
    try:
        plan = legal_moves(player.node_id, distance, fuel=fuel, board=board)
    except MovementError as exc:
        raise TurnError(str(exc)) from exc
    option = next((item for item in plan.options if item.destination_id == destination_id), None)
    if option is None:
        raise TurnError(f"{destination_id!r} is not a legal destination")
    if fuel is None:
        plan = replace(plan, fuel_cost=0)
    return _apply_option(state, plan, option, board, player)

def end_turn(state, *, board=None):
    """Hand the turn to the next player who is still in the game.

    Ending `rules.camp_turn_limit` turns in a row on the same node is
    camping, and the camper is eliminated instead.
    """
    board = get_board() if board is None else board
    _require_phase(state, POST_ROLL)
    player = current_player(state)
    camped_again = player.node_id == player.camp_node_id
    camp_turns = player.camp_turns + 1 if camped_again else 1
    if camp_turns >= board.rules.camp_turn_limit:
        return _eliminate(state, player, "camping")
    state = _put_player(
        state,
        replace(player, camp_node_id=player.node_id, camp_turns=camp_turns),
    )
    if camped_again:
        state = _with_log(
            state,
            Event(
                kind="camp_warning",
                player_id=player.id,
                node_id=player.node_id,
                amount=board.rules.camp_turn_limit - camp_turns,
            ),
        )
    return _end_turn_or_game(state, current_player(state).id)
