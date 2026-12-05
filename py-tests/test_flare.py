"""Solar Flare deck resolution."""

import os
import sys
import unittest
from dataclasses import replace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from flare import default_deck_order, get_card, load_deck  # noqa: E402
from turn import (  # noqa: E402
    CHOOSE_FLARE_LOSE,
    CHOOSE_FLARE_STEAL,
    CHOOSE_FLARE_WIN,
    FLARE_MULTIPLIER,
    PRE_ROLL,
    SOLAR_FLARE,
    DeedState,
    SolarFlareDraw,
    complete_flare_multiplier,
    current_player,
    flare_claim_deed,
    flare_return_deed,
    flare_steal_deed,
    new_game,
    play_solar_flare,
    roll,
)


def _deck(*first):
    rest = [c for c in default_deck_order() if c not in first]
    return tuple(first) + tuple(rest)


class TestDeck(unittest.TestCase):
    def test_thirty_six_cards_load(self):
        order, cards = load_deck()
        self.assertEqual(len(order), 36)
        self.assertEqual(len(cards), 36)
        self.assertEqual(get_card(order[0]).title, get_card(order[0]).title)


class TestDoubles(unittest.TestCase):
    def test_doubles_then_draw(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_MERCURY"))
        state = roll(state, (3, 3))
        self.assertEqual(state.phase, SOLAR_FLARE)
        self.assertIsInstance(state.pending, SolarFlareDraw)
        moved = play_solar_flare(state)
        self.assertEqual(current_player(moved).node_id, "Mercury")
        self.assertEqual(moved.deck[-1], "SF_ADV_MERCURY")
        self.assertIn("flare_advance", [e.kind for e in moved.log])
        advance = next(event for event in moved.log if event.kind == "flare_advance")
        self.assertEqual(
            advance.path,
            ("Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury"),
        )

    def test_discover_sets_pre_roll_with_no_cap(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_DISC_400", "SF_DISC_900"))
        state = roll(state, (2, 2))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(current_player(state).credits, 1995 + 400)
        again = roll(state, (2, 2))
        again = play_solar_flare(again)
        self.assertEqual(again.phase, PRE_ROLL)
        self.assertEqual(current_player(again).credits, 1995 + 400 + 900)


class TestAdvance(unittest.TestCase):
    def test_pass_earth_on_shortest_path(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_STN_1"))
        state = _seat(state, "ada", node_id="Lab_Earth", fuel=25)
        state = roll(state, (1, 1))
        state = play_solar_flare(state)
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Station_1")
        self.assertEqual(ada.credits, 1995 + 500 + 450)
        self.assertEqual(ada.fuel, 24)

    def test_advance_insufficient_fuel_strands(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_MERCURY"))
        state = _seat(state, "ada", node_id="Lab_Earth", fuel=1)
        state = roll(state, (1, 1))
        done = play_solar_flare(state)
        self.assertEqual(done.phase, "stranded")


class TestMultiplier(unittest.TestCase):
    def test_multiplier_waits_for_dice(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_MULT_2"))
        state = roll(state, (4, 4))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, FLARE_MULTIPLIER)
        moved = complete_flare_multiplier(state, (2, 3))
        self.assertNotEqual(current_player(moved).node_id, "Earth")
        self.assertLess(current_player(moved).fuel, 25)


class TestDisputes(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"), flare_deck=_deck("SF_LOSE_1"))

    def test_lose_deed_to_syndicate(self):
        state = _own(self.state, "Mercury", "ada")
        state = roll(state, (1, 1))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, CHOOSE_FLARE_LOSE)
        done = flare_return_deed(state, "Mercury")
        self.assertIsNone(done.deeds["Mercury"].owner_id)

    def test_win_free_deed(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_WIN_SYNDICATE"))
        state = roll(state, (1, 1))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, CHOOSE_FLARE_WIN)
        done = flare_claim_deed(state, "Mercury")
        self.assertEqual(done.deeds["Mercury"].owner_id, "ada")

    def test_steal_from_player(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_WIN_1"))
        state = _own(state, "Mercury", "bea")
        state = roll(state, (1, 1))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, CHOOSE_FLARE_STEAL)
        done = flare_steal_deed(state, "bea", "Mercury")
        self.assertEqual(done.deeds["Mercury"].owner_id, "ada")


def _seat(state, player_id, **changes):
    players = tuple(
        replace(player, **changes) if player.id == player_id else player
        for player in state.players
    )
    return replace(state, players=players)


def _own(state, node_id, owner_id, *, has_station=False):
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(owner_id=owner_id, has_station=has_station)
    return replace(state, deeds=deeds)


if __name__ == "__main__":
    unittest.main()