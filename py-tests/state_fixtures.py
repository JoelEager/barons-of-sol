"""Shared helpers for replacing immutable turn state in tests."""

from dataclasses import replace

import _paths  # noqa: F401

from turn import DeedState  # noqa: E402


def seat(state, player_id, **changes):
    """Return `state` with one seat's player fields replaced."""
    players = tuple(
        replace(player, **changes) if player.id == player_id else player
        for player in state.players
    )
    return replace(state, players=players)


def own(state, node_id, owner_id, *, has_station=False):
    """Return `state` with one deed assigned to `owner_id`."""
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(owner_id=owner_id, has_station=has_station)
    return replace(state, deeds=deeds)
