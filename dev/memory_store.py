"""In-memory game store for local play and automated smoke tests (not deployed)."""

import json

from state_codec import state_to_document
from state_store import (
    ConflictError,
    ForbiddenError,
    GameRecord,
    NotFoundError,
    StoreError,
    allocate_game_code,
    join_on_store,
    perform_action_on_store,
    prepare_game,
    public_view,
    record_from_item,
    resume_ai_on_store,
    row_expires_at,
)

__all__ = [
    "ConflictError",
    "ForbiddenError",
    "GameRecord",
    "MemoryGameStore",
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


class MemoryGameStore:
    """GameStore backed by a process-local dict. Same load/save seam as DynamoDB."""

    def __init__(self):
        self._memory: dict[str, dict] = {}

    def reset(self):
        self._memory.clear()

    def create(
        self,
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
        expires_at = row_expires_at()
        game_id = allocate_game_code(lambda code: code not in self._memory)
        self._memory[game_id] = {
            "pk": game_id,
            "version": version,
            "state": json.dumps(state_to_document(state)),
            "tokens": tokens,
            "expires_at": expires_at,
        }
        record = GameRecord(
            game_id=game_id, version=version, state=state, tokens=tokens, expires_at=expires_at
        )
        return record, seats

    def load(self, game_id: str) -> GameRecord:
        item = self._memory.get(game_id)
        if item is None:
            raise NotFoundError("game not found")
        return record_from_item(game_id, item)

    def save(
        self,
        game_id: str,
        expected_version: int,
        state,
        *,
        bump_version: bool = True,
    ) -> tuple[int, int]:
        new_version = expected_version + 1 if bump_version else expected_version
        expires_at = row_expires_at()
        current = self._memory.get(game_id)
        if current is None:
            raise NotFoundError("game not found")
        if int(current["version"]) != expected_version:
            raise ConflictError("version mismatch")
        merged = dict(current)
        merged["version"] = new_version
        merged["state"] = json.dumps(state_to_document(state))
        merged["expires_at"] = expires_at
        self._memory[game_id] = merged
        return new_version, expires_at


_STORE = MemoryGameStore()


def reset_memory_store():
    _STORE.reset()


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
    return _STORE.create(
        player_ids,
        names=names,
        flare_deck=flare_deck,
        dev_state=dev_state,
        ai_players=ai_players,
        hotseat_players=hotseat_players,
        first_player=first_player,
    )


def load_game(_table_name, _client, game_id: str) -> GameRecord:
    return _STORE.load(game_id)


def resume_ai(_table_name, _client, game_id: str) -> GameRecord:
    return resume_ai_on_store(_STORE, game_id)


def join_game(_table_name, _client, game_id: str, player_id: str) -> dict:
    return join_on_store(_STORE, game_id, player_id)


def save_state(
    _table_name, _client, game_id: str, expected_version: int, state, *, bump_version=True
) -> tuple[int, int]:
    return _STORE.save(game_id, expected_version, state, bump_version=bump_version)


def perform_action(
    _table_name,
    _client,
    game_id,
    token,
    expected_version,
    action,
    args,
    *,
    cfg=None,
    player_id=None,
):
    return perform_action_on_store(
        _STORE,
        game_id,
        token,
        expected_version,
        action,
        args,
        cfg=cfg,
        player_id=player_id,
    )
