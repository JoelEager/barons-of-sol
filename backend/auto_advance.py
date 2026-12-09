"""Run server-controlled AI turns until a human decision is required."""

from __future__ import annotations

import secrets
from dataclasses import replace
from typing import Callable

from ai_player import plan_ai_step
from game_actions import apply_action
from turn import Event, GameState, acting_player

AI_ADVANCE_MAX_STEPS = 1024

DicePair = tuple[int, int]
RollDice = Callable[[], DicePair]

_DICE_ACTIONS = frozenset({"roll", "complete_flare_multiplier"})


def default_roll_dice() -> DicePair:
    return (1 + secrets.randbelow(6), 1 + secrets.randbelow(6))


def with_roll_dice(
    action: str,
    args: dict,
    *,
    roll_dice: RollDice,
    accept_client_dice: bool = False,
) -> dict:
    """Attach dice for roll actions; client values only when override is allowed."""
    if action not in _DICE_ACTIONS:
        return args
    resolved = dict(args)
    client = resolved.pop("dice", None)
    if accept_client_dice and client is not None:
        resolved["dice"] = client
    else:
        resolved["dice"] = roll_dice()
    return resolved


def auto_advance(
    state: GameState,
    *,
    max_steps: int = AI_ADVANCE_MAX_STEPS,
    roll_dice: RollDice | None = None,
) -> GameState:
    """Advance consecutive AI turns; human players always act explicitly."""
    roll_dice = default_roll_dice if roll_dice is None else roll_dice
    for _ in range(max_steps):
        action_args = plan_ai_step(state)
        if action_args is None:
            return state
        state = _run_ai_step(state, *action_args, roll_dice=roll_dice)
    player = acting_player(state)
    return _with_log(
        state,
        Event(
            kind="ai_action",
            player_id=player.id,
            detail=f"stopped after {max_steps} AI steps",
        ),
    )


def _run_ai_step(
    state: GameState,
    action: str,
    args: dict,
    *,
    roll_dice: RollDice,
) -> GameState:
    actor_id = acting_player(state).id
    args = with_roll_dice(action, args, roll_dice=roll_dice)
    state = apply_action(state, action, args)
    return _with_log(
        state,
        Event(kind="ai_action", player_id=actor_id, detail=action),
    )


def _with_log(state: GameState, *events: Event) -> GameState:
    return replace(state, log=state.log + events)
