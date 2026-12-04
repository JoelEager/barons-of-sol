"""Apply one player action and advance any following AI turns."""

from auto_advance import auto_advance
from game_actions import apply_action, assert_can_act
from turn import TurnError


def apply_player_action(state, player_id: str, action: str, args):
    args = {} if args is None else dict(args)
    if any(player.id == player_id and player.is_ai for player in state.players):
        raise TurnError("AI players are controlled by the server")
    assert_can_act(state, player_id)
    return auto_advance(apply_action(state, action, args))
