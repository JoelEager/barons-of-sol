import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

import auth


class TestGetPlayer(unittest.TestCase):
    def test_cognito_claim(self):
        event = {"requestContext": {"authorizer": {"jwt": {"claims": {"sub": "abc-123"}}}}}
        player = auth.get_player(event, {})
        self.assertEqual(player, {"id": "cognito:abc-123", "auth": "cognito"})

    def test_player_token_header(self):
        event = {"headers": {"X-Player-Token": "tok-1"}}
        player = auth.get_player(event, {})
        self.assertEqual(player, {"id": "player:tok-1", "auth": "token"})

    def test_header_case_insensitive(self):
        event = {"headers": {"x-player-token": "tok-2"}}
        player = auth.get_player(event, {})
        self.assertEqual(player["id"], "player:tok-2")

    def test_no_identity_raises(self):
        with self.assertRaises(auth.AuthError):
            auth.get_player({}, {})

    def test_auth_error_status(self):
        self.assertEqual(auth.AuthError.status, 401)


if __name__ == "__main__":
    unittest.main()
