"""Local API handler: in-memory store + playtest actions (not deployed to Lambda)."""

import api
import config
from dev import memory_store
from dev.playtest_actions import register_playtest_actions

register_playtest_actions()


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
    return api.route(
        event,
        cfg,
        store=memory_store.STORE,
        create_extras=_playtest_create_extras,
    )


def lambda_handler(event, context):
    return route(event, config.load())
