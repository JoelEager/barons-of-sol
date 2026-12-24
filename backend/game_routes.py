"""HTTP handlers for game create, join, poll, and actions."""

import json

import state_store
from state_store import ForbiddenError, StoreError
from turn.model import GAME_SEAT_IDS, _MIN_PLAYERS

_PLAYER_HEADER = "x-player-token"

_CREATE_KEYS = frozenset({"playerCount", "aiPlayers", "hotseatPlayers"})
_DEV_CREATE_KEYS = _CREATE_KEYS | frozenset({"flareDeck", "firstPlayer", "devState"})


def _parse_body(event):
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode()
    if not raw:
        return {}
    return json.loads(raw)


def _lower_headers(event):
    return {key.lower(): value for key, value in (event.get("headers") or {}).items()}


def _reject_unknown_fields(body, allowed):
    unknown = set(body.keys()) - allowed
    if unknown:
        raise StoreError(f"unknown fields: {', '.join(sorted(unknown))}")


def _require_int(value, name, *, minimum=None, maximum=None):
    if isinstance(value, bool) or not isinstance(value, int):
        raise StoreError(f"{name} must be an integer")
    if minimum is not None and value < minimum:
        raise StoreError(f"{name} must be between {minimum} and {maximum}")
    if maximum is not None and value > maximum:
        raise StoreError(f"{name} must be between {minimum} and {maximum}")
    return value


def _seat_ids(body, key, players, message, invalid=lambda ids: False):
    ids = body.get(key, [])
    if (
        not isinstance(ids, list)
        or any(not isinstance(pid, str) or not pid for pid in ids)
        or len(set(ids)) != len(ids)
        or not set(ids) <= set(players)
        or invalid(ids)
    ):
        raise StoreError(message)
    return ids


def handle_games(method, path, event, cfg, store, *, create_extras=None, meta=None):
    if path == "/api/games" and method == "POST":
        body = _parse_body(event)
        allowed = _DEV_CREATE_KEYS if create_extras else _CREATE_KEYS
        _reject_unknown_fields(body, allowed)
        count = _require_int(
            body.get("playerCount"),
            "playerCount",
            minimum=_MIN_PLAYERS,
            maximum=len(GAME_SEAT_IDS),
        )
        players = tuple(GAME_SEAT_IDS[:count])
        ai_players = _seat_ids(
            body,
            "aiPlayers",
            players,
            "aiPlayers must contain unique seat ids and leave at least one human player",
            lambda ids: len(ids) >= len(players),
        )
        hotseat_players = _seat_ids(
            body,
            "hotseatPlayers",
            players,
            "hotseatPlayers must contain unique non-host, non-AI seat ids",
            lambda ids: players[0] in ids or set(ids) & set(ai_players),
        )
        extras = create_extras(body) if create_extras else {}
        record, seats = store.create(
            players,
            ai_players=tuple(ai_players),
            hotseat_players=tuple(hotseat_players),
            **extras,
        )
        payload = state_store.public_view(record)
        payload["seats"] = seats
        return 201, payload

    prefix = "/api/games/"
    if not path.startswith(prefix):
        return None

    rest = path[len(prefix) :]
    parts = rest.split("/")
    game_id = parts[0]
    if not game_id:
        raise StoreError("missing game id")

    if len(parts) == 1 and method == "GET":
        record, ai_advanced = state_store.resume_ai(store, game_id)
        if ai_advanced and meta is not None:
            meta["aiAdvanced"] = True
        return 200, state_store.public_view(record)

    if len(parts) == 2 and parts[1] == "join" and method == "POST":
        body = _parse_body(event)
        player_id = body.get("playerId")
        if not isinstance(player_id, str) or not player_id:
            raise StoreError("playerId is required")
        payload = state_store.join_game(store, game_id, player_id)
        payload["gameId"] = game_id
        return 200, payload

    if len(parts) == 2 and parts[1] == "actions" and method == "POST":
        body = _parse_body(event)
        version = _require_int(body.get("version"), "version")
        action = body.get("action")
        if not isinstance(action, str) or not action:
            raise StoreError("action is required")
        args = body.get("args") if isinstance(body.get("args"), dict) else {}
        player_id = body.get("playerId")
        if player_id is not None and not isinstance(player_id, str):
            raise StoreError("playerId must be a string")
        headers = _lower_headers(event)
        token = headers.get(_PLAYER_HEADER)
        if not token:
            raise ForbiddenError("no player identity on request")
        new_version, state, expires_at = state_store.perform_action(
            store,
            game_id,
            token,
            version,
            action,
            args,
            cfg=cfg,
            player_id=player_id,
        )
        return 200, {
            "gameId": game_id,
            "version": new_version,
            "expiresAt": expires_at,
            "state": state,
        }

    return None


def map_error(exc):
    if isinstance(exc, StoreError):
        return exc.status, {"error": str(exc), "code": exc.code}
    if isinstance(exc, json.JSONDecodeError):
        return 400, {"error": "invalid json", "code": "bad_request"}
    return 500, {"error": "internal error", "code": "server_error"}