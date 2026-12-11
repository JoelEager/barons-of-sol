"""In-memory game store for local play and automated smoke tests (not deployed)."""

import json
import secrets
import time

import config
from action_request import SEAT_ACTIONS, apply_player_action
from ai_player import plan_ai_step
from auto_advance import auto_advance
from game_actions import ActionError
from state_codec import state_from_document, state_to_document, state_to_public
from state_store import (
    ROW_TTL_SECONDS,
    ConflictError,
    ForbiddenError,
    GameRecord,
    NotFoundError,
    StoreError,
    _is_ai,
    _is_hotseat,
    public_view,
    resolve_player_id,
)
from flare import shuffled_deck_order
from turn import TurnError, new_game

_MEMORY: dict[str, dict] = {}

__all__ = [
    "ConflictError",
    "ForbiddenError",
    "GameRecord",
    "NotFoundError",
    "StoreError",
    "create_game",
    "join_game",
    "load_game",
    "perform_action",
    "public_view",
    "reset_memory_store",
    "resume_ai",
]


def reset_memory_store():
    _MEMORY.clear()


def create_game(
    _table_name,
    _client,
    player_ids,
    *,
    names=None,
    flare_deck=None,
    dev_state=None,
    ai_players=(),
    hotseat_players=(),
    first_player=None,
) -> tuple[GameRecord, list[dict]]:
    game_id = secrets.token_urlsafe(12)
    ai_players = frozenset(ai_players)
    hotseat_players = frozenset(hotseat_players)
    if dev_state is not None:
        state = state_from_document(dev_state)
        roster = tuple(player.id for player in state.players)
        if roster != tuple(player_ids):
            raise StoreError("devState players must match the players list")
        if any(
            player.id in ai_players and not player.is_ai for player in state.players
        ):
            raise StoreError("devState must mark every configured AI player")
        if any(
            player.id in hotseat_players and not player.is_hotseat
            for player in state.players
        ):
            raise StoreError("devState must mark every configured hot seat player")
    else:
        if flare_deck is None:
            flare_deck = shuffled_deck_order()
        if first_player is None:
            first_player = secrets.SystemRandom().choice(tuple(player_ids))
        state = new_game(
            tuple(player_ids),
            names=names,
            flare_deck=flare_deck,
            ai_players=ai_players,
            hotseat_players=hotseat_players,
            first_player=first_player,
        )
    state = auto_advance(state)
    tokenless = {p.id for p in state.players if p.is_ai or p.is_hotseat}
    tokens = {
        secrets.token_urlsafe(18): pid for pid in player_ids if pid not in tokenless
    }
    version = 1
    expires_at = int(time.time()) + ROW_TTL_SECONDS
    item = {
        "pk": game_id,
        "version": version,
        "state": json.dumps(state_to_document(state)),
        "tokens": tokens,
        "expires_at": expires_at,
    }
    if game_id in _MEMORY:
        raise StoreError("game id collision")
    _MEMORY[game_id] = item
    record = GameRecord(
        game_id=game_id, version=version, state=state, tokens=tokens, expires_at=expires_at
    )
    seats = [{"playerId": pid, "token": token} for token, pid in tokens.items()]
    seats.sort(key=lambda row: player_ids.index(row["playerId"]))
    return record, seats


def load_game(_table_name, _client, game_id: str) -> GameRecord:
    item = _MEMORY.get(game_id)
    if item is None:
        raise NotFoundError("game not found")
    state = state_from_document(json.loads(item["state"]))
    return GameRecord(
        game_id=game_id,
        version=int(item["version"]),
        state=state,
        tokens=dict(item["tokens"]),
        expires_at=item.get("expires_at"),
    )


def resume_ai(_table_name, _client, game_id: str) -> GameRecord:
    record = load_game(_table_name, _client, game_id)
    if plan_ai_step(record.state) is None:
        return record
    new_state = auto_advance(record.state)
    version, expires_at = save_state(_table_name, _client, game_id, record.version, new_state)
    return GameRecord(game_id, version, new_state, record.tokens, expires_at)


def join_game(table_name, client, game_id: str, player_id: str) -> dict:
    record = load_game(table_name, client, game_id)
    if _is_ai(record.state, player_id):
        raise ForbiddenError("AI players cannot be joined")
    if _is_hotseat(record.state, player_id):
        raise ForbiddenError("hot seat players share the host's token")
    for token, pid in record.tokens.items():
        if pid == player_id:
            return {
                "playerId": player_id,
                "token": token,
                "version": record.version,
                "expiresAt": record.expires_at,
            }
    raise NotFoundError("player not in this game")


def save_state(
    _table_name, _client, game_id: str, expected_version: int, state, *, bump_version=True
) -> tuple[int, int]:
    new_version = expected_version + 1 if bump_version else expected_version
    expires_at = int(time.time()) + ROW_TTL_SECONDS
    current = _MEMORY.get(game_id)
    if current is None:
        raise NotFoundError("game not found")
    if int(current["version"]) != expected_version:
        raise ConflictError("version mismatch")
    merged = dict(current)
    merged["version"] = new_version
    merged["state"] = json.dumps(state_to_document(state))
    merged["expires_at"] = expires_at
    _MEMORY[game_id] = merged
    return new_version, expires_at


def perform_action(
    table_name,
    client,
    game_id,
    token,
    expected_version,
    action,
    args,
    *,
    cfg=None,
    player_id=None,
):
    record = load_game(table_name, client, game_id)
    player_id = resolve_player_id(record, token, player_id)
    if _is_ai(record.state, player_id):
        raise ForbiddenError("AI players are controlled by the server")
    if record.version != expected_version:
        raise ConflictError("version mismatch")
    try:
        new_state = apply_player_action(
            record.state,
            player_id,
            action,
            args,
            accept_client_dice=config.dev_tools_enabled(cfg or {}),
        )
    except (TurnError, ActionError, ValueError) as exc:
        raise StoreError(str(exc)) from exc
    version, expires_at = save_state(
        table_name,
        client,
        game_id,
        expected_version,
        new_state,
        bump_version=action not in SEAT_ACTIONS,
    )
    return version, state_to_public(new_state), expires_at