"""Solar Flare deck resolution."""

import unittest
from dataclasses import replace

import _paths  # noqa: F401

from board import get_board  # noqa: E402
from flare import default_deck_order, get_card, load_deck  # noqa: E402
from turn import (  # noqa: E402
    CHOOSE_FLARE_DEED,
    CHOOSE_MOVE,
    FLARE_MULTIPLIER,
    PRE_ROLL,
    SOLAR_FLARE,
    DeedState,
    FlareReveal,
    TurnError,
    choose_destination,
    choose_flare_deed,
    complete_flare_multiplier,
    current_player,
    new_game,
    play_solar_flare,
    roll,
)

RULES = get_board().rules


def _deck(*first):
    rest = [c for c in default_deck_order() if c not in first]
    return tuple(first) + tuple(rest)


class TestDeck(unittest.TestCase):
    def test_thirty_nine_cards_load(self):
        order, cards = load_deck()
        self.assertEqual(len(order), 39)
        self.assertEqual(len(cards), 39)
        self.assertEqual(get_card(order[0]).title, get_card(order[0]).title)


class TestDoubles(unittest.TestCase):
    def test_doubles_draw_then_confirm(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_MERCURY"))
        state = roll(state, (3, 3))
        self.assertEqual(state.phase, SOLAR_FLARE)
        self.assertIsInstance(state.pending, FlareReveal)
        self.assertEqual(state.pending.card_id, "SF_ADV_MERCURY")
        self.assertIn("flare_drawn", [e.kind for e in state.log])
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
        self.assertEqual(current_player(state).credits, RULES.start_credits + 400)
        again = roll(state, (2, 2))
        again = play_solar_flare(again)
        self.assertEqual(again.phase, PRE_ROLL)
        self.assertEqual(current_player(again).credits, RULES.start_credits + 400 + 900)


class TestAdvance(unittest.TestCase):
    def test_pass_earth_on_shortest_path(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_STN_1"))
        state = _seat(state, "ada", node_id="Lab_Earth", fuel=25)
        state = roll(state, (1, 1))
        state = play_solar_flare(state)
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Station_1")
        self.assertEqual(ada.credits, RULES.start_credits + 500 + 450)
        self.assertEqual(ada.fuel, 24)

    def test_advance_insufficient_fuel_strands(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_MERCURY"))
        state = _seat(state, "ada", node_id="Lab_Earth", fuel=1)
        state = roll(state, (1, 1))
        done = play_solar_flare(state)
        self.assertEqual(done.phase, "stranded")


class TestChoiceAdvance(unittest.TestCase):
    def test_dock_choice_offers_every_dock_and_teleports(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_ANY_DOCK"))
        state = roll(state, (3, 3))
        self.assertEqual(state.phase, CHOOSE_MOVE)
        self.assertEqual(state.pending.card_id, "SF_ADV_ANY_DOCK")
        self.assertEqual(
            set(state.pending.destinations),
            {
                "Dock_Solar",
                "Dock_Jupiter",
                "Dock_Uranus",
                "Dock_Saturn",
                "Dock_Neptune",
            },
        )
        self.assertEqual(current_player(state).fuel, RULES.start_fuel - 4)
        with self.assertRaises(TurnError):
            choose_destination(state, "Lab_Earth")
        moved = choose_destination(state, "Dock_Neptune")
        self.assertEqual(current_player(moved).node_id, "Dock_Neptune")
        self.assertIn("flare_advance", [e.kind for e in moved.log])

    def test_lab_choice_from_the_bar_works_without_dice(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_ANY_LAB"))
        state = _seat(state, "ada", node_id="SpaceBar_Uranus", fuel=25)
        state = roll(state, (2, 3))
        self.assertEqual(state.phase, CHOOSE_MOVE)
        self.assertIsNone(state.last_roll)
        self.assertEqual(len(state.pending.destinations), 6)
        moved = choose_destination(state, "Lab_Saturn")
        self.assertEqual(current_player(moved).node_id, "Lab_Saturn")
        self.assertEqual(current_player(moved).fuel, 21)

    def test_the_current_node_is_not_offered(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_ANY_LAB"))
        state = _seat(state, "ada", node_id="Lab_Earth")
        state = roll(state, (3, 3))
        self.assertNotIn("Lab_Earth", state.pending.destinations)

    def test_choice_advance_insufficient_fuel_strands(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_ANY_DOCK"))
        state = _seat(state, "ada", node_id="Lab_Earth", fuel=3)
        state = roll(state, (1, 1))
        self.assertEqual(state.phase, "stranded")


class TestDepotDiscover(unittest.TestCase):
    def test_depot_grant_comes_from_the_supply(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_DISC_DEPOT"))
        state = roll(state, (2, 2))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, PRE_ROLL)
        ada = current_player(state)
        self.assertEqual(ada.unplaced_stations, RULES.start_stations + 1)
        bonus = next(e for e in state.log if e.kind == "station_bonus")
        self.assertEqual(bonus.detail, "free_station")
        self.assertEqual(bonus.amount, 1)

    def test_depot_grant_fails_on_an_empty_supply(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_DISC_DEPOT"))
        state = replace(state, station_supply=0)
        state = roll(state, (2, 2))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, PRE_ROLL)
        ada = current_player(state)
        self.assertEqual(ada.unplaced_stations, RULES.start_stations)
        self.assertIn("station_unavailable", [e.kind for e in state.log])


class TestMultiplier(unittest.TestCase):
    def test_multiplier_skips_the_confirm_and_waits_for_dice(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_MULT_2"))
        state = roll(state, (4, 4))
        self.assertEqual(state.phase, FLARE_MULTIPLIER)
        self.assertEqual(state.pending.card_id, "SF_MULT_2")
        moved = complete_flare_multiplier(state, (2, 3))
        self.assertNotEqual(current_player(moved).node_id, "Earth")
        self.assertLess(current_player(moved).fuel, RULES.start_fuel)

    def test_multiplier_flight_ignores_the_body_departure_toll(self):
        # Five pellets leave a body only after the card's own four are paid;
        # a twelve-pip multiplied move still flies.
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_MULT_4"))
        state = _seat(state, "ada", node_id="Mercury", fuel=5)
        state = roll(state, (3, 3))
        self.assertEqual(state.phase, FLARE_MULTIPLIER)
        moved = complete_flare_multiplier(state, (1, 2))
        player = current_player(moved)
        self.assertEqual(player.node_id, "Jupiter_Metis")
        self.assertEqual(player.fuel, 1)
        moved_event = next(event for event in moved.log if event.kind == "moved")
        self.assertEqual(moved_event.amount, 0)

    def test_multiplier_destination_choice_flies_for_free(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_MULT_2"))
        state = _seat(state, "ada", node_id="Uranus_Puck", fuel=3)
        state = roll(state, (3, 3))
        offered = complete_flare_multiplier(state, (1, 1))
        self.assertEqual(offered.phase, CHOOSE_MOVE)
        self.assertEqual(offered.pending.card_id, "SF_MULT_2")
        self.assertEqual(
            offered.pending.destinations, ("SpaceBar_Uranus", "Space_Uranus_1")
        )
        chosen = choose_destination(offered, "Space_Uranus_1")
        player = current_player(chosen)
        self.assertEqual(player.node_id, "Space_Uranus_1")
        self.assertEqual(player.fuel, 1)


class TestDisputes(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"), flare_deck=_deck("SF_LOSE_1"))

    def test_lose_deed_to_syndicate(self):
        state = _own(self.state, "Mercury", "ada")
        state = roll(state, (1, 1))
        self.assertEqual(state.phase, CHOOSE_FLARE_DEED)
        self.assertEqual(state.pending.card_id, "SF_LOSE_1")
        with self.assertRaises(TurnError):
            choose_flare_deed(state, "Venus")
        done = choose_flare_deed(state, "Mercury")
        self.assertIsNone(done.deeds["Mercury"].owner_id)

    def test_lose_with_no_deeds_still_shows_the_card(self):
        state = roll(self.state, (1, 1))
        self.assertEqual(state.phase, SOLAR_FLARE)
        self.assertEqual(state.pending.card_id, "SF_LOSE_1")
        done = play_solar_flare(state)
        self.assertEqual(done.phase, "post_roll")
        self.assertIn("flare_no_effect", [e.kind for e in done.log])

    def test_win_free_deed(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_WIN_SYNDICATE"))
        state = roll(state, (1, 1))
        self.assertEqual(state.phase, CHOOSE_FLARE_DEED)
        with self.assertRaises(TurnError):
            choose_flare_deed(state, "Earth")
        done = choose_flare_deed(state, "Mercury")
        self.assertEqual(done.deeds["Mercury"].owner_id, "ada")

    def test_steal_from_player(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_WIN_1"))
        state = _own(state, "Mercury", "bea")
        state = roll(state, (1, 1))
        self.assertEqual(state.phase, CHOOSE_FLARE_DEED)
        # The victim is whoever owns the picked deed.
        done = choose_flare_deed(state, "Mercury")
        self.assertEqual(done.deeds["Mercury"].owner_id, "ada")
        stole = next(e for e in done.log if e.kind == "flare_stole_deed")
        self.assertEqual(stole.other_id, "bea")

    def test_steal_with_no_victim_deeds_still_shows_the_card(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_WIN_1"))
        state = roll(state, (1, 1))
        self.assertEqual(state.phase, SOLAR_FLARE)
        done = play_solar_flare(state)
        self.assertEqual(done.phase, "post_roll")
        self.assertIn("flare_no_effect", [e.kind for e in done.log])


class TestSpaceBar(unittest.TestCase):
    def test_roll_on_the_bar_draws_instead_of_moving(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_ADV_MERCURY"))
        state = _seat(state, "ada", node_id="SpaceBar_Uranus")
        state = roll(state, (2, 3))
        self.assertEqual(state.phase, SOLAR_FLARE)
        self.assertIsInstance(state.pending, FlareReveal)
        self.assertEqual(state.pending.card_id, "SF_ADV_MERCURY")
        self.assertIsNone(state.last_roll)
        self.assertEqual(current_player(state).node_id, "SpaceBar_Uranus")
        kinds = [event.kind for event in state.log]
        self.assertIn("space_bar", kinds)
        self.assertIn("flare_drawn", kinds)
        self.assertNotIn("solar_flare", kinds)
        moved = play_solar_flare(state)
        self.assertEqual(current_player(moved).node_id, "Mercury")

    def test_doubles_on_the_bar_is_still_just_a_draw(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_DISC_400"))
        state = _seat(state, "ada", node_id="SpaceBar_Neptune")
        state = roll(state, (3, 3))
        self.assertEqual(state.phase, SOLAR_FLARE)
        self.assertEqual(state.pending.card_id, "SF_DISC_400")
        self.assertIn("space_bar", [event.kind for event in state.log])

    def test_staying_on_the_bar_draws_again(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_DISC_400", "SF_DISC_900"))
        state = _seat(state, "ada", node_id="SpaceBar_Neptune")
        state = roll(state, (2, 3))
        state = play_solar_flare(state)
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(current_player(state).credits, RULES.start_credits + 400)
        state = roll(state, (2, 3))
        self.assertIn("space_bar", [event.kind for event in state.log])
        state = play_solar_flare(state)
        self.assertEqual(current_player(state).credits, RULES.start_credits + 400 + 900)
        self.assertEqual(current_player(state).node_id, "SpaceBar_Neptune")

    def test_a_multiplier_roll_can_leave_the_bar(self):
        state = new_game(("ada", "bea"), flare_deck=_deck("SF_MULT_2"))
        state = _seat(state, "ada", node_id="SpaceBar_Uranus", fuel=25)
        state = roll(state, (2, 3))
        self.assertEqual(state.phase, FLARE_MULTIPLIER)
        # Three pips times two: the two wells, Pluto, Charon, the lane, Station V.
        moved = complete_flare_multiplier(state, (1, 2))
        self.assertEqual(current_player(moved).node_id, "Station_5")

    def test_the_bar_is_reached_by_choosing_it_at_the_branch(self):
        state = new_game(("ada", "bea"))
        state = _seat(state, "ada", node_id="Lab_Uranus", fuel=25)
        state = roll(state, (1, 2))
        self.assertEqual(state.phase, CHOOSE_MOVE)
        self.assertEqual(state.pending.destinations, ("SpaceBar_Uranus", "Space_Uranus_1"))
        chosen = choose_destination(state, "SpaceBar_Uranus")
        self.assertEqual(current_player(chosen).node_id, "SpaceBar_Uranus")
        self.assertEqual(chosen.phase, "post_roll")
        orbit = choose_destination(state, "Space_Uranus_1")
        self.assertEqual(current_player(orbit).node_id, "Space_Uranus_1")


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