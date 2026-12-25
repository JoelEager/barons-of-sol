"""Persist games in DynamoDB with version-stamped optimistic concurrency."""

import gzip
import json
import logging
import secrets
import time
from dataclasses import dataclass, replace
from typing import Protocol

import config
from action_request import SEAT_ACTIONS, apply_player_action
from ai_player import plan_ai_step
from auto_advance import auto_advance
from game_actions import ActionError
from flare import shuffled_deck_order
from state_codec import state_from_document, state_to_document, state_to_public
from turn import Event, TurnError, new_game

# Lambda leaves the root logger at WARNING (see api.py); pin ours to INFO so
# seat_claimed records reach CloudWatch.
_log = logging.getLogger(__name__)
_log.setLevel(logging.INFO)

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
    claimed_seats: frozenset[str] = frozenset()


def prepare_game(
    player_ids,
    *,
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


def record_from_item(game_id, item) -> GameRecord:
    claimed = item.get("claimed_seats")
    return GameRecord(
        game_id=game_id,
        version=int(item["version"]),
        state=state_from_document(json.loads(item["state"])),
        tokens=dict(item["tokens"]),
        expires_at=item.get("expires_at"),
        claimed_seats=frozenset(claimed) if claimed else frozenset(),
    )


class GameStore(Protocol):
    """Load and save one game. DynamoDB and the dev memory store both implement it."""

    def create(
        self, player_ids, *, ai_players=(), hotseat_players=(), **extras
    ) -> tuple[GameRecord, list[dict]]: ...

    def load(self, game_id: str) -> GameRecord: ...

    def save(
        self,
        game_id: str,
        expected_version: int,
        state,
        *,
        bump_version: bool = True,
        claimed_seats: frozenset[str] | None = None,
    ) -> tuple[int, int]: ...


class DynamoGameStore:
    """GameStore backed by the DynamoDB game table."""

    def __init__(self, table_name, client):
        self.table_name = table_name
        self.client = client

    def create(
        self, player_ids, *, ai_players=(), hotseat_players=(), **extras
    ) -> tuple[GameRecord, list[dict]]:
        state, tokens, seats = prepare_game(
            player_ids,
            ai_players=ai_players,
            hotseat_players=hotseat_players,
            **extras,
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
                "claimed_seats": set(),
            }
            try:
                self.client.put_item(
                    TableName=self.table_name,
                    Item=_marshal_item(item),
                    ConditionExpression="attribute_not_exists(pk)",
                )
                return True
            except Exception as exc:
                if _condition_failed(exc):
                    return False
                raise

        game_id = allocate_game_code(put)
        record = GameRecord(
            game_id=game_id,
            version=version,
            state=state,
            tokens=tokens,
            expires_at=expires_at,
        )
        return record, seats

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
        claimed_seats: frozenset[str] | None = None,
    ) -> tuple[int, int]:
        """Write `state` if `version` still equals `expected_version`.

        `bump_version=False` is for seat-level changes (see SEAT_ACTIONS): the
        precondition still guards the write, but the stored version stays put so
        a client holding the old snapshot is not staled.
        """
        expires_at = row_expires_at()
        names = {"#v": "version", "#s": "state", "#e": "expires_at"}
        update = "SET #s = :state, #e = :expires"
        values = {
            ":expected": expected_version,
            ":state": _marshal_state(state),
            ":expires": expires_at,
        }
        new_version = expected_version
        if bump_version:
            new_version += 1
            values[":newv"] = new_version
        if claimed_seats is not None:
            names["#c"] = "claimed_seats"
            values[":claimed"] = sorted(claimed_seats)
            update += ", #c = :claimed"
        if bump_version:
            update = "SET #v = :newv, " + update.removeprefix("SET ")
        try:
            self.client.update_item(
                TableName=self.table_name,
                Key=_marshal_key(game_id),
                UpdateExpression=update,
                ConditionExpression="#v = :expected",
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=_marshal_values(values),
            )
        except Exception as exc:
            if _condition_failed(exc):
                raise ConflictError("version mismatch") from exc
            raise
        return new_version, expires_at


def _condition_failed(exc) -> bool:
    code = getattr(exc, "response", {}).get("Error", {}).get("Code")
    return code == "ConditionalCheckFailedException"


def join_game(store: GameStore, game_id: str, player_id: str) -> dict:
    record = store.load(game_id)
    seat = _seat(record.state, player_id)
    if seat and seat.is_ai:
        raise ForbiddenError("AI players cannot be joined")
    if seat and seat.is_hotseat:
        raise ForbiddenError("hot seat players share the host's token")
    for token, pid in record.tokens.items():
        if pid == player_id:
            reclaimed = player_id in record.claimed_seats
            _log.info(
                json.dumps(
                    {
                        "event": "seat_claimed",
                        "gameId": game_id,
                        "seatId": player_id,
                        "reclaimed": reclaimed,
                    }
                )
            )
            event = Event(
                kind="seat_reclaimed" if reclaimed else "joined",
                player_id=player_id,
            )
            new_state = replace(record.state, log=record.state.log + (event,))
            store.save(
                game_id,
                record.version,
                new_state,
                bump_version=False,
                claimed_seats=record.claimed_seats | {player_id},
            )
            return {
                "playerId": player_id,
                "token": token,
                "version": record.version,
                "expiresAt": record.expires_at,
            }
    raise NotFoundError("player not in this game")


def resume_ai(store: GameStore, game_id: str) -> tuple[GameRecord, bool]:
    """Advance a capped AI turn during polling; return the current record otherwise."""
    record = store.load(game_id)
    if plan_ai_step(record.state) is None:
        return record, False
    new_state = auto_advance(record.state)
    version, expires_at = store.save(game_id, record.version, new_state)
    return replace(
        record, version=version, state=new_state, expires_at=expires_at
    ), True


def perform_action(
    store: GameStore,
    game_id: str,
    token: str,
    expected_version: int,
    action: str,
    args,
    *,
    cfg=None,
    player_id=None,
) -> GameRecord:
    record = store.load(game_id)
    player_id = resolve_player_id(record, token, player_id)
    seat = _seat(record.state, player_id)
    if seat and seat.is_ai:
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
    return replace(record, version=version, state=new_state, expires_at=expires_at)


def public_view(record: GameRecord) -> dict:
    return {
        "gameId": record.game_id,
        "version": record.version,
        "expiresAt": record.expires_at,
        "state": state_to_public(record.state),
    }


def _seat(state, player_id):
    return next((p for p in state.players if p.id == player_id), None)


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
    seat = _seat(record.state, requested)
    if player_id != record.state.players[0].id or seat is None or not seat.is_hotseat:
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
    out = {
        **_marshal_key(item["pk"]),
        "version": {"N": str(item["version"])},
        "state": {"B": item["state"]},
        "tokens": {"M": {key: {"S": value} for key, value in item["tokens"].items()}},
        "expires_at": {"N": str(item["expires_at"])},
    }
    claimed = item.get("claimed_seats")
    if claimed:
        out["claimed_seats"] = {"SS": sorted(claimed)}
    return out


def _unmarshal_item(item):
    tokens = {key: value["S"] for key, value in item["tokens"]["M"].items()}
    claimed = None
    if "claimed_seats" in item:
        claimed = {value for value in item["claimed_seats"]["SS"]}
    return {
        "pk": item["pk"]["S"],
        "version": int(item["version"]["N"]),
        "state": _unmarshal_state(item["state"]),
        "tokens": tokens,
        "expires_at": int(item["expires_at"]["N"]) if "expires_at" in item else None,
        "claimed_seats": claimed,
    }


def _marshal_values(values):
    out = {}
    for key, value in values.items():
        if isinstance(value, int):
            out[key] = {"N": str(value)}
        elif isinstance(value, bytes):
            out[key] = {"B": value}
        elif isinstance(value, list):
            out[key] = {"SS": [str(v) for v in value]}
        else:
            out[key] = {"S": value}
    return out