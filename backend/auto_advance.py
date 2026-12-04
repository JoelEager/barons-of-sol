"""Server-side auto-roll after actions when the current player opts in."""

from __future__ import annotations

import secrets
from dataclasses import replace
from typing import Callable

from ai_player import plan_ai_step
from board import get_board
from fuel import for_sale
from game_actions import apply_action
from turn import (
    CHOOSE_MOVE,
    FLARE_MULTIPLIER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    Event,
    GameState,
    TurnError,
    complete_flare_multiplier,
    current_player,
    end_turn,
    play_solar_flare,
    roll,
)

AUTO_ADVANCE_MAX_STEPS = 32
AI_ADVANCE_MAX_STEPS = 1024

DicePair = tuple[int, int]
RollDice = Callable[[], DicePair]

_WAIT_PHASES = frozenset(
    {
        CHOOSE_MOVE,
        "buy",
        "takeover",
        "debt",
        "stranded",
        "choose_flare_lose",
        "choose_flare_win",
        "choose_flare_steal",
        "game_over",
    }
)


def default_roll_dice() -> DicePair:
    return (1 + secrets.randbelow(6), 1 + secrets.randbelow(6))


def set_auto_roll(state: GameState, player_id: str, enabled: bool) -> GameState:
    player = _player(state, player_id)
    if player.eliminated:
        raise TurnError("eliminated players cannot change auto-roll")
    updated = replace(player, auto_roll=enabled)
    players = tuple(updated if p.id == player_id else p for p in state.players)
    return replace(state, players=players)


def plan_auto_step(state: GameState) -> tuple[str, dict] | None:
    """Return the next automatic step, or None when a human decision is due."""
    if current_player(state).is_ai:
        return plan_ai_step(state)
    if state.phase in _WAIT_PHASES:
        return None
    player = current_player(state)
    if player.eliminated or not player.auto_roll:
        return None
    if state.phase in (PRE_ROLL, POST_ROLL):
        if _has_optional_action(state):
            return None
        if state.phase == PRE_ROLL:
            return ("roll", {})
        return ("end_turn", {})
    if state.phase == SOLAR_FLARE:
        return ("play_solar_flare", {})
    if state.phase == FLARE_MULTIPLIER:
        return ("complete_flare_multiplier", {})
    return None


def auto_advance(
    state: GameState,
    *,
    max_steps: int = AUTO_ADVANCE_MAX_STEPS,
    roll_dice: RollDice | None = None,
) -> GameState:
    """Apply automatic steps while the current player has auto-roll enabled."""
    roll_dice = default_roll_dice if roll_dice is None else roll_dice
    if current_player(state).is_ai:
        max_steps = max(max_steps, AI_ADVANCE_MAX_STEPS)
    steps = 0
    capped = False
    while steps < max_steps:
        planned = plan_auto_step(state)
        if planned is None:
            break
        action, args = planned
        before = state
        try:
            state = _run_auto_step(state, action, args, roll_dice)
        except TurnError:
            if before.players[before.turn_index].is_ai:
                raise
            break
        steps += 1
    else:
        capped = plan_auto_step(state) is not None
    if capped:
        player = current_player(state)
        state = _with_log(
            state,
            Event(
                kind="auto_cap",
                player_id=player.id,
                detail=f"stopped after {max_steps} automatic steps",
            ),
        )
    return state


def _run_auto_step(
    state: GameState,
    action: str,
    args: dict,
    roll_dice: RollDice,
) -> GameState:
    player = current_player(state)
    if player.is_ai:
        if action == "roll":
            args = {**args, "dice": roll_dice()}
        elif action == "complete_flare_multiplier":
            args = {**args, "dice": roll_dice()}
        state = apply_action(state, action, args)
        return _with_log(
            state,
            Event(kind="ai_action", player_id=player.id, detail=action),
        )
    if action == "roll":
        dice = roll_dice()
        state = roll(state, dice)
        return _with_log(
            state,
            Event(kind="auto_roll", player_id=player.id, dice=dice),
        )
    if action == "end_turn":
        state = end_turn(state)
        return _with_log(
            state,
            Event(kind="auto_end_turn", player_id=player.id),
        )
    if action == "play_solar_flare":
        state = play_solar_flare(state)
        return _with_log(
            state,
            Event(kind="auto_flare_draw", player_id=current_player(state).id),
        )
    if action == "complete_flare_multiplier":
        dice = roll_dice()
        state = complete_flare_multiplier(state, dice)
        return _with_log(
            state,
            Event(kind="auto_flare_roll", player_id=current_player(state).id, dice=dice),
        )
    raise TurnError(f"unknown auto step {action}")


def _has_optional_action(state: GameState) -> bool:
    """Whether a free-action phase offers a decision other than remote placement."""
    board = get_board()
    player = current_player(state)
    if any(deed.owner_id == player.id for deed in state.deeds.values()):
        return True
    if board.node(player.node_id).kind == "station":
        return True
    return _can_refuel(state, player, board)


def _can_refuel(state: GameState, player, board) -> bool:
    if player.fuel >= board.rules.max_fuel:
        return False
    sale = for_sale(state.deeds, player.node_id, player.id, board)
    return sale is not None and player.credits >= sale.price


def _with_log(state: GameState, *events: Event) -> GameState:
    return replace(state, log=state.log + events)


def _player(state: GameState, player_id: str):
    for player in state.players:
        if player.id == player_id:
            return player
    raise TurnError("player not in game")
