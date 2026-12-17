"""Map HTTP action payloads onto turn package transitions."""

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
    find_player,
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

# Action name -> (turn function, allowed argument names; None accepts any).
_HANDLERS = {
    "roll": (roll, ("dice",)),
    "choose_destination": (choose_destination, ("destination_id",)),
    "buy_deed": (buy_deed, ()),
    "decline_buy": (decline_buy, ()),
    "refuel": (refuel, ("pellets",)),
    "buy_stations": (buy_stations, ("count",)),
    "place_station": (place_station, ("node_id",)),
    "accept_takeover": (accept_takeover, ()),
    "decline_takeover": (decline_takeover, ()),
    "play_solar_flare": (play_solar_flare, ()),
    "complete_flare_multiplier": (complete_flare_multiplier, ("dice",)),
    "choose_flare_deed": (choose_flare_deed, ("node_id",)),
    "sell_tokens": (sell_tokens, ("count",)),
    "sell_deed": (sell_deed, ("node_id",)),
    "declare_bankruptcy": (declare_bankruptcy, ()),
    "resolve_stranded": (resolve_stranded, ()),
    "rename": (
        lambda state, player_id, name="": rename_player(state, player_id, name),
        ("player_id", "name"),
    ),
    "end_turn": (end_turn, ()),
    "propose_trade": (
        propose_trade,
        ("recipient_id", "give_deeds", "give_credits", "get_deeds", "get_credits"),
    ),
    "accept_trade": (accept_trade, ()),
    "decline_trade": (decline_trade, ()),
    "counter_trade": (
        counter_trade,
        ("give_deeds", "give_credits", "get_deeds", "get_credits"),
    ),
}


class ActionError(ValueError):
    """Bad action name or arguments."""


def apply_action(state, action: str, args: dict | None = None):
    args = {} if args is None else dict(args)
    handler = _HANDLERS.get(action)
    if handler is None:
        raise ActionError(f"unknown action: {action}")
    fn, allowed = handler
    unexpected = set(args) - set(allowed) if allowed is not None else set()
    if unexpected:
        raise ActionError(f"unexpected argument for {action}: {', '.join(sorted(unexpected))}")
    return fn(state, **args)


def register_action(name, handler):
    """Register an extra action handler (used by dev playtest code only)."""
    _HANDLERS[name] = (handler, None)


def assert_can_act(state, player_id: str):
    if acting_player(state).id != player_id:
        raise TurnError("not this player's turn")
    if find_player(state, player_id).eliminated:
        raise TurnError("player is eliminated")
