"""In-memory game store for local play and automated smoke tests (not deployed)."""

import json

from state_codec import state_to_document
from state_store import (
    ConflictError,
    ForbiddenError,
    GameRecord,
    NotFoundError,
    StoreError,
    _expires_at,
    _join_game,
    _perform_action,
    _record_from_item,
    _resume_ai,
    allocate_game_code,
    prepare_game,
    public_view,
)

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
    state, tokens, seats = prepare_game(
        player_ids,
        names=names,
        ai_players=ai_players,
        hotseat_players=hotseat_players,
        flare_deck=flare_deck,
        dev_state=dev_state,
        first_player=first_player,
    )
    version = 1
    expires_at = _expires_at()
    game_id = allocate_game_code(lambda code: code not in _MEMORY)
    item = {
        "pk": game_id,
        "version": version,
        "state": json.dumps(state_to_document(state)),
        "tokens": tokens,
        "expires_at": expires_at,
    }
    _MEMORY[game_id] = item
    record = GameRecord(
        game_id=game_id, version=version, state=state, tokens=tokens, expires_at=expires_at
    )
    return record, seats


def load_game(_table_name, _client, game_id: str) -> GameRecord:
    item = _MEMORY.get(game_id)
    if item is None:
        raise NotFoundError("game not found")
    return _record_from_item(game_id, item)


def resume_ai(table_name, client, game_id: str) -> GameRecord:
    return _resume_ai(load_game, save_state, table_name, client, game_id)


def join_game(table_name, client, game_id: str, player_id: str) -> dict:
    return _join_game(load_game, table_name, client, game_id, player_id)


def save_state(
    _table_name, _client, game_id: str, expected_version: int, state, *, bump_version=True
) -> tuple[int, int]:
    new_version = expected_version + 1 if bump_version else expected_version
    expires_at = _expires_at()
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
    return _perform_action(
        load_game,
        save_state,
        table_name,
        client,
        game_id,
        token,
        expected_version,
        action,
        args,
        cfg=cfg,
        player_id=player_id,
    )