"""Persist games in DynamoDB with version-stamped optimistic concurrency."""

import gzip
import json
import secrets
import time
from dataclasses import dataclass
from typing import Protocol

import config
from action_request import SEAT_ACTIONS, apply_player_action
from ai_player import plan_ai_step
from auto_advance import auto_advance
from game_actions import ActionError
from flare import shuffled_deck_order
from state_codec import state_from_document, state_to_document, state_to_public
from turn import TurnError, new_game


# DynamoDB TTL attribute: rows expire this many seconds after their last write.
ROW_TTL_SECONDS = 90 * 24 * 60 * 60

GAME_CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz"
GAME_CODE_LENGTH = 6
GAME_CODE_ATTEMPTS = 5


def new_game_code() -> str:
    return "".join(
        secrets.choice(GAME_CODE_ALPHABET) for _ in range(GAME_CODE_LENGTH)
    )


class StoreError(Exception):
    status = 400
    code = "bad_request"


class ConflictError(StoreError):
    status = 409
    code = "conflict"


class NotFoundError(StoreError):
    status = 404
    code = "not_found"


class ForbiddenError(StoreError):
    status = 403
    code = "forbidden"


def allocate_game_code(claim) -> str:
    """Generate codes until `claim(code)` reserves one."""
    for _ in range(GAME_CODE_ATTEMPTS):
        game_id = new_game_code()
        if claim(game_id):
            return game_id
    raise StoreError("could not allocate a game code")


@dataclass(frozen=True)
class GameRecord:
    game_id: str
    version: int
    state: object
    tokens: dict
    expires_at: int | None = None


def prepare_game(
    player_ids,
    *,
    names=None,
    ai_players=(),
    hotseat_players=(),
    flare_deck=None,
    dev_state=None,
    first_player=None,
) -> tuple[object, dict, list[dict]]:
    """Initial state, seat tokens, and seat payloads for a fresh game.

    `dev_state`/`flare_deck`/`first_player` are local-dev hooks used by
    dev/memory_store.py; the deployed router never passes them.
    """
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
    seats = [{"playerId": pid, "token": token} for token, pid in tokens.items()]
    seats.sort(key=lambda row: player_ids.index(row["playerId"]))
    return state, tokens, seats


def create_game(
    table_name, client, player_ids, *, names=None, ai_players=(), hotseat_players=()
) -> tuple[GameRecord, list[dict]]:
    state, tokens, seats = prepare_game(
        player_ids, names=names, ai_players=ai_players, hotseat_players=hotseat_players
    )
    version = 1
    expires_at = row_expires_at()
    marshaled_state = _marshal_state(state)

    def put(game_id):
        item = {
            "pk": game_id,
            "version": version,
            "state": marshaled_state,
            "tokens": tokens,
            "expires_at": expires_at,
        }
        try:
            client.put_item(
                TableName=table_name,
                Item=_marshal_item(item),
                ConditionExpression="attribute_not_exists(pk)",
            )
            return True
        except Exception as exc:
            code = getattr(exc, "response", {}).get("Error", {}).get("Code")
            if code == "ConditionalCheckFailedException":
                return False
            raise

    game_id = allocate_game_code(put)
    record = GameRecord(
        game_id=game_id, version=version, state=state, tokens=tokens, expires_at=expires_at
    )
    return record, seats


def record_from_item(game_id, item) -> GameRecord:
    return GameRecord(
        game_id=game_id,
        version=int(item["version"]),
        state=state_from_document(json.loads(item["state"])),
        tokens=dict(item["tokens"]),
        expires_at=item.get("expires_at"),
    )


class GameStore(Protocol):
    """Load and save one game. DynamoDB and the dev memory store both implement it."""

    def load(self, game_id: str) -> GameRecord: ...

    def save(
        self,
        game_id: str,
        expected_version: int,
        state,
        *,
        bump_version: bool = True,
    ) -> tuple[int, int]: ...


class DynamoGameStore:
    """GameStore backed by the DynamoDB game table."""

    def __init__(self, table_name, client):
        self.table_name = table_name
        self.client = client

    def load(self, game_id: str) -> GameRecord:
        item = _get_item(self.table_name, self.client, game_id)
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
        """Write `state` if `version` still equals `expected_version`.

        `bump_version=False` is for seat-level changes (see SEAT_ACTIONS): the
        precondition still guards the write, but the stored version stays put so
        a client holding the old snapshot is not staled.
        """
        expires_at = row_expires_at()
        update = "SET #s = :state, #e = :expires"
        values = {
            ":expected": expected_version,
            ":state": _marshal_state(state),
            ":expires": expires_at,
        }
        new_version = expected_version
        if bump_version:
            new_version += 1
            update = "SET #v = :newv, #s = :state, #e = :expires"
            values[":newv"] = new_version
        try:
            self.client.update_item(
                TableName=self.table_name,
                Key=_marshal_key(game_id),
                UpdateExpression=update,
                ConditionExpression="#v = :expected",
                ExpressionAttributeNames={"#v": "version", "#s": "state", "#e": "expires_at"},
                ExpressionAttributeValues=_marshal_values(values),
            )
        except Exception as exc:
            code = getattr(exc, "response", {}).get("Error", {}).get("Code")
            if code == "ConditionalCheckFailedException":
                raise ConflictError("version mismatch") from exc
            raise
        return new_version, expires_at


def load_game(table_name, client, game_id: str) -> GameRecord:
    return DynamoGameStore(table_name, client).load(game_id)


def save_state(
    table_name, client, game_id: str, expected_version: int, state, *, bump_version=True
) -> tuple[int, int]:
    return DynamoGameStore(table_name, client).save(
        game_id, expected_version, state, bump_version=bump_version
    )


def join_on_store(store: GameStore, game_id: str, player_id: str) -> dict:
    record = store.load(game_id)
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


def resume_ai_on_store(store: GameStore, game_id: str) -> GameRecord:
    """Advance a capped AI turn during polling; return the current record otherwise."""
    record = store.load(game_id)
    if plan_ai_step(record.state) is None:
        return record
    new_state = auto_advance(record.state)
    version, expires_at = store.save(game_id, record.version, new_state)
    return GameRecord(game_id, version, new_state, record.tokens, expires_at)


def perform_action_on_store(
    store: GameStore,
    game_id: str,
    token: str,
    expected_version: int,
    action: str,
    args,
    *,
    cfg,
    player_id,
):
    record = store.load(game_id)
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
    version, expires_at = store.save(
        game_id,
        expected_version,
        new_state,
        bump_version=action not in SEAT_ACTIONS,
    )
    return version, state_to_public(new_state), expires_at


def resume_ai(table_name, client, game_id: str) -> GameRecord:
    return resume_ai_on_store(DynamoGameStore(table_name, client), game_id)


def join_game(table_name, client, game_id: str, player_id: str) -> dict:
    return join_on_store(DynamoGameStore(table_name, client), game_id, player_id)


def perform_action(
    table_name,
    client,
    game_id: str,
    token: str,
    expected_version: int,
    action: str,
    args,
    *,
    cfg=None,
    player_id=None,
):
    return perform_action_on_store(
        DynamoGameStore(table_name, client),
        game_id,
        token,
        expected_version,
        action,
        args,
        cfg=cfg,
        player_id=player_id,
    )


def public_view(record: GameRecord) -> dict:
    return {
        "gameId": record.game_id,
        "version": record.version,
        "expiresAt": record.expires_at,
        "state": state_to_public(record.state),
    }


def _is_ai(state, player_id):
    return any(
        player.id == player_id and player.is_ai for player in state.players
    )


def _is_hotseat(state, player_id):
    return any(
        player.id == player_id and player.is_hotseat for player in state.players
    )


def resolve_player_id(record: GameRecord, token: str, requested) -> str:
    """Seat an action runs as.

    A hot seat seat owns no token of its own: the host's token (the first
    seat) may act for it by naming the seat explicitly in the request.
    """
    player_id = record.tokens.get(token)
    if player_id is None:
        raise ForbiddenError("invalid player token")
    if requested is None or requested == player_id:
        return player_id
    if player_id != record.state.players[0].id or not _is_hotseat(
        record.state, requested
    ):
        raise ForbiddenError("token cannot act for that seat")
    return requested


def _get_item(table_name, client, game_id):
    response = client.get_item(TableName=table_name, Key=_marshal_key(game_id))
    item = response.get("Item")
    if not item:
        return None
    return _unmarshal_item(item)


def _marshal_key(game_id):
    return {"pk": {"S": game_id}}


def row_expires_at():
    return int(time.time()) + ROW_TTL_SECONDS


def _marshal_state(state) -> bytes:
    return gzip.compress(
        json.dumps(state_to_document(state)).encode("utf-8"), compresslevel=6
    )


def _unmarshal_state(attribute):
    """Decode `state`: gzip Binary ("B"), or plain JSON ("S") for pre-compression rows."""
    if "B" in attribute:
        return gzip.decompress(attribute["B"]).decode("utf-8")
    return attribute["S"]


def _marshal_item(item):
    return {
        **_marshal_key(item["pk"]),
        "version": {"N": str(item["version"])},
        "state": {"B": item["state"]},
        "tokens": {"M": {key: {"S": value} for key, value in item["tokens"].items()}},
        "expires_at": {"N": str(item["expires_at"])},
    }


def _unmarshal_item(item):
    tokens = {key: value["S"] for key, value in item["tokens"]["M"].items()}
    return {
        "pk": item["pk"]["S"],
        "version": int(item["version"]["N"]),
        "state": _unmarshal_state(item["state"]),
        "tokens": tokens,
        "expires_at": int(item["expires_at"]["N"]) if "expires_at" in item else None,
    }


def _marshal_values(values):
    out = {}
    for key, value in values.items():
        if isinstance(value, int):
            out[key] = {"N": str(value)}
        elif isinstance(value, bytes):
            out[key] = {"B": value}
        else:
            out[key] = {"S": value}
    return out