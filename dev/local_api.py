"""Local API handler: in-memory store + playtest actions (not deployed to Lambda)."""

import api
import config
import game_routes
from dev import memory_store, seed
from dev.playtest_actions import register_playtest_actions
from state_store import StoreError

register_playtest_actions()


def _seed(event):
    try:
        body = game_routes._parse_body(event)
        if not isinstance(body, dict):
            raise StoreError("invalid request body")
        game_id = body.get("gameId")
        if not isinstance(game_id, str) or not game_id.strip():
            raise StoreError("gameId is required")
        base_url = body.get("baseUrl")
        if not isinstance(base_url, str) or not base_url.strip():
            raise StoreError("baseUrl is required — paste a full prod join link")
        payload = seed.seed_from_prod(
            memory_store.STORE,
            game_id.strip(),
            base_url,
        )
        return 201, payload
    except Exception as exc:
        return game_routes.map_error(exc)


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
    http = event.get("requestContext", {}).get("http", {})
    if http.get("method") == "POST" and event.get("rawPath") == "/api/dev/seed":
        status, payload = _seed(event)
        return api._response(status, payload)
    return api.route(
        event,
        cfg,
        store=memory_store.STORE,
        create_extras=_playtest_create_extras,
    )


def lambda_handler(event, context):
    return route(event, config.load())
