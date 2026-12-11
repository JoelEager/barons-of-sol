"""HTTP handlers for game create, join, poll, and actions."""

import json

import state_store
from state_store import ForbiddenError, StoreError

_PLAYER_HEADER = "x-player-token"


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


def handle_games(method, path, event, cfg, client, *, store=None, create_extras=None):
    store = store or state_store
    if path == "/api/games" and method == "POST":
        body = _parse_body(event)
        players = body.get("players")
        if not isinstance(players, list) or len(players) < 2:
            raise StoreError("players must be a list of at least two ids")
        names = body.get("names") if isinstance(body.get("names"), dict) else None
        ai_players = body.get("aiPlayers", [])
        if (
            not isinstance(ai_players, list)
            or any(not isinstance(pid, str) or not pid for pid in ai_players)
            or len(set(ai_players)) != len(ai_players)
            or not set(ai_players) <= set(players)
            or len(ai_players) >= len(players)
        ):
            raise StoreError(
                "aiPlayers must contain unique seat ids and leave at least one human player"
            )
        hotseat_players = body.get("hotseatPlayers", [])
        if (
            not isinstance(hotseat_players, list)
            or any(not isinstance(pid, str) or not pid for pid in hotseat_players)
            or len(set(hotseat_players)) != len(hotseat_players)
            or not set(hotseat_players) <= set(players)
            or players[0] in hotseat_players
            or set(hotseat_players) & set(ai_players)
        ):
            raise StoreError(
                "hotseatPlayers must contain unique non-host, non-AI seat ids"
            )
        extras = create_extras(body) if create_extras else {}
        record, seats = store.create_game(
            cfg["table_name"],
            client,
            tuple(players),
            names=names,
            ai_players=tuple(ai_players),
            hotseat_players=tuple(hotseat_players),
            **extras,
        )
        payload = store.public_view(record)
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
        record = store.resume_ai(cfg["table_name"], client, game_id)
        return 200, store.public_view(record)

    if len(parts) == 2 and parts[1] == "join" and method == "POST":
        body = _parse_body(event)
        player_id = body.get("playerId")
        if not isinstance(player_id, str) or not player_id:
            raise StoreError("playerId is required")
        payload = store.join_game(cfg["table_name"], client, game_id, player_id)
        payload["gameId"] = game_id
        return 200, payload

    if len(parts) == 2 and parts[1] == "actions" and method == "POST":
        body = _parse_body(event)
        version = body.get("version")
        action = body.get("action")
        if not isinstance(version, int):
            raise StoreError("version must be an integer")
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
        new_version, state, expires_at = store.perform_action(
            cfg["table_name"],
            client,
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