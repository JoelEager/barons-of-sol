import os
import sys
import unittest
from dataclasses import replace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from action_request import apply_player_action
from ai_player import plan_ai_step
from auto_advance import auto_advance
from board import get_board
from state_codec import state_from_document, state_to_document
from turn import (
    BUY,
    DEBT,
    POST_ROLL,
    BuyOffer,
    DebtDue,
    new_game,
)


def _ai_game():
    return new_game(("ada", "bea"), ai_players=("bea",))


class TestAiPlayer(unittest.TestCase):
    def test_human_turns_require_explicit_actions(self):
        state = _ai_game()
        self.assertEqual(auto_advance(state), state)
        with self.assertRaisesRegex(ValueError, "unknown action"):
            apply_player_action(state, "ada", "set_auto_roll", {"enabled": True})

    def test_removed_auto_roll_setting_is_ignored_in_saved_games(self):
        document = state_to_document(_ai_game())
        document["players"][0]["auto_roll"] = True
        restored = state_from_document(document)
        self.assertFalse(hasattr(restored.players[0], "auto_roll"))
        self.assertNotIn("auto_roll", state_to_document(restored)["players"][0])

    def test_ai_takes_turn_and_returns_to_human(self):
        state = auto_advance(replace(_ai_game(), turn_index=1), roll_dice=lambda: (2, 3))
        self.assertEqual(state.players[state.turn_index].id, "ada")
        self.assertEqual(state.phase, "pre_roll")
        self.assertIsNone(plan_ai_step(state))
        self.assertIn("turn_ended", {event.kind for event in state.log})
        self.assertIn("ai_action", {event.kind for event in state.log})

    def test_ai_buys_an_affordable_offer(self):
        state = replace(
            _ai_game(),
            turn_index=1,
            phase=BUY,
            pending=BuyOffer("Mercury", get_board().node("Mercury").deed.price),
        )
        state = auto_advance(state, roll_dice=lambda: (2, 3))
        self.assertEqual(state.deeds["Mercury"].owner_id, "bea")
        self.assertEqual(state.players[state.turn_index].id, "ada")

    def test_ai_liquidates_tokens_before_bankruptcy(self):
        state = replace(
            _ai_game(),
            turn_index=1,
            phase=DEBT,
            pending=DebtDue("bea", "ada", 20000, "Mercury"),
        )
        state = auto_advance(state, roll_dice=lambda: (2, 3))
        self.assertTrue(state.players[1].eliminated)
        self.assertEqual(state.phase, "game_over")
        self.assertIn("sold_tokens", {event.kind for event in state.log})
        self.assertIn("bankrupt", {event.kind for event in state.log})

    def test_ai_marker_round_trips(self):
        restored = state_from_document(state_to_document(_ai_game()))
        self.assertFalse(restored.players[0].is_ai)
        self.assertTrue(restored.players[1].is_ai)

    def test_ai_cannot_fill_the_whole_roster(self):
        with self.assertRaisesRegex(ValueError, "at least one player must be human"):
            new_game(("ada", "bea"), ai_players=("ada", "bea"))

    def test_unknown_ai_seat_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "AI players must be seats"):
            new_game(("ada", "bea"), ai_players=("cy",))


if __name__ == "__main__":
    unittest.main()
