"""Map HTTP action payloads onto turn.py transitions."""

from turn import (
    TurnError,
    accept_takeover,
    accept_trade,
    acting_player,
    buy_deed,
    buy_stations,
    choose_destination,
    choose_flare_deed,
    complete_flare_multiplier,
    counter_trade,
    declare_bankruptcy,
    decline_buy,
    decline_takeover,
    decline_trade,
    end_turn,
    place_station,
    play_solar_flare,
    propose_trade,
    refuel,
    rename_player,
    resolve_stranded,
    roll,
    sell_deed,
    sell_tokens,
)

_HANDLERS = {}


class ActionError(ValueError):
    """Bad action name or arguments."""


def apply_action(state, action: str, args: dict | None = None):
    args = {} if args is None else dict(args)
    handler = _HANDLERS.get(action)
    if handler is None:
        raise ActionError(f"unknown action: {action}")
    return handler(state, **args)


def register_action(name, handler):
    """Register an extra action handler (used by dev playtest code only)."""
    _HANDLERS[name] = handler


def _register(name):
    def decorator(fn):
        _HANDLERS[name] = fn
        return fn

    return decorator


@_register("roll")
def _roll(state, dice):
    return roll(state, tuple(dice))


@_register("choose_destination")
def _choose(state, destination_id):
    return choose_destination(state, destination_id)


@_register("buy_deed")
def _buy(state):
    return buy_deed(state)


@_register("decline_buy")
def _decline_buy(state):
    return decline_buy(state)


@_register("refuel")
def _refuel(state, pellets):
    return refuel(state, pellets)


@_register("buy_stations")
def _buy_stations(state, count=1):
    return buy_stations(state, count=count)


@_register("place_station")
def _place(state, node_id):
    return place_station(state, node_id)


@_register("accept_takeover")
def _accept_takeover(state):
    return accept_takeover(state)


@_register("decline_takeover")
def _decline_takeover(state):
    return decline_takeover(state)


@_register("play_solar_flare")
def _play_flare(state):
    return play_solar_flare(state)


@_register("complete_flare_multiplier")
def _complete_mult(state, dice):
    return complete_flare_multiplier(state, tuple(dice))


@_register("choose_flare_deed")
def _choose_flare_deed(state, node_id):
    return choose_flare_deed(state, node_id)


@_register("sell_tokens")
def _sell_tokens(state, count=1):
    return sell_tokens(state, count=count)


@_register("sell_deed")
def _sell_deed(state, node_id):
    return sell_deed(state, node_id)


@_register("declare_bankruptcy")
def _bankruptcy(state):
    return declare_bankruptcy(state)


@_register("resolve_stranded")
def _strand(state):
    return resolve_stranded(state)


@_register("rename")
def _rename(state, player_id, name=""):
    return rename_player(state, player_id, name)


@_register("end_turn")
def _end(state):
    return end_turn(state)


@_register("propose_trade")
def _propose_trade(state, recipient_id, give_deeds=(), give_credits=0, get_deeds=(), get_credits=0):
    return propose_trade(
        state, recipient_id, give_deeds, give_credits, get_deeds, get_credits,
    )


@_register("accept_trade")
def _accept_trade(state):
    return accept_trade(state)


@_register("decline_trade")
def _decline_trade(state):
    return decline_trade(state)


@_register("counter_trade")
def _counter_trade(state, give_deeds=(), give_credits=0, get_deeds=(), get_credits=0):
    return counter_trade(state, give_deeds, give_credits, get_deeds, get_credits)


def assert_can_act(state, player_id: str):
    if acting_player(state).id != player_id:
        raise TurnError("not this player's turn")
    if _player(state, player_id).eliminated:
        raise TurnError("player is eliminated")


def _player(state, player_id):
    for player in state.players:
        if player.id == player_id:
            return player
    raise TurnError("player not in game")