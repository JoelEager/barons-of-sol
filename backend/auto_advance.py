"""Server-side auto-roll after actions when the current player opts in."""

from __future__ import annotations

import secrets
from dataclasses import replace
from typing import Callable

from turn import (
    CHOOSE_MOVE,
    FLARE_MULTIPLIER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    ChooseMove,
    Event,
    GameState,
    TurnError,
    choose_destination,
    complete_flare_multiplier,
    current_player,
    end_turn,
    play_solar_flare,
    roll,
)

AUTO_ADVANCE_MAX_STEPS = 32
AUTO_ROLL_MIN_FUEL = 12

DicePair = tuple[int, int]
RollDice = Callable[[], DicePair]

_WAIT_PHASES = frozenset(
    {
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
    """Return (action, args) for the next automatic step, or None to wait."""
    if state.phase in _WAIT_PHASES:
        return None
    player = current_player(state)
    if player.eliminated or not player.auto_roll:
        return None
    if state.phase == PRE_ROLL:
        if player.fuel < AUTO_ROLL_MIN_FUEL:
            return None
        return ("roll", {})
    if state.phase == CHOOSE_MOVE:
        pending = state.pending
        if isinstance(pending, ChooseMove) and len(pending.destinations) == 1:
            return ("choose_destination", {"destination_id": pending.destinations[0]})
        return None
    if state.phase == SOLAR_FLARE:
        return ("play_solar_flare", {})
    if state.phase == FLARE_MULTIPLIER:
        return ("complete_flare_multiplier", {})
    if state.phase == POST_ROLL:
        return ("end_turn", {})
    return None


def auto_advance(
    state: GameState,
    *,
    max_steps: int = AUTO_ADVANCE_MAX_STEPS,
    roll_dice: RollDice | None = None,
) -> GameState:
    """Apply automatic steps while the current player has auto-roll enabled."""
    roll_dice = default_roll_dice if roll_dice is None else roll_dice
    steps = 0
    while steps < max_steps:
        planned = plan_auto_step(state)
        if planned is None:
            if steps == 0 and _pre_roll_low_fuel_pause(state):
                player = current_player(state)
                state = _with_log(
                    state,
                    Event(
                        kind="auto_fuel_pause",
                        player_id=player.id,
                        amount=player.fuel,
                        detail=f"auto-roll paused below {AUTO_ROLL_MIN_FUEL} pellets",
                    ),
                )
            break
        action, args = planned
        try:
            state = _run_auto_step(state, action, args, roll_dice)
        except TurnError:
            break
        steps += 1
    if steps >= max_steps and plan_auto_step(state) is not None:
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
    if action == "roll":
        dice = roll_dice()
        state = roll(state, dice)
        return _with_log(
            state,
            Event(kind="auto_roll", player_id=player.id, dice=dice),
        )
    if action == "choose_destination":
        destination_id = args["destination_id"]
        state = choose_destination(state, destination_id)
        return _with_log(
            state,
            Event(
                kind="auto_land",
                player_id=player.id,
                node_id=destination_id,
            ),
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
    if action == "end_turn":
        state = end_turn(state)
        return _with_log(
            state,
            Event(kind="auto_end_turn", player_id=player.id),
        )
    raise TurnError(f"unknown auto step {action}")


def _with_log(state: GameState, *events: Event) -> GameState:
    return replace(state, log=state.log + events)


def _pre_roll_low_fuel_pause(state: GameState) -> bool:
    player = current_player(state)
    return (
        state.phase == PRE_ROLL
        and player.auto_roll
        and not player.eliminated
        and player.fuel < AUTO_ROLL_MIN_FUEL
    )


def _player(state: GameState, player_id: str):
    for player in state.players:
        if player.id == player_id:
            return player
    raise TurnError("player not in game")