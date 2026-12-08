"""Server rolls human dice unless dev override is enabled."""

import unittest

import _paths  # noqa: F401
from action_request import apply_player_action
from turn import TurnError, new_game


class TestServerDice(unittest.TestCase):
    def test_ignores_client_dice_without_override(self):
        state = apply_player_action(
            new_game(("ada", "bea")),
            "ada",
            "roll",
            {"dice": [6, 6]},
            accept_client_dice=False,
            roll_dice=lambda: (2, 3),
        )
        self.assertEqual(state.last_roll, (2, 3))

    def test_honors_override_dice(self):
        state = apply_player_action(
            new_game(("ada", "bea")),
            "ada",
            "roll",
            {"dice": [2, 3]},
            accept_client_dice=True,
            roll_dice=lambda: (1, 1),
        )
        self.assertEqual(state.last_roll, (2, 3))

    def test_rejects_bad_override_dice(self):
        with self.assertRaises(TurnError):
            apply_player_action(
                new_game(("ada", "bea")),
                "ada",
                "roll",
                {"dice": [0, 1]},
                accept_client_dice=True,
            )