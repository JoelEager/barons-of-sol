"""Persist games in DynamoDB with version-stamped optimistic concurrency."""

import json
import secrets
from dataclasses import dataclass

from game_actions import ActionError, apply_action, assert_can_act
from state_codec import state_from_document, state_to_document, state_to_public
from turn import TurnError, new_game

_MEMORY: dict[str, dict] = {}


class StoreError(Exception):
    status = 400


class ConflictError(StoreError):
    status = 409


class NotFoundError(StoreError):
    status = 404


class ForbiddenError(StoreError):
    status = 403


@dataclass(frozen=True)
class GameRecord:
    game_id: str
    version: int
    state: object
    tokens: dict


def use_memory_store(table_name: str) -> bool:
    return table_name in (":memory:", "memory")


def _use_memory(table_name: str) -> bool:
    return use_memory_store(table_name)


def _table(client, table_name: str):
    if _use_memory(table_name):
        return None
    return table_name


def create_game(table_name, client, player_ids, *, names=None) -> tuple[GameRecord, list[dict]]:
    game_id = secrets.token_urlsafe(12)
    tokens = {secrets.token_urlsafe(18): pid for pid in player_ids}
    state = new_game(tuple(player_ids), names=names)
    version = 1
    item = {
        "pk": game_id,
        "version": version,
        "state": json.dumps(state_to_document(state)),
        "tokens": tokens,
    }
    if _use_memory(table_name):
        if game_id in _MEMORY:
            raise StoreError("game id collision")
        _MEMORY[game_id] = item
    else:
        client.put_item(
            TableName=table_name,
            Item=_marshal_item(item),
            ConditionExpression="attribute_not_exists(pk)",
        )
    record = GameRecord(game_id=game_id, version=version, state=state, tokens=tokens)
    seats = [{"playerId": pid, "token": token} for token, pid in tokens.items()]
    seats.sort(key=lambda row: player_ids.index(row["playerId"]))
    return record, seats


def load_game(table_name, client, game_id: str) -> GameRecord:
    item = _get_item(table_name, client, game_id)
    if item is None:
        raise NotFoundError("game not found")
    state = state_from_document(json.loads(item["state"]))
    return GameRecord(
        game_id=game_id,
        version=int(item["version"]),
        state=state,
        tokens=dict(item["tokens"]),
    )


def join_game(table_name, client, game_id: str, player_id: str) -> dict:
    record = load_game(table_name, client, game_id)
    for token, pid in record.tokens.items():
        if pid == player_id:
            return {"playerId": player_id, "token": token, "version": record.version}
    raise NotFoundError("player not in this game")


def save_state(table_name, client, game_id: str, expected_version: int, state) -> int:
    new_version = expected_version + 1
    item = {
        "pk": game_id,
        "version": new_version,
        "state": json.dumps(state_to_document(state)),
    }
    if _use_memory(table_name):
        current = _MEMORY.get(game_id)
        if current is None:
            raise NotFoundError("game not found")
        if int(current["version"]) != expected_version:
            raise ConflictError("version mismatch")
        merged = dict(current)
        merged.update(item)
        _MEMORY[game_id] = merged
        return new_version
    try:
        client.update_item(
            TableName=table_name,
            Key=_marshal_key(game_id),
            UpdateExpression="SET #v = :newv, #s = :state",
            ConditionExpression="#v = :expected",
            ExpressionAttributeNames={"#v": "version", "#s": "state"},
            ExpressionAttributeValues=_marshal_values(
                {
                    ":expected": expected_version,
                    ":newv": new_version,
                    ":state": item["state"],
                }
            ),
        )
    except Exception as exc:
        code = getattr(exc, "response", {}).get("Error", {}).get("Code")
        if code == "ConditionalCheckFailedException":
            raise ConflictError("version mismatch") from exc
        raise
    return new_version


def perform_action(table_name, client, game_id: str, token: str, expected_version: int, action: str, args):
    record = load_game(table_name, client, game_id)
    player_id = record.tokens.get(token)
    if player_id is None:
        raise ForbiddenError("invalid player token")
    if record.version != expected_version:
        raise ConflictError("version mismatch")
    try:
        assert_can_act(record.state, player_id)
        new_state = apply_action(record.state, action, args)
    except (TurnError, ActionError, ValueError) as exc:
        raise StoreError(str(exc)) from exc
    version = save_state(table_name, client, game_id, expected_version, new_state)
    return version, state_to_public(new_state)


def public_view(record: GameRecord) -> dict:
    return {
        "gameId": record.game_id,
        "version": record.version,
        "state": state_to_public(record.state),
    }


def _get_item(table_name, client, game_id):
    if _use_memory(table_name):
        return _MEMORY.get(game_id)
    response = client.get_item(TableName=table_name, Key=_marshal_key(game_id))
    item = response.get("Item")
    if not item:
        return None
    return _unmarshal_item(item)


def _marshal_key(game_id):
    return {"pk": {"S": game_id}}


def _marshal_item(item):
    return {
        "pk": {"S": item["pk"]},
        "version": {"N": str(item["version"])},
        "state": {"S": item["state"]},
        "tokens": {"M": {key: {"S": value} for key, value in item["tokens"].items()}},
    }


def _unmarshal_item(item):
    tokens = {key: value["S"] for key, value in item["tokens"]["M"].items()}
    return {
        "pk": item["pk"]["S"],
        "version": int(item["version"]["N"]),
        "state": item["state"]["S"],
        "tokens": tokens,
    }


def _marshal_values(values):
    out = {}
    for key, value in values.items():
        if isinstance(value, int):
            out[key] = {"N": str(value)}
        else:
            out[key] = {"S": value}
    return out


def reset_memory_store():
    _MEMORY.clear()