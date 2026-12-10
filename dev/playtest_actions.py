"""Playtest-only actions registered when running the local API (not in Lambda)."""

from dataclasses import replace

from board import get_board
from game_actions import ActionError, register_action
from turn import DeedState, PRE_ROLL, current_player


def register_playtest_actions():
    register_action("dev_grant_deed", _dev_grant)
    register_action("dev_tune_seat", _dev_tune)
    register_action("dev_place_ship", _dev_place)


def _dev_grant(state, node_id, *, owner_id=None, has_station=False):
    board = get_board()
    try:
        node = board.node(node_id)
    except Exception as exc:
        raise ActionError("unknown node") from exc
    if node.deed is None:
        raise ActionError("this node has no deed")
    if has_station and node.kind != "body":
        raise ActionError("a Fuel Depot goes on a planet or moon")
    owner_id = owner_id or current_player(state).id
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(owner_id=owner_id, has_station=has_station)
    return replace(state, deeds=deeds)


def _dev_tune(
    state, *, player_id=None, credits=None, fuel=None, node_id=None, unplaced_stations=None
):
    board = get_board()
    player = current_player(state) if player_id is None else _find_player(state, player_id)
    if unplaced_stations is not None:
        if not isinstance(unplaced_stations, int) or unplaced_stations < 0:
            raise ActionError("unplaced_stations must be a non-negative integer")
        player = replace(player, unplaced_stations=unplaced_stations)
    if credits is not None:
        if not isinstance(credits, int) or credits < 0:
            raise ActionError("credits must be a non-negative integer")
        player = replace(player, credits=credits)
    if fuel is not None:
        if not isinstance(fuel, int) or fuel < 0:
            raise ActionError("fuel must be a non-negative integer")
        player = replace(player, fuel=fuel)
    if node_id is not None:
        if not isinstance(node_id, str) or not node_id:
            raise ActionError("node_id must be a non-empty string")
        try:
            board.node(node_id)
        except Exception as exc:
            raise ActionError("unknown node") from exc
        player = replace(player, node_id=node_id)
    players = tuple(p if p.id != player.id else player for p in state.players)
    return replace(state, players=players)


def _find_player(state, player_id):
    for player in state.players:
        if player.id == player_id:
            return player
    raise ActionError("player not in game")


def _dev_place(state, node_id, fuel):
    if not isinstance(node_id, str) or not node_id:
        raise ActionError("node_id required")
    if not isinstance(fuel, int) or fuel < 0:
        raise ActionError("fuel must be a non-negative integer")
    board = get_board()
    try:
        board.node(node_id)
    except Exception as exc:
        raise ActionError("unknown node") from exc
    player = current_player(state)
    players = tuple(
        replace(p, node_id=node_id, fuel=fuel) if p.id == player.id else p
        for p in state.players
    )
    return replace(state, players=players, phase=PRE_ROLL, pending=None)