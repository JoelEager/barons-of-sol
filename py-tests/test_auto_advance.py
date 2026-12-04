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
    SOLAR_FLARE,
    SolarFlareDraw,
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
    def test_purchase_offer_pauses_auto_roll(self):
        state = replace(new_game(("ada", "bea")), phase=BUY, pending=BuyOffer("Mars", 100))
        state = _seat(state, "ada", auto_roll=True)
        self.assertIsNone(plan_auto_step(state))
        self.assertEqual(auto_advance(state), state)

    def test_destination_choice_pauses_auto_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True)
        state = replace(
            state,
            phase=CHOOSE_MOVE,
            pending=ChooseMove(("Mars",)),
            last_roll=(2, 3),
        )
        self.assertIsNone(plan_auto_step(state))

    def test_refuel_option_pauses_auto_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True, fuel=11)
        self.assertIsNone(plan_auto_step(state))
        state = auto_advance(state, roll_dice=lambda: (3, 4))
        self.assertNotIn("auto_roll", _kinds(state))

    def test_unaffordable_refuel_does_not_pause_auto_roll(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", auto_roll=True, fuel=11, credits=0
        )
        self.assertEqual(plan_auto_step(state), ("roll", {}))

    def test_full_tank_does_not_pause_auto_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True)
        self.assertEqual(plan_auto_step(state), ("roll", {}))

    def test_remote_station_placement_does_not_pause_auto_roll(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True, node_id="Earth_Moon")
        state = replace(
            state,
            deeds={
                **state.deeds,
                "Earth_Moon": replace(state.deeds["Earth_Moon"], owner_id="ada"),
            },
        )
        without_tokens = _seat(state, "ada", unplaced_stations=0)
        self.assertEqual(plan_auto_step(state), plan_auto_step(without_tokens))
        state = auto_advance(state)
        self.assertFalse(state.deeds["Earth_Moon"].has_station)

    def test_station_token_purchase_pauses_auto_roll(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", auto_roll=True, node_id="Station_1"
        )
        self.assertIsNone(plan_auto_step(state))

    def test_trader_station_pauses_even_when_no_purchase_is_affordable(self):
        state = _seat(
            new_game(("ada", "bea")),
            "ada",
            auto_roll=True,
            node_id="Station_1",
            credits=0,
            unplaced_stations=0,
        )
        self.assertIsNone(plan_auto_step(state))

    def test_deed_sale_pauses_auto_roll(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", auto_roll=True, unplaced_stations=0
        )
        state = replace(
            state,
            deeds={
                **state.deeds,
                "Earth_Moon": replace(state.deeds["Earth_Moon"], owner_id="ada"),
            },
        )
        self.assertIsNone(plan_auto_step(state))

    def test_post_roll_pauses_for_refuel(self):
        state = replace(new_game(("ada", "bea")), phase=POST_ROLL, pending=None)
        state = _seat(state, "ada", auto_roll=True, fuel=11)
        self.assertIsNone(plan_auto_step(state))
        self.assertEqual(auto_advance(state), state)

    def test_plain_lane_ends_turn_without_pausing(self):
        state = replace(new_game(("ada", "bea")), phase=POST_ROLL, pending=None)
        state = _seat(state, "ada", auto_roll=True, node_id="Space_Earth_Jupiter_1")
        self.assertEqual(plan_auto_step(state), ("end_turn", {}))
        state = auto_advance(state)
        self.assertIn("auto_end_turn", _kinds(state))
        self.assertEqual(state.players[state.turn_index].id, "bea")

    def test_auto_roll_resumes_after_refuel(self):
        state = _seat(new_game(("ada", "bea")), "ada", auto_roll=True, fuel=11)
        state = apply_player_action(state, "ada", "refuel", {"pellets": 14})
        self.assertIn("auto_roll", _kinds(state))
        self.assertNotEqual(
            (state.phase, state.players[state.turn_index].id),
            (PRE_ROLL, "ada"),
        )

    def test_cap_logs_when_steps_exhausted(self):
        state = _seat(
            new_game(("ada", "bea"), flare_deck=("SF_MULT_2",) * 36),
            "ada",
            auto_roll=True,
        )
        state = replace(state, phase=SOLAR_FLARE, pending=SolarFlareDraw())
        state = auto_advance(state, max_steps=1)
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

    def test_enabling_auto_roll_runs_when_no_decision_is_due(self):
        state = new_game(("ada", "bea"))
        state = apply_player_action(state, "ada", "set_auto_roll", {"enabled": True})
        self.assertIn("auto_roll", _kinds(state))
        self.assertTrue(state.players[0].auto_roll)

    def test_max_constant_is_sane(self):
        self.assertGreaterEqual(AUTO_ADVANCE_MAX_STEPS, 8)


if __name__ == "__main__":
    unittest.main()
