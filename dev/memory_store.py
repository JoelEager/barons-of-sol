"""In-memory game store for local play and automated smoke tests (not deployed)."""

import json

from state_codec import state_to_document
from state_store import (
    ConflictError,
    GameRecord,
    NotFoundError,
    allocate_game_code,
    prepare_game,
    record_from_item,
    row_expires_at,
)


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
        flare_deck=None,
        dev_state=None,
        ai_players=(),
        hotseat_players=(),
        first_player=None,
        game_id=None,
        **_,
    ) -> tuple[GameRecord, list[dict]]:
        state, tokens, seats = prepare_game(
            player_ids,
            ai_players=ai_players,
            hotseat_players=hotseat_players,
            flare_deck=flare_deck,
            dev_state=dev_state,
            first_player=first_player,
        )
        version = 1
        expires_at = row_expires_at()
        if game_id is None:
            game_id = allocate_game_code(lambda code: code not in self._memory)
        elif game_id in self._memory:
            raise ConflictError("a local game already uses that code")
        self._memory[game_id] = {
            "pk": game_id,
            "version": version,
            "state": json.dumps(state_to_document(state)),
            "tokens": tokens,
            "expires_at": expires_at,
            "claimed_seats": set(),
        }
        record = GameRecord(
            game_id=game_id,
            version=version,
            state=state,
            tokens=tokens,
            expires_at=expires_at,
            claimed_seats=frozenset(),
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
        claimed_seats: frozenset[str] | None = None,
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
        if claimed_seats is not None:
            merged["claimed_seats"] = set(claimed_seats)
        self._memory[game_id] = merged
        return new_version, expires_at


STORE = MemoryGameStore()


def reset_memory_store():
    STORE.reset()
