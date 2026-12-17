"""Apply movement plans and hand their arrivals to landing resolution."""

from dataclasses import replace

from .core import _put_player
from .landing import _arrival_bonuses, _resolve_landing
from .model import Event, TurnError

def _apply_plan(state, plan, board, player):
    if plan.stayed:
        return _resolve_stay(state, plan, board, player)
    if len(plan.options) != 1:
        raise TurnError("the roll needs a destination choice")
    return _apply_option(state, plan, plan.options[0], board, player)

def _apply_option(state, plan, option, board, player):
    if plan.fuel_cost > player.fuel:
        raise TurnError("tank cannot pay this move")
    player = replace(
        player,
        node_id=option.destination_id,
        fuel=player.fuel - plan.fuel_cost,
    )
    state = _put_player(state, player)
    return _land(state, player, option, board, Event(
        kind="moved",
        player_id=player.id,
        node_id=option.destination_id,
        amount=plan.fuel_cost,
        dice=state.last_roll,
        path=option.path,
    ))

def _land(state, player, option, board, event):
    events = [event]
    arrived = option.destination_id != option.path[0]
    if arrived:
        state, player, bonus_events = _arrival_bonuses(state, player, option, board)
        events.extend(bonus_events)
    return _resolve_landing(state, player, board, events, arrived=arrived)

def _resolve_stay(state, plan, board, player):
    events = [Event(
        kind="stayed",
        player_id=player.id,
        node_id=player.node_id,
        dice=state.last_roll,
        detail=plan.reason,
    )]
    return _resolve_landing(state, player, board, events, arrived=False)
