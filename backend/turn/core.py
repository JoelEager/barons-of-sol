"""Shared state transitions and validation for turn actions."""

from dataclasses import replace

from board import get_board
from .model import (
    DEBT,
    GAME_OVER,
    GAME_SEAT_IDS,
    POST_ROLL,
    PRE_ROLL,
    STRANDED,
    TRADE_OFFER,
    _FREE_ACTIONS,
    _MAX_NAME_LENGTH,
    _MAX_PLAYERS,
    _MIN_PLAYERS,
    DebtDue,
    DeedState,
    Event,
    GameState,
    Player,
    StrandedPending,
    TradeOffer,
    TurnError,
)


def _seat_display_name(seat_id: str) -> str:
    return seat_id[:1].upper() + seat_id[1:]


def new_game(
    player_ids,
    *,
    board=None,
    flare_deck=None,
    ai_players=(),
    hotseat_players=(),
    first_player=None,
):
    """Deal a game. `player_ids` must be the first N entries of `GAME_SEAT_IDS`.

    `first_player` names the seat that opens the game (default: the first
    seat). Callers that want a random opener pick one themselves — this
    module stays free of random sources.
    """
    board = get_board() if board is None else board
    ids = tuple(player_ids)
    if not _MIN_PLAYERS <= len(ids) <= _MAX_PLAYERS:
        raise TurnError(f"a game has {_MIN_PLAYERS} to {_MAX_PLAYERS} players")
    expected = GAME_SEAT_IDS[: len(ids)]
    if ids != expected:
        raise TurnError("player ids must be the first seats in table order")
    ai_players = frozenset(ai_players)
    if not ai_players <= set(ids):
        raise TurnError("AI players must be seats in this game")
    if len(ai_players) >= len(ids):
        raise TurnError("at least one player must be human")
    hotseat_players = frozenset(hotseat_players)
    if not hotseat_players <= set(ids):
        raise TurnError("hot seat players must be seats in this game")
    if hotseat_players & ai_players:
        raise TurnError("a seat cannot be both AI and hot seat")
    if first_player is None:
        start_index = 0
    elif first_player in ids:
        start_index = ids.index(first_player)
    else:
        raise TurnError("first_player must be a seat in this game")
    rules = board.rules
    supply = rules.total_stations - rules.start_stations * len(ids)
    if supply < 0:
        raise TurnError("not enough Fuel Depots for this table")
    players = tuple(
        Player(
            id=pid,
            name=_seat_display_name(pid),
            node_id=board.start_id,
            credits=rules.start_credits,
            fuel=rules.start_fuel,
            unplaced_stations=rules.start_stations,
            is_ai=pid in ai_players,
            is_hotseat=pid in hotseat_players,
        )
        for pid in ids
    )
    deeds = {
        node.id: DeedState()
        for node in board.nodes.values()
        if node.deed is not None
    }
    if flare_deck is None:
        from flare import default_deck_order

        flare_deck = default_deck_order()
    else:
        from flare import DECK_SIZE

        flare_deck = tuple(flare_deck)
        if len(flare_deck) != DECK_SIZE:
            raise TurnError(f"flare_deck must list exactly {DECK_SIZE} card ids")
    return GameState(
        players=players,
        turn_index=start_index,
        phase=PRE_ROLL,
        deeds=deeds,
        station_supply=supply,
        deck=flare_deck,
        log=(Event(kind="game_started", player_id=ids[start_index]),),
    )

def current_player(state):
    return state.players[state.turn_index]

def acting_player(state):
    """The seat that may take the next action.

    During a trade the partner can answer on the opener's turn. Every other
    phase still belongs to the turn owner.
    """
    pending = state.pending
    if state.phase == TRADE_OFFER and isinstance(pending, TradeOffer):
        return find_player(state, pending.acting_id)
    return current_player(state)

def rename_player(state, player_id, name):
    """Change a seat's display name. Not a turn action: allowed any time."""
    if not isinstance(name, str):
        raise TurnError("name must be a string")
    name = name.strip()
    if not name:
        raise TurnError("name must be a non-empty string")
    if len(name) > _MAX_NAME_LENGTH:
        raise TurnError(f"names are limited to {_MAX_NAME_LENGTH} characters")
    player = find_player(state, player_id)
    state = _put_player(state, replace(player, name=name))
    if player.name == name:
        return state
    return _with_log(state, Event(kind="renamed", player_id=player_id, detail=player.name))

def _end_turn_or_game(state, previous_id):
    active = [index for index, player in enumerate(state.players) if not player.eliminated]
    if len(active) < 2:
        winner = active[0] if active else state.turn_index
        return _with_log(
            replace(state, phase=GAME_OVER, pending=None, turn_index=winner),
            Event(kind="game_over", player_id=state.players[winner].id),
        )
    return _pass_turn(state, previous_id)

def _enter_post(state, events):
    return _with_log(replace(state, phase=POST_ROLL, pending=None), *events)

def _settle_debt_if_paid(state):
    if state.phase != DEBT or not isinstance(state.pending, DebtDue):
        return state
    pending = state.pending
    player = current_player(state)
    if player.credits < pending.amount:
        return state
    state = _transfer(state, player.id, pending.creditor_id, pending.amount)
    state = _with_log(state, Event(
        kind="debt_paid",
        player_id=player.id,
        other_id=pending.creditor_id,
        node_id=pending.node_id,
        amount=pending.amount,
    ))
    return _enter_post(state, [])

def _pass_turn(state, previous_id):
    """Hand the turn to the next seat still in the game."""
    nxt = (state.turn_index + 1) % len(state.players)
    while state.players[nxt].eliminated:
        nxt = (nxt + 1) % len(state.players)
    return _with_log(
        replace(
            state,
            turn_index=nxt,
            phase=PRE_ROLL,
            pending=None,
            last_roll=None,
            trade_declines={},
        ),
        Event(kind="turn_ended", player_id=previous_id, other_id=state.players[nxt].id),
    )

def _with_log(state, *events):
    return replace(state, log=state.log + events)

def _put_player(state, player):
    players = tuple(player if item.id == player.id else item for item in state.players)
    return replace(state, players=players)

def _transfer(state, from_id, to_id, amount):
    if from_id == to_id:
        return state
    payer = find_player(state, from_id)
    state = _put_player(state, replace(payer, credits=payer.credits - amount))
    if to_id is not None:
        payee = find_player(state, to_id)
        state = _put_player(state, replace(payee, credits=payee.credits + amount))
    return state

def _set_owner(state, node_ids, owner_id):
    deeds = dict(state.deeds)
    for node_id in node_ids:
        deeds[node_id] = replace(deeds[node_id], owner_id=owner_id)
    return replace(state, deeds=deeds)

def owned_deeds(state, player_id) -> list[str]:
    return [nid for nid, held in state.deeds.items() if held.owner_id == player_id]

def _strand(state, player_id, event):
    return _with_log(
        replace(state, phase=STRANDED, pending=StrandedPending(player_id), last_roll=None),
        event,
    )

def find_player(state, player_id):
    for player in state.players:
        if player.id == player_id:
            return player
    raise TurnError(f"unknown player {player_id!r}")

def _node(board, node_id):
    try:
        return board.node(node_id)
    except KeyError as exc:
        raise TurnError(str(exc)) from exc

def _require_phase(state, phase):
    if state.phase != phase:
        raise TurnError(f"action requires phase {phase}, currently {state.phase}")

def _require_pending(state, phase, cls, message):
    _require_phase(state, phase)
    pending = state.pending
    if not isinstance(pending, cls):
        raise TurnError(message)
    return pending

def _require_free_action(state):
    if state.phase not in _FREE_ACTIONS:
        raise TurnError(
            "that action is available before the roll and after landing, "
            f"currently {state.phase}"
        )

def _require_count(value, label):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise TurnError(f"{label} must be a positive integer")
    return value

def _require_dice(dice):
    if not isinstance(dice, (tuple, list)) or len(dice) != 2:
        raise TurnError("dice must be two integers from 1 to 6")
    first, second = dice
    if (
        isinstance(first, bool) or isinstance(second, bool)
        or not isinstance(first, int) or not isinstance(second, int)
        or not 1 <= first <= 6 or not 1 <= second <= 6
    ):
        raise TurnError("dice must be two integers from 1 to 6")
    return (first, second)
