"""API-level helpers for smoke tests (not deployed with Lambda)."""

import json
import os


class ApiHarness:
    """Thin wrapper around dev.local_api.lambda_handler with in-memory store."""

    def __init__(self):
        self._old_table = os.environ.get("TABLE_NAME")
        self._old_stage = os.environ.get("STAGE")
        os.environ["TABLE_NAME"] = ":memory:"
        os.environ["STAGE"] = "local"
        from dev.memory_store import reset_memory_store

        reset_memory_store()
        import importlib

        import game_actions
        import dev.local_api as local_api

        importlib.reload(game_actions)
        importlib.reload(local_api)
        from dev.playtest_actions import register_playtest_actions

        register_playtest_actions()
        self._api = local_api

    def close(self):
        if self._old_table is None:
            os.environ.pop("TABLE_NAME", None)
        else:
            os.environ["TABLE_NAME"] = self._old_table
        if self._old_stage is None:
            os.environ.pop("STAGE", None)
        else:
            os.environ["STAGE"] = self._old_stage

    def request(self, method, path, body=None, headers=None):
        event = {
            "rawPath": path,
            "requestContext": {"http": {"method": method}},
            "headers": headers or {},
        }
        if body is not None:
            event["body"] = json.dumps(body)
        result = self._api.lambda_handler(event, None)
        payload = json.loads(result["body"])
        return result["statusCode"], payload

    def create(
        self,
        player_count=2,
        *,
        ai_players=None,
        hotseat_players=None,
        flare_deck=None,
        dev_state=None,
        first_player=None,
    ):
        body = {"playerCount": player_count}
        if ai_players:
            body["aiPlayers"] = list(ai_players)
        if hotseat_players:
            body["hotseatPlayers"] = list(hotseat_players)
        if flare_deck:
            body["flareDeck"] = list(flare_deck)
        if first_player:
            body["firstPlayer"] = first_player
        if dev_state:
            body["devState"] = dev_state
        status, payload = self.request("POST", "/api/games", body)
        if status != 201:
            raise AssertionError(f"create failed {status}: {payload}")
        tokens = {seat["playerId"]: seat["token"] for seat in payload["seats"]}
        return payload["gameId"], payload["version"], tokens, payload["state"]

    def join(self, game_id, player_id):
        status, payload = self.request(
            "POST",
            f"/api/games/{game_id}/join",
            {"playerId": player_id},
        )
        if status != 200:
            raise AssertionError(f"join failed {status}: {payload}")
        return payload["token"]

    def get(self, game_id):
        status, payload = self.request("GET", f"/api/games/{game_id}")
        if status != 200:
            raise AssertionError(f"get failed {status}: {payload}")
        return payload["version"], payload["state"]

    def action(self, game_id, token, version, name, args=None):
        headers = {"x-player-token": token}
        status, payload = self.request(
            "POST",
            f"/api/games/{game_id}/actions",
            {"version": version, "action": name, "args": args or {}},
            headers=headers,
        )
        if status != 200:
            raise AssertionError(f"action {name} failed {status}: {payload}")
        return payload["version"], payload["state"]


def event_kinds(state) -> set[str]:
    return {event["kind"] for event in state.get("log", [])}


def current_id(state) -> str:
    return state["currentPlayerId"]


def auto_play_once(h, game_id, version, tokens, state, dice, *, plan):
    phase = state["phase"]
    player = current_id(state)
    token = tokens[player]
    pending = state.get("pending")

    if phase in ("pre_roll", "post_roll"):
        if plan == "refuel":
            return h.action(game_id, token, version, "refuel", {"pellets": 1})
        if plan == "buy_stations":
            return h.action(game_id, token, version, "buy_stations", {"count": 1})
        if plan == "end_turn":
            return h.action(game_id, token, version, "end_turn")
        return h.action(game_id, token, version, "roll", {"dice": list(dice)})

    if phase == "choose_move":
        dest = pending["destinations"][0]
        return h.action(
            game_id,
            token,
            version,
            "choose_destination",
            {"destination_id": dest},
        )

    if phase == "buy":
        if plan == "decline":
            return h.action(game_id, token, version, "decline_buy")
        return h.action(game_id, token, version, "buy_deed")

    if phase == "takeover":
        if plan == "decline":
            return h.action(game_id, token, version, "decline_takeover")
        return h.action(game_id, token, version, "accept_takeover")

    if phase == "solar_flare":
        return h.action(game_id, token, version, "play_solar_flare")

    if phase == "choose_flare_deed":
        from flare import get_card

        card = get_card(pending["card_id"])
        if card.kind == "lose_syndicate":
            legal = [nid for nid, d in state["deeds"].items() if d["owner_id"] == player]
        elif card.kind == "win_syndicate":
            legal = [nid for nid, d in state["deeds"].items() if d["owner_id"] is None]
        else:
            legal = [
                nid
                for nid, d in state["deeds"].items()
                if d["owner_id"] not in (None, player)
            ]
        return h.action(
            game_id, token, version, "choose_flare_deed", {"node_id": legal[0]}
        )

    if phase == "flare_multiplier":
        return h.action(
            game_id,
            token,
            version,
            "complete_flare_multiplier",
            {"dice": list(dice)},
        )

    if phase == "debt":
        if plan == "bankruptcy":
            return h.action(game_id, token, version, "declare_bankruptcy")
        if plan == "sell_token":
            return h.action(game_id, token, version, "sell_tokens", {"count": 1})
        if plan == "sell_deed":
            node = next(
                nid
                for nid, deed in state["deeds"].items()
                if deed.get("owner_id") == player
            )
            return h.action(game_id, token, version, "sell_deed", {"node_id": node})
        raise AssertionError(f"debt plan missing for {player}")

    if phase == "stranded":
        return h.action(game_id, token, version, "resolve_stranded")

    raise AssertionError(f"unhandled phase {phase} for {player}")