"""Apply one player action and advance any following AI turns."""

from auto_advance import RollDice, auto_advance, default_roll_dice, with_roll_dice
from game_actions import apply_action, assert_can_act
from turn import TurnError

# Seat-level actions. They need no turn, and the store writes them without
# bumping the version so they cannot stale another seat's snapshot. The
# acting seat's id is injected so handlers cannot spoof another seat.
SEAT_ACTIONS = frozenset({"rename"})


def apply_player_action(
    state,
    player_id: str,
    action: str,
    args,
    *,
    accept_client_dice: bool = False,
    roll_dice: RollDice | None = None,
):
    args = {} if args is None else dict(args)
    if any(player.id == player_id and player.is_ai for player in state.players):
        raise TurnError("AI players are controlled by the server")
    if action in SEAT_ACTIONS:
        return auto_advance(apply_action(state, action, {**args, "player_id": player_id}))
    # Dev actions are registered only by the local playtest API; any human
    # seat may run them, regardless of whose turn it is.
    if not action.startswith("dev_"):
        assert_can_act(state, player_id)
    roll = default_roll_dice if roll_dice is None else roll_dice
    args = with_roll_dice(
        action, args, roll_dice=roll, accept_client_dice=accept_client_dice
    )
    return auto_advance(apply_action(state, action, args), roll_dice=roll_dice)
