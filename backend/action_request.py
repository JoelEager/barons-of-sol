"""Apply one player action and run server-side auto-advance."""

from auto_advance import auto_advance, set_auto_roll
from game_actions import ActionError, apply_action, assert_can_act
from turn import TurnError

_SET_AUTO_ROLL = "set_auto_roll"


def apply_player_action(state, player_id: str, action: str, args):
    args = {} if args is None else dict(args)
    if any(player.id == player_id and player.is_ai for player in state.players):
        raise TurnError("AI players are controlled by the server")
    try:
        if action == _SET_AUTO_ROLL:
            if "enabled" not in args:
                raise ActionError("set_auto_roll requires enabled")
            enabled = args["enabled"]
            if not isinstance(enabled, bool):
                enabled = bool(enabled)
            new_state = set_auto_roll(state, player_id, enabled)
        else:
            assert_can_act(state, player_id)
            new_state = apply_action(state, action, args)
    except (TurnError, ActionError, ValueError) as exc:
        raise exc
    return auto_advance(new_state)