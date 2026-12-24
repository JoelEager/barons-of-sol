import json
import logging
import os
import unittest
from unittest import mock

import _paths  # noqa: F401


def _env_local():
    os.environ["TABLE_NAME"] = ":memory:"
    os.environ["STAGE"] = "local"


def _reload_local_api():
    import importlib

    import game_actions
    import dev.local_api as local_api
    from dev.memory_store import reset_memory_store
    from dev.playtest_actions import register_playtest_actions

    reset_memory_store()
    importlib.reload(game_actions)
    importlib.reload(local_api)
    register_playtest_actions()
    return local_api.lambda_handler


class TestApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._old_table = os.environ.get("TABLE_NAME")
        cls._old_stage = os.environ.get("STAGE")
        _env_local()

    @classmethod
    def tearDownClass(cls):
        if cls._old_table is None:
            os.environ.pop("TABLE_NAME", None)
        else:
            os.environ["TABLE_NAME"] = cls._old_table
        if cls._old_stage is None:
            os.environ.pop("STAGE", None)
        else:
            os.environ["STAGE"] = cls._old_stage

    def setUp(self):
        self.invoke = _reload_local_api()

    def _call(self, method="GET", path="/", body=None, headers=None):
        event = {
            "rawPath": path,
            "requestContext": {"http": {"method": method}},
            "headers": headers or {},
        }
        if body is not None:
            event["body"] = json.dumps(body)
        return self.invoke(event, None)

    def test_health(self):
        result = self._call(path="/api/health")
        self.assertEqual(result["statusCode"], 200)
        body = json.loads(result["body"])
        self.assertTrue(body["ok"])

    def test_config_dev_flag(self):
        result = self._call(path="/api/config")
        body = json.loads(result["body"])
        self.assertTrue(body.get("devTools"))

    def test_create_join_and_action(self):
        created = self._call(
            "POST",
            "/api/games",
            {"playerCount": 2, "firstPlayer": "ada"},
        )
        self.assertEqual(created["statusCode"], 201)
        game = json.loads(created["body"])
        game_id = game["gameId"]
        token = game["seats"][0]["token"]
        self.assertEqual(game["version"], 1)
        self.assertEqual(game["state"]["phase"], "pre_roll")
        self.assertNotIn("deck", game["state"])
        self.assertEqual(game["state"]["deck_count"], 39)

        joined = self._call(
            "POST",
            f"/api/games/{game_id}/join",
            {"playerId": "ada"},
        )
        self.assertEqual(json.loads(joined["body"])["token"], token)

        poll = self._call("GET", f"/api/games/{game_id}")
        self.assertEqual(json.loads(poll["body"])["version"], 1)

        rolled = self._call(
            "POST",
            f"/api/games/{game_id}/actions",
            {"version": 1, "action": "roll", "args": {"dice": [2, 3]}},
            headers={"x-player-token": token},
        )
        self.assertEqual(rolled["statusCode"], 200)
        body = json.loads(rolled["body"])
        self.assertEqual(body["version"], 2)
        self.assertEqual(body["state"]["last_roll"], [2, 3])

    def test_first_player_extra_picks_the_opener(self):
        created = self._call(
            "POST", "/api/games", {"playerCount": 2, "firstPlayer": "bea"}
        )
        game = json.loads(created["body"])
        self.assertEqual(game["state"]["currentPlayerId"], "bea")

    def test_ai_seats_play_on_the_server(self):
        created = self._call(
            "POST",
            "/api/games",
            {"playerCount": 3, "aiPlayers": ["bea", "cy"],
                "flareDeck": ["SF_DISC_400"] * 39,
            },
        )
        self.assertEqual(created["statusCode"], 201)
        game = json.loads(created["body"])
        self.assertEqual(
            [player["is_ai"] for player in game["state"]["players"]],
            [False, True, True],
        )
        self.assertEqual([seat["playerId"] for seat in game["seats"]], ["ada"])
        token = game["seats"][0]["token"]
        from state_codec import state_to_document
        from turn import new_game

        seeded = state_to_document(new_game(("ada", "bea", "cy"), ai_players=("bea", "cy")))
        seeded["phase"] = "post_roll"
        for player in seeded["players"]:
            player["node_id"] = "Space_Earth_Jupiter_1"
        created = self._call(
            "POST",
            "/api/games",
            {"playerCount": 3, "aiPlayers": ["bea", "cy"],
                "devState": seeded,
            },
        )
        game = json.loads(created["body"])
        token = game["seats"][0]["token"]
        ended = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": 1, "action": "end_turn", "args": {}},
            headers={"x-player-token": token},
        )
        self.assertEqual(ended["statusCode"], 200)
        state = json.loads(ended["body"])["state"]
        self.assertEqual(state["currentPlayerId"], "ada")
        self.assertTrue(any(event["kind"] == "ai_action" for event in state["log"]))

        join_ai = self._call(
            "POST", f"/api/games/{game['gameId']}/join", {"playerId": "bea"}
        )
        self.assertEqual(join_ai["statusCode"], 403)

    def test_hotseat_seats_share_the_host_token(self):
        created = self._call(
            "POST",
            "/api/games",
            {"playerCount": 3, "hotseatPlayers": ["bea"],
                "firstPlayer": "bea",
            },
        )
        self.assertEqual(created["statusCode"], 201)
        game = json.loads(created["body"])
        self.assertEqual(
            [player.get("is_hotseat", False) for player in game["state"]["players"]],
            [False, True, False],
        )
        # Hot seat seats own no token: only real humans get one.
        self.assertEqual(
            [seat["playerId"] for seat in game["seats"]], ["ada", "cy"]
        )
        host_token = game["seats"][0]["token"]
        cy_token = game["seats"][1]["token"]

        joined = self._call(
            "POST", f"/api/games/{game['gameId']}/join", {"playerId": "bea"}
        )
        self.assertEqual(joined["statusCode"], 403)

        # Without a named seat the host token still plays the host seat only.
        wrong_seat = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": 1, "action": "roll", "args": {"dice": [1, 2]}},
            headers={"x-player-token": host_token},
        )
        self.assertEqual(wrong_seat["statusCode"], 400)

        rolled = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "roll",
                "args": {"dice": [1, 2]},
                "playerId": "bea",
            },
            headers={"x-player-token": host_token},
        )
        self.assertEqual(rolled["statusCode"], 200)
        self.assertEqual(json.loads(rolled["body"])["state"]["last_roll"], [1, 2])

    def test_hotseat_impersonation_is_limited_to_the_host_token(self):
        created = self._call(
            "POST",
            "/api/games",
            {"playerCount": 3, "hotseatPlayers": ["bea"],
                "firstPlayer": "bea",
            },
        )
        game = json.loads(created["body"])
        host_token = game["seats"][0]["token"]
        cy_token = game["seats"][1]["token"]

        # A remote player's token cannot drive the hot seat.
        denied = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "roll",
                "args": {"dice": [1, 2]},
                "playerId": "bea",
            },
            headers={"x-player-token": cy_token},
        )
        self.assertEqual(denied["statusCode"], 403)

        # Nor can the host token claim a remote player's seat.
        denied = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "roll",
                "args": {"dice": [1, 2]},
                "playerId": "cy",
            },
            headers={"x-player-token": host_token},
        )
        self.assertEqual(denied["statusCode"], 403)

    def test_hotseat_roster_validation(self):
        for hotseat_players in (["ada"], ["cy"], ["bea", "bea"], "bea"):
            result = self._call(
                "POST",
                "/api/games",
                {"playerCount": 2, "hotseatPlayers": hotseat_players},
            )
            self.assertEqual(result["statusCode"], 400)
        overlapping = self._call(
            "POST",
            "/api/games",
            {"playerCount": 3, "aiPlayers": ["cy"],
                "hotseatPlayers": ["cy"],
            },
        )
        self.assertEqual(overlapping["statusCode"], 400)

    def test_ai_roster_validation(self):
        for ai_players in (["ada", "bea"], ["cy"], ["bea", "bea"], "bea"):
            result = self._call(
                "POST",
                "/api/games",
                {"playerCount": 2, "aiPlayers": ai_players},
            )
            self.assertEqual(result["statusCode"], 400)

    def test_unexpected_error_is_logged_as_500(self):
        from dev import memory_store

        with mock.patch.object(
            memory_store.MemoryGameStore, "load", side_effect=RuntimeError("boom")
        ):
            with self.assertLogs("api", level="ERROR"):
                result = self._call("GET", "/api/games/nope")
        self.assertEqual(result["statusCode"], 500)
        self.assertEqual(json.loads(result["body"])["code"], "server_error")

    def test_request_log_records_the_event(self):
        with self.assertLogs("api", level="INFO") as logs:
            result = self._call("POST", "/api/games", {"playerCount": 2})
        self.assertEqual(result["statusCode"], 201)
        entry = json.loads(logs.records[-1].getMessage())
        self.assertEqual(entry["event"]["requestContext"]["http"]["method"], "POST")
        self.assertEqual(entry["event"]["rawPath"], "/api/games")
        self.assertEqual(entry["status"], 201)
        self.assertIn("durationMs", entry)

    def test_request_log_redacts_the_player_token(self):
        created = self._call(
            "POST", "/api/games", {"playerCount": 2, "firstPlayer": "ada"}
        )
        game = json.loads(created["body"])
        token = game["seats"][0]["token"]
        with self.assertLogs("api", level="INFO") as logs:
            self._call(
                "POST",
                f"/api/games/{game['gameId']}/actions",
                {"version": 1, "action": "roll", "args": {"dice": [1, 2]}},
                headers={"x-player-token": token},
            )
        record = logs.records[-1].getMessage()
        entry = json.loads(record)
        self.assertEqual(entry["event"]["headers"]["x-player-token"], "[redacted]")
        self.assertNotIn(token, record)

    def test_routine_poll_is_not_logged(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game_id = json.loads(created["body"])["gameId"]
        with self.assertNoLogs("api", level="INFO"):
            self._call("GET", f"/api/games/{game_id}")

    def test_poll_that_advances_ai_is_logged(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game_id = json.loads(created["body"])["gameId"]
        with mock.patch("state_store.plan_ai_step", return_value=("end_turn", {})):
            with self.assertLogs("api", level="INFO") as logs:
                self._call("GET", f"/api/games/{game_id}")
        entry = json.loads(logs.records[-1].getMessage())
        self.assertEqual(entry["event"]["rawPath"], f"/api/games/{game_id}")
        self.assertTrue(entry["aiAdvanced"])

    def test_client_error_is_logged_at_info(self):
        with self.assertLogs("api", level="INFO") as logs:
            result = self._call("POST", "/api/games", {"playerCount": 1})
        self.assertEqual(result["statusCode"], 400)
        entry = json.loads(logs.records[-1].getMessage())
        self.assertEqual(entry["status"], 400)
        self.assertEqual(entry["errorCode"], "bad_request")

    def test_version_conflict(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        token = game["seats"][0]["token"]
        stale = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": 0, "action": "roll", "args": {"dice": [1, 2]}},
            headers={"x-player-token": token},
        )
        self.assertEqual(stale["statusCode"], 409)

    def test_action_without_token_is_forbidden(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        missing = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": 1, "action": "roll", "args": {"dice": [1, 2]}},
        )
        self.assertEqual(missing["statusCode"], 403)
        body = json.loads(missing["body"])
        self.assertEqual(body["code"], "forbidden")
        self.assertEqual(body["error"], "no player identity on request")

    def test_wrong_turn(self):
        created = self._call(
            "POST", "/api/games", {"playerCount": 2, "firstPlayer": "ada"}
        )
        game = json.loads(created["body"])
        bea_token = game["seats"][1]["token"]
        wrong = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": 1, "action": "roll", "args": {"dice": [1, 2]}},
            headers={"x-player-token": bea_token},
        )
        self.assertEqual(wrong["statusCode"], 400)

    def test_dev_grant_deed_rejects_station_off_body(self):
        created = self._call(
            "POST", "/api/games", {"playerCount": 2, "firstPlayer": "ada"}
        )
        game = json.loads(created["body"])
        token = game["seats"][0]["token"]
        docked = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "dev_grant_deed",
                "args": {"node_id": "Dock_Solar", "has_station": True},
            },
            headers={"x-player-token": token},
        )
        self.assertEqual(docked["statusCode"], 400)
        granted = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "dev_grant_deed",
                "args": {"node_id": "Mercury", "has_station": True},
            },
            headers={"x-player-token": token},
        )
        self.assertEqual(granted["statusCode"], 200)
        body = json.loads(granted["body"])
        self.assertTrue(body["state"]["deeds"]["Mercury"]["has_station"])

    def test_dev_tune_seat_targets_any_seat_from_any_caller(self):
        created = self._call(
            "POST", "/api/games", {"playerCount": 2, "firstPlayer": "ada"}
        )
        game = json.loads(created["body"])
        bea_token = game["seats"][1]["token"]
        # Bea calls a dev action while it is Ada's turn, tuning herself.
        tuned = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "dev_tune_seat",
                "args": {"player_id": "bea", "credits": 7, "unplaced_stations": 0},
            },
            headers={"x-player-token": bea_token},
        )
        self.assertEqual(tuned["statusCode"], 200)
        body = json.loads(tuned["body"])
        bea = next(p for p in body["state"]["players"] if p["id"] == "bea")
        self.assertEqual(bea["credits"], 7)
        self.assertEqual(bea["unplaced_stations"], 0)
        # Without player_id it still defaults to the current player.
        retuned = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": body["version"],
                "action": "dev_tune_seat",
                "args": {"credits": 42},
            },
            headers={"x-player-token": bea_token},
        )
        self.assertEqual(retuned["statusCode"], 200)
        body = json.loads(retuned["body"])
        ada = next(p for p in body["state"]["players"] if p["id"] == "ada")
        self.assertEqual(ada["credits"], 42)

    def test_rename_player_anytime(self):
        created = self._call(
            "POST", "/api/games", {"playerCount": 2, "firstPlayer": "ada"}
        )
        game = json.loads(created["body"])
        game_id = game["gameId"]
        bea_token = game["seats"][1]["token"]
        renamed = self._call(
            "POST",
            f"/api/games/{game_id}/actions",
            {"version": 1, "action": "rename", "args": {"name": " Beatrix "}},
            headers={"x-player-token": bea_token},
        )
        self.assertEqual(renamed["statusCode"], 200)
        body = json.loads(renamed["body"])
        # A seat rename does not bump the version.
        self.assertEqual(body["version"], 1)
        names = {row["id"]: row["name"] for row in body["state"]["players"]}
        self.assertEqual(names["bea"], "Beatrix")
        # Renaming is a seat action, not a turn action: it stays ada's turn.
        self.assertEqual(body["state"]["currentPlayerId"], "ada")
        self.assertEqual(
            body["state"]["log"][-1],
            {"kind": "renamed", "player_id": "bea", "detail": "Bea"},
        )
        # The active player never polled, so they still hold version 1 — the
        # rename must not stale their next action.
        rolled = self._call(
            "POST",
            f"/api/games/{game_id}/actions",
            {"version": 1, "action": "roll", "args": {"dice": [2, 3]}},
            headers={"x-player-token": game["seats"][0]["token"]},
        )
        self.assertEqual(rolled["statusCode"], 200)
        rolled_body = json.loads(rolled["body"])
        self.assertEqual(rolled_body["version"], 2)
        # The rename rides along with the next real version bump.
        names = {row["id"]: row["name"] for row in rolled_body["state"]["players"]}
        self.assertEqual(names["bea"], "Beatrix")
        self.assertTrue(
            any(
                event.get("kind") == "renamed" and event.get("player_id") == "bea"
                for event in rolled_body["state"]["log"]
            )
        )

    def test_trade_names_the_acting_player_and_an_ai_answers_immediately(self):
        from state_codec import state_to_document
        from turn import new_game

        seeded = state_to_document(new_game(("ada", "bea"), first_player="ada"))
        seeded["deeds"]["Venus"] = {"owner_id": "ada", "has_station": True}
        created = self._call(
            "POST",
            "/api/games",
            {"playerCount": 2, "firstPlayer": "ada", "devState": seeded},
        )
        game = json.loads(created["body"])
        ada = game["seats"][0]["token"]
        bea = game["seats"][1]["token"]
        offered = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {
                "version": 1,
                "action": "propose_trade",
                "args": {
                    "recipient_id": "bea",
                    "give_deeds": ["Venus"],
                    "give_credits": 0,
                    "get_deeds": [],
                    "get_credits": 10,
                },
            },
            headers={"x-player-token": ada},
        )
        self.assertEqual(offered["statusCode"], 200)
        body = json.loads(offered["body"])
        self.assertEqual(body["state"]["phase"], "trade_offer")
        self.assertEqual(body["state"]["actingPlayerId"], "bea")
        self.assertEqual(body["state"]["currentPlayerId"], "ada")
        self.assertEqual(body["state"]["pending"]["give_deeds"], ["Venus"])
        refused = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": body["version"], "action": "accept_trade", "args": {}},
            headers={"x-player-token": ada},
        )
        self.assertEqual(refused["statusCode"], 400)
        accepted = self._call(
            "POST",
            f"/api/games/{game['gameId']}/actions",
            {"version": body["version"], "action": "accept_trade", "args": {}},
            headers={"x-player-token": bea},
        )
        self.assertEqual(accepted["statusCode"], 200)
        done = json.loads(accepted["body"])["state"]
        self.assertEqual(done["phase"], "pre_roll")
        self.assertTrue(done["deeds"]["Venus"]["has_station"])
        self.assertEqual(done["deeds"]["Venus"]["owner_id"], "bea")

        ai_seed = state_to_document(new_game(("ada", "bea"), ai_players=("bea",), first_player="ada"))
        ai_seed["deeds"]["Mercury"] = {"owner_id": "ada", "has_station": False}
        ai_game = json.loads(self._call(
            "POST",
            "/api/games",
            {
                "playerCount": 2,
                "aiPlayers": ["bea"],
                "firstPlayer": "ada",
                "devState": ai_seed,
            },
        )["body"])
        resolved = self._call(
            "POST",
            f"/api/games/{ai_game['gameId']}/actions",
            {
                "version": 1,
                "action": "propose_trade",
                "args": {
                    "recipient_id": "bea",
                    "give_deeds": ["Mercury"],
                    "give_credits": 0,
                    "get_deeds": [],
                    "get_credits": 500,
                },
            },
            headers={"x-player-token": ai_game["seats"][0]["token"]},
        )
        self.assertEqual(resolved["statusCode"], 200)
        ai_state = json.loads(resolved["body"])["state"]
        self.assertEqual(ai_state["phase"], "pre_roll")
        self.assertEqual(ai_state["deeds"]["Mercury"]["owner_id"], "bea")
        self.assertEqual(ai_state["actingPlayerId"], "ada")

    def test_rename_rejects_bad_names(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        token = game["seats"][0]["token"]
        for name in ("", "   ", 42, "x" * 41):
            result = self._call(
                "POST",
                f"/api/games/{game['gameId']}/actions",
                {"version": 1, "action": "rename", "args": {"name": name}},
                headers={"x-player-token": token},
            )
            self.assertEqual(result["statusCode"], 400)

    def test_create_rejects_legacy_and_unknown_fields(self):
        for body in (
            {"players": ["ada", "bea"]},
            {"playerCount": 2, "names": {"ada": "Ada"}},
            {"playerCount": 2, "extra": 1},
        ):
            result = self._call("POST", "/api/games", body)
            self.assertEqual(result["statusCode"], 400, body)

    def test_create_validates_player_count(self):
        for body in ({"playerCount": 1}, {"playerCount": 7}, {"playerCount": True}):
            result = self._call("POST", "/api/games", body)
            self.assertEqual(result["statusCode"], 400)

    def test_create_rejects_unknown_ai_or_hotseat_seats(self):
        for body in (
            {"playerCount": 2, "aiPlayers": ["dee"]},
            {"playerCount": 2, "hotseatPlayers": ["dee"]},
        ):
            result = self._call("POST", "/api/games", body)
            self.assertEqual(result["statusCode"], 400)

    def test_boolean_version_is_rejected(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        token = game["seats"][0]["token"]
        for version in (True, False):
            result = self._call(
                "POST",
                f"/api/games/{game['gameId']}/actions",
                {"version": version, "action": "roll", "args": {"dice": [1, 2]}},
                headers={"x-player-token": token},
            )
            self.assertEqual(result["statusCode"], 400)

    def test_join_logs_seat_claimed_without_token(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        game_id = game["gameId"]
        token = game["seats"][1]["token"]
        with self.assertLogs("state_store", level="INFO") as logs:
            first = self._call(
                "POST", f"/api/games/{game_id}/join", {"playerId": "bea"}
            )
            second = self._call(
                "POST", f"/api/games/{game_id}/join", {"playerId": "bea"}
            )
        self.assertEqual(json.loads(first["body"])["token"], token)
        self.assertEqual(json.loads(second["body"])["token"], token)
        claim_logs = [
            json.loads(record.getMessage())
            for record in logs.records
            if record.getMessage().startswith('{"event": "seat_claimed"')
        ]
        self.assertEqual(len(claim_logs), 2)
        self.assertFalse(claim_logs[0]["reclaimed"])
        self.assertTrue(claim_logs[1]["reclaimed"])
        for entry in claim_logs:
            self.assertEqual(entry["gameId"], game_id)
            self.assertEqual(entry["seatId"], "bea")
            self.assertNotIn(token, json.dumps(entry))

    def test_join_seat_claimed_emitted_with_root_at_warning(self):
        """Lambda leaves the root logger at WARNING; the record must still emit."""
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        game_id = game["gameId"]
        token = game["seats"][1]["token"]
        root = logging.getLogger()
        records = []

        class _Capture(logging.Handler):
            def emit(self, record):
                records.append(record)

        handler = _Capture()
        root.addHandler(handler)
        old_level = root.level
        root.setLevel(logging.WARNING)
        try:
            result = self._call(
                "POST", f"/api/games/{game_id}/join", {"playerId": "bea"}
            )
        finally:
            root.setLevel(old_level)
            root.removeHandler(handler)
        self.assertEqual(result["statusCode"], 200)
        claims = [
            record
            for record in records
            if record.getMessage().startswith('{"event": "seat_claimed"')
        ]
        self.assertEqual(len(claims), 1)
        for record in records:
            self.assertNotIn(token, record.getMessage())

    def test_join_appends_joined_event_without_version_bump(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        game_id = game["gameId"]
        token = game["seats"][1]["token"]
        joined = self._call("POST", f"/api/games/{game_id}/join", {"playerId": "bea"})
        self.assertEqual(joined["statusCode"], 200)
        self.assertEqual(json.loads(joined["body"])["version"], 1)
        fetched = json.loads(self._call(path=f"/api/games/{game_id}")["body"])
        self.assertEqual(fetched["version"], 1)
        entries = [e for e in fetched["state"]["log"] if e["kind"] == "joined"]
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["player_id"], "bea")
        self.assertNotIn(token, json.dumps(entries))

    def test_join_repeat_appends_seat_reclaimed_event(self):
        created = self._call("POST", "/api/games", {"playerCount": 2})
        game = json.loads(created["body"])
        game_id = game["gameId"]
        token = game["seats"][1]["token"]
        self._call("POST", f"/api/games/{game_id}/join", {"playerId": "bea"})
        rejoined = self._call(
            "POST", f"/api/games/{game_id}/join", {"playerId": "bea"}
        )
        self.assertEqual(rejoined["statusCode"], 200)
        self.assertEqual(json.loads(rejoined["body"])["version"], 1)
        fetched = json.loads(self._call(path=f"/api/games/{game_id}")["body"])
        self.assertEqual(fetched["version"], 1)
        kinds = [
            e["kind"]
            for e in fetched["state"]["log"]
            if e["kind"] in ("joined", "seat_reclaimed")
        ]
        self.assertEqual(kinds, ["joined", "seat_reclaimed"])
        reclaimed = [
            e for e in fetched["state"]["log"] if e["kind"] == "seat_reclaimed"
        ]
        self.assertEqual(reclaimed[0]["player_id"], "bea")
        self.assertNotIn(token, json.dumps(reclaimed))


if __name__ == "__main__":
    unittest.main()