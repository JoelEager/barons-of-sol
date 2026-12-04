import os
import sys
import unittest
from dataclasses import replace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from action_request import apply_player_action  # noqa: E402
from auto_advance import (  # noqa: E402
    AUTO_ADVANCE_MAX_STEPS,
    auto_advance,
    plan_auto_step,
    set_auto_roll,
)
from state_codec import state_from_document, state_to_document  # noqa: E402
from turn import (  # noqa: E402
    BUY,
    CHOOSE_MOVE,
    POST_ROLL,
    PRE_ROLL,
    BuyOffer,
    ChooseMove,
    new_game,
)


def _seat(state, player_id, **changes):
    players = tuple(
        replace(player, **changes) if player.id == player_id else player
        for player in state.players
    )
    return replace(state, players=players)


def _kinds(state):
    return [event.kind for event in state.log]


class TestAutoAdvance(unittest.TestCase):
    def test_plan_waits_on_decision_phases(self):
        state = replace(new_game(("ada", "bea")), phase=BUY, pending=BuyOffer("Mars", 100))
        state = _seat(state, "ada", auto_roll=True)
        self.assertIsNone(plan_auto_step(state))

    def test_plan_waits_when_multiple_destinations(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True)
        state = replace(
            state,
            phase=CHOOSE_MOVE,
            pending=ChooseMove(("Mars", "Venus")),
            last_roll=(1, 5),
        )
        self.assertIsNone(plan_auto_step(state))

    def test_auto_roll_advances_pre_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True)
        state = auto_advance(state, roll_dice=lambda: (3, 4))
        self.assertIn("auto_roll", _kinds(state))
        self.assertNotEqual(
            (state.phase, state.players[state.turn_index].id),
            (PRE_ROLL, "ada"),
        )

    def test_plan_picks_single_destination(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True)
        state = replace(
            state,
            phase=CHOOSE_MOVE,
            pending=ChooseMove(("Mars",)),
            last_roll=(2, 3),
        )
        self.assertEqual(
            plan_auto_step(state),
            ("choose_destination", {"destination_id": "Mars"}),
        )

    def test_auto_end_turn_in_post_roll(self):
        state = replace(new_game(("ada", "bea")), phase=POST_ROLL, pending=None)
        state = _seat(state, "ada", auto_roll=True)
        state = auto_advance(state)
        self.assertIn("auto_end_turn", _kinds(state))
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(state.players[state.turn_index].id, "bea")

    def test_cap_logs_when_steps_exhausted(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True)
        state = auto_advance(state, max_steps=1, roll_dice=lambda: (3, 4))
        self.assertIn("auto_cap", _kinds(state))

    def test_toggle_persists_in_codec(self):
        state = set_auto_roll(new_game(("ada", "bea")), "bea", True)
        restored = state_from_document(state_to_document(state))
        self.assertTrue(restored.players[1].auto_roll)
        self.assertFalse(restored.players[0].auto_roll)

    def test_set_auto_roll_not_current_turn(self):
        state = new_game(("ada", "bea"))
        self.assertEqual(state.players[state.turn_index].id, "ada")
        state = apply_player_action(state, "bea", "set_auto_roll", {"enabled": True})
        self.assertTrue(state.players[1].auto_roll)

    def test_enabling_auto_roll_runs_server_advance(self):
        state = new_game(("ada", "bea"))
        state = apply_player_action(state, "ada", "set_auto_roll", {"enabled": True})
        self.assertIn("auto_roll", _kinds(state))
        self.assertTrue(state.players[0].auto_roll)

    def test_low_fuel_pauses_auto_roll_in_pre_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True, fuel=11)
        state = auto_advance(state, roll_dice=lambda: (3, 4))
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(state.players[state.turn_index].id, "ada")
        self.assertNotIn("auto_roll", _kinds(state))
        self.assertIn("auto_fuel_pause", _kinds(state))
        self.assertIsNone(plan_auto_step(state))

    def test_fuel_twelve_allows_auto_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True, fuel=12)
        state = auto_advance(state, roll_dice=lambda: (3, 4))
        self.assertIn("auto_roll", _kinds(state))
        self.assertNotEqual(
            (state.phase, state.players[state.turn_index].id),
            (PRE_ROLL, "ada"),
        )

    def test_max_constant_is_sane(self):
        self.assertGreaterEqual(AUTO_ADVANCE_MAX_STEPS, 8)


if __name__ == "__main__":
    unittest.main()