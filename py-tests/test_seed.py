import json
import os
import unittest
import urllib.error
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


def _public_doc(invoke, player_count=2, **body):
    """A real public state document: what GET /api/games/{id} returns."""
    created = invoke(
        {
            "rawPath": "/api/games",
            "requestContext": {"http": {"method": "POST"}},
            "headers": {},
            "body": json.dumps({"playerCount": player_count, **body}),
        },
        None,
    )
    return json.loads(created["body"])["state"]


class TestSeed(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._old_env = {
            key: os.environ.get(key) for key in ("TABLE_NAME", "STAGE")
        }
        _env_local()

    @classmethod
    def tearDownClass(cls):
        for key, value in cls._old_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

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

    def _seed(self, body):
        return self._call("POST", "/api/dev/seed", body)

    def test_seed_copies_state_and_reuses_code(self):
        doc = _public_doc(self.invoke)
        doc["players"][0]["name"] = "Ada Lovelace"
        doc["players"][1]["name"] = "Bea Miller"
        doc["players"][0]["credits"] = 1234
        doc["phase"] = "post_roll"
        with mock.patch("dev.seed.fetch_public_doc", return_value=doc):
            result = self._seed({"gameId": "prod42", "baseUrl": "https://example.com"})
        self.assertEqual(result["statusCode"], 201)
        game = json.loads(result["body"])
        self.assertEqual(game["gameId"], "prod42")
        state = game["state"]
        self.assertEqual(state["phase"], "post_roll")
        self.assertEqual(state["players"][0]["credits"], 1234)
        self.assertEqual(state["players"][0]["name"], "Ada Lovelace")
        self.assertEqual(state["deck_count"], 39)
        # Fresh local tokens for every human seat.
        self.assertEqual(
            sorted(seat["playerId"] for seat in game["seats"]), ["ada", "bea"]
        )
        self.assertTrue(all(seat["token"] for seat in game["seats"]))

    def test_seed_carries_ai_and_hotseat_flags(self):
        doc = _public_doc(
            self.invoke,
            player_count=3,
            aiPlayers=["bea"],
            hotseatPlayers=["cy"],
        )
        with mock.patch("dev.seed.fetch_public_doc", return_value=doc):
            result = self._seed({"gameId": "prod43", "baseUrl": "https://example.com"})
        self.assertEqual(result["statusCode"], 201)
        game = json.loads(result["body"])
        seats = {p["id"]: p for p in game["state"]["players"]}
        self.assertTrue(seats["bea"]["is_ai"])
        self.assertTrue(seats["cy"]["is_hotseat"])
        # Tokenless seats get no seat entry.
        self.assertEqual([s["playerId"] for s in game["seats"]], ["ada"])

    def test_seed_unknown_game_returns_404(self):
        from state_store import NotFoundError

        with mock.patch(
            "dev.seed.fetch_public_doc", side_effect=NotFoundError("game not found")
        ):
            result = self._seed({"gameId": "zzz999", "baseUrl": "https://example.com"})
        self.assertEqual(result["statusCode"], 404)
        self.assertEqual(json.loads(result["body"])["code"], "not_found")

    def test_seed_without_source_returns_400(self):
        result = self._seed({"gameId": "prod42"})
        self.assertEqual(result["statusCode"], 400)
        self.assertIn("baseUrl", json.loads(result["body"])["error"])

    def test_seed_rejects_missing_game_id(self):
        result = self._seed({"baseUrl": "https://example.com"})
        self.assertEqual(result["statusCode"], 400)

    def test_seed_code_conflict_returns_409(self):
        doc = _public_doc(self.invoke)
        with mock.patch("dev.seed.fetch_public_doc", return_value=doc):
            first = self._seed({"gameId": "prod45", "baseUrl": "https://example.com"})
            second = self._seed({"gameId": "prod45", "baseUrl": "https://example.com"})
        self.assertEqual(first["statusCode"], 201)
        self.assertEqual(second["statusCode"], 409)
        self.assertEqual(json.loads(second["body"])["code"], "conflict")


class TestFetchPublicDoc(unittest.TestCase):
    def _http_error(self, code):
        return urllib.error.HTTPError("https://x/api/games/g", code, "err", {}, None)

    def test_404_maps_to_not_found(self):
        from dev import seed
        from state_store import NotFoundError

        with mock.patch(
            "dev.seed.urllib.request.urlopen", side_effect=self._http_error(404)
        ):
            with self.assertRaises(NotFoundError):
                seed.fetch_public_doc("https://x", "g")

    def test_other_http_error_maps_to_store_error(self):
        from dev import seed
        from state_store import StoreError

        with mock.patch(
            "dev.seed.urllib.request.urlopen", side_effect=self._http_error(500)
        ):
            with self.assertRaises(StoreError):
                seed.fetch_public_doc("https://x", "g")

    def test_connection_error_maps_to_store_error(self):
        from dev import seed
        from state_store import StoreError

        with mock.patch(
            "dev.seed.urllib.request.urlopen",
            side_effect=urllib.error.URLError("refused"),
        ):
            with self.assertRaises(StoreError):
                seed.fetch_public_doc("https://x", "g")


if __name__ == "__main__":
    unittest.main()
