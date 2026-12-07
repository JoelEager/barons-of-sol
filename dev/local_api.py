"""Local API handler: in-memory store + playtest actions (not deployed to Lambda)."""

import json

import config
import game_routes
from dev import memory_store
from dev.playtest_actions import register_playtest_actions

register_playtest_actions()


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body),
    }


def _playtest_create_extras(body):
    extras = {}
    raw_deck = body.get("flareDeck")
    if isinstance(raw_deck, list) and raw_deck:
        extras["flare_deck"] = tuple(str(card) for card in raw_deck)
    raw_first = body.get("firstPlayer")
    if isinstance(raw_first, str) and raw_first:
        extras["first_player"] = raw_first
    raw_state = body.get("devState")
    if isinstance(raw_state, dict):
        extras["dev_state"] = raw_state
    return extras


def route(event, cfg):
    path = event.get("rawPath", "/")
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")

    if path == "/api/health":
        return _response(200, {"ok": True, "stage": cfg["stage"]})
    if path == "/api/config" and method == "GET":
        return _response(200, {
            "stage": cfg["stage"],
            "devDiceOverride": config.dev_dice_override_enabled(cfg),
        })
    if path == "/api/state" and method == "GET":
        return _response(410, {
            "error": "use GET /api/games/{gameId}",
            "code": "deprecated",
        })
    try:
        game_result = game_routes.handle_games(
            method,
            path,
            event,
            cfg,
            None,
            store=memory_store,
            create_extras=_playtest_create_extras,
        )
        if game_result is not None:
            status, body = game_result
            return _response(status, body)
    except Exception as exc:
        status, body = game_routes.map_error(exc)
        return _response(status, body)
    return _response(404, {"error": "not found", "path": path})


def lambda_handler(event, context):
    return route(event, config.load())