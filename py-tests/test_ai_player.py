import os
import sys
import unittest
from dataclasses import replace
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from action_request import apply_player_action
from ai_player import FUEL_DEPOT_PLACEMENT_THRESHOLD, plan_ai_step
from auto_advance import auto_advance
from board import get_board
from game_actions import apply_action
from state_codec import state_from_document, state_to_document
from turn import (
    BUY,
    CHOOSE_FLARE_WIN,
    CHOOSE_MOVE,
    DEBT,
    POST_ROLL,
    TAKEOVER,
    BuyOffer,
    ChooseMove,
    DebtDue,
    FlareChooseWin,
    TakeoverOffer,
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

    def test_ai_randomly_selects_a_destination(self):
        state = replace(
            _ai_game(),
            turn_index=1,
            phase=CHOOSE_MOVE,
            pending=ChooseMove(("Mars", "Venus", "Mercury")),
        )
        with patch("ai_player.secrets.randbelow", return_value=2) as random_index:
            self.assertEqual(
                plan_ai_step(state),
                ("choose_destination", {"destination_id": "Mercury"}),
            )
        random_index.assert_called_once_with(3)

    def test_ai_always_accepts_an_affordable_takeover(self):
        state = replace(
            _ai_game(),
            turn_index=1,
            phase=TAKEOVER,
            pending=TakeoverOffer("Mercury", 100, "ada"),
        )
        self.assertEqual(plan_ai_step(state), ("accept_takeover", {}))

    def test_ai_declines_an_unaffordable_takeover(self):
        state = replace(
            _ai_game(),
            turn_index=1,
            phase=TAKEOVER,
            pending=TakeoverOffer("Mercury", 10000, "ada"),
        )
        self.assertEqual(plan_ai_step(state), ("decline_takeover", {}))

    def test_ai_does_not_place_stations_on_remote_properties(self):
        state = _ai_game()
        state = replace(
            state,
            players=tuple(
                replace(player, node_id="Space_Earth_Jupiter_1", fuel=25)
                if player.is_ai else player
                for player in state.players
            ),
            turn_index=1,
            deeds={
                **state.deeds,
                "Mercury": replace(state.deeds["Mercury"], owner_id="bea"),
            },
        )
        self.assertEqual(plan_ai_step(state), ("roll", {}))

    def test_ai_buys_station_tokens_up_to_three_at_a_trader_station(self):
        state = _ai_game()
        state = replace(
            state,
            players=tuple(
                replace(
                    player,
                    node_id="Station_1",
                    unplaced_stations=1,
                    credits=1200,
                )
                if player.is_ai else player
                for player in state.players
            ),
            turn_index=1,
        )
        self.assertEqual(plan_ai_step(state), ("buy_stations", {"count": 2}))

    def test_ai_station_purchase_respects_supply_and_affordability(self):
        state = _ai_game()
        state = replace(
            state,
            players=tuple(
                replace(player, node_id="Station_1", unplaced_stations=0)
                if player.is_ai else player
                for player in state.players
            ),
            turn_index=1,
            station_supply=2,
        )
        self.assertEqual(plan_ai_step(state), ("buy_stations", {"count": 2}))
        poor = replace(
            state,
            players=tuple(
                replace(player, credits=499) if player.is_ai else player
                for player in state.players
            ),
        )
        self.assertEqual(plan_ai_step(poor), ("roll", {}))

    def test_ai_places_a_local_station_before_refueling(self):
        state = _ai_game()
        state = replace(
            state,
            players=tuple(
                replace(player, node_id="Mercury", fuel=1)
                if player.is_ai else player
                for player in state.players
            ),
            turn_index=1,
            deeds={
                **state.deeds,
                "Mercury": replace(state.deeds["Mercury"], owner_id="bea"),
            },
        )
        self.assertEqual(
            plan_ai_step(state), ("place_station", {"node_id": "Mercury"})
        )
        action, args = plan_ai_step(state)
        state = apply_action(state, action, args)
        self.assertEqual(plan_ai_step(state), ("refuel", {"pellets": 1}))
        action, args = plan_ai_step(state)
        state = apply_action(state, action, args)
        self.assertEqual(state.players[1].fuel, 2)
        self.assertEqual(state.players[1].credits, get_board().rules.start_credits)
        self.assertTrue(state.deeds["Mercury"].has_station)

    def test_ai_places_a_local_station_only_below_the_fuel_threshold(self):
        def post_roll_at_mercury(fuel):
            state = _ai_game()
            return replace(
                state,
                players=tuple(
                    replace(player, node_id="Mercury", fuel=fuel)
                    if player.is_ai else player
                    for player in state.players
                ),
                turn_index=1,
                phase=POST_ROLL,
                deeds={
                    **state.deeds,
                    "Mercury": replace(state.deeds["Mercury"], owner_id="bea"),
                },
            )

        self.assertEqual(
            plan_ai_step(post_roll_at_mercury(FUEL_DEPOT_PLACEMENT_THRESHOLD - 1)),
            ("place_station", {"node_id": "Mercury"}),
        )
        self.assertEqual(
            plan_ai_step(post_roll_at_mercury(FUEL_DEPOT_PLACEMENT_THRESHOLD)),
            ("end_turn", {}),
        )

    def test_ai_randomly_selects_a_flare_deed(self):
        state = replace(
            _ai_game(),
            turn_index=1,
            phase=CHOOSE_FLARE_WIN,
            pending=FlareChooseWin("SF_WIN_SYNDICATE"),
        )
        with patch("ai_player._choice", return_value="Venus"):
            self.assertEqual(
                plan_ai_step(state),
                ("flare_claim_deed", {"node_id": "Venus"}),
            )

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
