"""The turn loop: dice in, a new GameState out.

Numbers below are the published tables (Earth 500/1000, Moon rent 440, Mercury
rent 1035, Io's third tier 255, Trader Station I pays 450). Dice are always
passed in. Doubles, an unpaid rent, and a stranded ship stop on a hook
instead of resolving a later rules slice.
"""

import unittest
from dataclasses import replace

import _paths  # noqa: F401

from board import get_board  # noqa: E402
from turn import (  # noqa: E402
    BUY,
    CHOOSE_MOVE,
    DEBT,
    GAME_OVER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    STRANDED,
    BuyOffer,
    DebtDue,
    DeedState,
    FlareReveal,
    StrandedPending,
    TurnError,
    buy_deed,
    choose_destination,
    current_player,
    decline_buy,
    end_turn,
    new_game,
    purchase_price,
    rent_due,
    roll,
)

RULES = get_board().rules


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


def _kinds(state):
    return [event.kind for event in state.log]


def _roll_past_station_offer(state, dice):
    state = roll(state, dice)
    if state.phase == BUY:
        state = decline_buy(state)
    return state


class TestSetup(unittest.TestCase):
    def test_opening_deal(self):
        state = new_game(("ada", "bea"), names={"ada": "Ada"})
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(state.turn_index, 0)
        self.assertEqual(current_player(state).name, "Ada")
        self.assertEqual(current_player(state).node_id, "Earth")
        self.assertEqual(current_player(state).credits, RULES.start_credits)
        self.assertEqual(current_player(state).fuel, RULES.start_fuel)
        self.assertEqual(current_player(state).unplaced_stations, RULES.start_stations)
        self.assertEqual(state.players[1].name, "bea")
        # The supply is the total minus the tokens dealt to each seat.
        self.assertEqual(state.station_supply, RULES.total_stations - 2 * RULES.start_stations)
        self.assertEqual(len(state.deeds), 57)
        self.assertTrue(all(deed.owner_id is None for deed in state.deeds.values()))
        self.assertFalse(any(deed.has_station for deed in state.deeds.values()))

    def test_seat_count(self):
        with self.assertRaises(TurnError):
            new_game(("only",))
        with self.assertRaises(TurnError):
            new_game(tuple(f"p{i}" for i in range(7)))
        with self.assertRaises(TurnError):
            new_game(("ada", "ada"))

    def test_first_player_picks_the_opener(self):
        state = new_game(("ada", "bea", "cy"), first_player="bea")
        self.assertEqual(state.turn_index, 1)
        self.assertEqual(current_player(state).id, "bea")
        self.assertEqual(state.log[0].player_id, "bea")

    def test_first_player_must_be_a_seat(self):
        with self.assertRaises(TurnError):
            new_game(("ada", "bea"), first_player="cy")


class TestMovement(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_leaving_earth_spends_the_roll_and_collects_station_i(self):
        # Earth, five pips: the well, the Moon, the dock, Mercury, Station I.
        state = roll(self.state, (2, 3))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Station_1")
        self.assertEqual(ada.fuel, RULES.start_fuel - 5)
        self.assertEqual(ada.credits, RULES.start_credits + 450)
        self.assertEqual(state.phase, BUY)
        self.assertEqual(state.pending, BuyOffer("Station_1", 3000))
        self.assertEqual(state.last_roll, (2, 3))
        self.assertIn("station_bonus", _kinds(state))
        moved = next(event for event in state.log if event.kind == "moved")
        self.assertEqual(
            moved.path,
            ("Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury", "Station_1"),
        )

    def test_moved_event_uses_the_orbit_fallback_not_a_shortcut(self):
        state = _seat(self.state, "ada", node_id="Jupiter_Ganymede")
        state = roll(state, (2, 4))
        moved = next(event for event in state.log if event.kind == "moved")
        self.assertEqual(
            moved.path,
            (
                "Jupiter_Ganymede",
                "Jupiter_Sinope",
                "Well_Jupiter_1",
                "Well_Jupiter_2",
                "Well_Jupiter_3",
                "Well_Jupiter_4",
                "Station_3",
            ),
        )
        self.assertNotIn("passed_earth", _kinds(state))
        self.assertNotIn("landed_earth", _kinds(state))

    def test_same_inputs_match(self):
        self.assertEqual(roll(self.state, (2, 3)), roll(self.state, (2, 3)))

    def test_dice_must_be_two_d6(self):
        for dice in ((0, 1), (1, 7), (1,), (True, 2), (1, True), "12"):
            with self.subTest(dice=dice):
                with self.assertRaises(TurnError):
                    roll(self.state, dice)

    def test_choice_is_offered_and_then_flown(self):
        # Open space two steps before Ganymede. 1+2 leaves the ship on the
        # branch with one pip, which is the Sinope / lab choice.
        state = _seat(self.state, "ada", node_id="Space_Jupiter_2", fuel=5)
        state = roll(state, (1, 2))
        self.assertEqual(state.phase, CHOOSE_MOVE)
        self.assertEqual(state.pending.destinations, ("Jupiter_Sinope", "Lab_Jupiter"))
        self.assertEqual(current_player(state).node_id, "Space_Jupiter_2")
        self.assertEqual(current_player(state).fuel, 5)
        with self.assertRaises(TurnError):
            choose_destination(state, "Jupiter_Io")
        chosen = choose_destination(state, "Lab_Jupiter")
        self.assertEqual(current_player(chosen).node_id, "Lab_Jupiter")
        self.assertEqual(current_player(chosen).fuel, 5)
        self.assertEqual(chosen.phase, BUY)
        self.assertEqual(chosen.pending.price, 250)

    def test_sinope_is_a_choice_at_any_fuel_level(self):
        state = _seat(self.state, "ada", node_id="Space_Jupiter_2", fuel=4)
        state = roll(state, (1, 2))
        self.assertEqual(state.phase, CHOOSE_MOVE)
        self.assertEqual(state.pending.destinations, ("Jupiter_Sinope", "Lab_Jupiter"))
        chosen = choose_destination(state, "Jupiter_Sinope")
        self.assertEqual(current_player(chosen).node_id, "Jupiter_Sinope")
        self.assertEqual(current_player(chosen).fuel, 4)
        self.assertEqual(chosen.phase, BUY)
        self.assertEqual(chosen.pending.price, 45)

    def test_a_non_body_with_an_empty_tank_still_flies(self):
        state = _seat(self.state, "ada", node_id="Dock_Solar", fuel=0)
        state = roll(state, (1, 2))
        self.assertEqual(state.phase, POST_ROLL)
        self.assertEqual(current_player(state).fuel, 0)
        self.assertNotEqual(current_player(state).node_id, "Dock_Solar")
        self.assertNotIn("stranded", _kinds(state))


class TestBonuses(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_landing_on_earth_pays_1000_and_not_the_pass(self):
        state = _seat(self.state, "ada", node_id="Space_Neptune_4")
        exact = roll(state, (2, 3))
        pulled = roll(state, (1, 5))
        for landed, label in ((exact, "exact"), (pulled, "pulled")):
            with self.subTest(label=label):
                self.assertEqual(current_player(landed).node_id, "Earth")
                self.assertEqual(current_player(landed).credits, RULES.start_credits + 1000)
                self.assertIn("landed_earth", _kinds(landed))
                self.assertNotIn("passed_earth", _kinds(landed))
                self.assertEqual(landed.phase, POST_ROLL)

    def test_passing_earth_on_the_way_to_a_station_pays_both(self):
        # Lab, then Earth, the well, the Moon, the dock, Mercury, Station I.
        state = _seat(self.state, "ada", node_id="Lab_Earth")
        state = roll(state, (1, 5))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Station_1")
        self.assertEqual(ada.fuel, RULES.start_fuel)
        self.assertEqual(ada.credits, RULES.start_credits + 500 + 450)
        self.assertIn("passed_earth", _kinds(state))
        self.assertIn("station_bonus", _kinds(state))
        self.assertEqual(state.phase, BUY)
        self.assertEqual(state.pending, BuyOffer("Station_1", 3000))

    def test_station_iv_grants_one_token_from_the_supply(self):
        state = _seat(self.state, "ada", node_id="Uranus_Oberon")
        state = roll(state, (1, 2))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Station_4")
        self.assertEqual(ada.unplaced_stations, RULES.start_stations + 1)
        self.assertEqual(state.station_supply, self.state.station_supply - 1)
        self.assertEqual(state.phase, BUY)
        self.assertEqual(state.pending, BuyOffer("Station_4", 3500))

    def test_station_iv_skips_the_grant_when_the_supply_is_empty(self):
        state = _seat(self.state, "ada", node_id="Uranus_Oberon")
        state = replace(state, station_supply=0)
        state = roll(state, (1, 2))
        self.assertEqual(current_player(state).node_id, "Station_4")
        self.assertEqual(current_player(state).unplaced_stations, RULES.start_stations)
        self.assertEqual(state.station_supply, 0)
        self.assertIn("station_unavailable", _kinds(state))
        self.assertEqual(state.phase, BUY)


class TestStationDeeds(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_unowned_station_offers_a_buy_after_the_bonus(self):
        state = roll(self.state, (2, 3))
        self.assertEqual(state.phase, BUY)
        self.assertEqual(state.pending, BuyOffer("Station_1", 3000))

    def test_buy_station_deed(self):
        state = _seat(self.state, "ada", credits=5000)
        state = roll(state, (2, 3))
        bought = buy_deed(state)
        self.assertEqual(current_player(bought).credits, 5000 + 450 - 3000)
        self.assertEqual(bought.phase, POST_ROLL)
        self.assertEqual(bought.deeds["Station_1"].owner_id, "ada")

    def test_owner_collects_the_station_bonus(self):
        state = _own(self.state, "Station_1", "ada")
        state = roll(state, (2, 3))
        self.assertEqual(current_player(state).credits, RULES.start_credits + 450)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertNotIn("buy_offer", _kinds(state))

    def test_visitor_bonus_goes_to_station_owner(self):
        state = _own(self.state, "Station_1", "bea")
        state = _seat(state, "ada", node_id="Lab_Earth")
        state = roll(state, (1, 5))
        ada = current_player(state)
        bea = state.players[1]
        self.assertEqual(ada.credits, RULES.start_credits + 500)
        self.assertEqual(bea.credits, RULES.start_credits + 450)

    def test_station_iv_free_depot_goes_to_owner(self):
        state = _own(self.state, "Station_4", "bea")
        state = _seat(state, "ada", node_id="Uranus_Oberon")
        supply = state.station_supply
        state = roll(state, (1, 2))
        ada = current_player(state)
        bea = state.players[1]
        self.assertEqual(ada.unplaced_stations, RULES.start_stations)
        self.assertEqual(bea.unplaced_stations, RULES.start_stations + 1)
        self.assertEqual(state.station_supply, supply - 1)

    def test_owned_station_charges_no_rent(self):
        state = _own(self.state, "Station_1", "bea")
        state = _seat(state, "ada", node_id="Lab_Earth")
        state = roll(state, (1, 5))
        self.assertEqual(current_player(state).credits, RULES.start_credits + 500)
        self.assertNotIn("rent_paid", _kinds(state))


class TestRent(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_group_count_selects_the_tier(self):
        state = _own(self.state, "Jupiter_Io", "bea")
        self.assertEqual(rent_due(state, "Jupiter_Io", "ada"), 110)
        state = _own(state, "Jupiter_Elara", "bea")
        state = _own(state, "Jupiter_Callisto", "bea")
        self.assertEqual(rent_due(state, "Jupiter_Io", "ada"), 255)
        self.assertEqual(rent_due(state, "Jupiter_Io", "bea"), 0)
        self.assertEqual(rent_due(state, "Earth", "ada"), 0)

    def test_a_deed_without_a_rent_table_charges_nothing(self):
        state = _own(self.state, "Station_1", "bea")
        self.assertEqual(rent_due(state, "Station_1", "ada"), 0)

    def test_landing_pays_the_owner(self):
        # Earth to Mercury is four pips, not doubles, and does not pass Earth.
        state = _own(self.state, "Mercury", "bea")
        state = roll(state, (1, 3))
        self.assertEqual(current_player(state).node_id, "Mercury")
        self.assertEqual(current_player(state).credits, RULES.start_credits - 1035)
        self.assertEqual(current_player(state).fuel, RULES.start_fuel - 4)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 1035)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertIn("rent_paid", _kinds(state))

    def test_pass_bonus_is_in_hand_before_rent(self):
        # Lab to the Moon passes Earth (+500) and owes Moon's 440.
        # Ada starts with nothing, so the pass is what makes the rent payable.
        state = _seat(self.state, "ada", node_id="Lab_Earth", credits=0)
        state = _own(state, "Earth_Moon", "bea")
        state = roll(state, (1, 2))
        self.assertEqual(current_player(state).node_id, "Earth_Moon")
        self.assertEqual(current_player(state).credits, 500 - 440)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 440)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertNotIn("debt", _kinds(state))

    def test_your_own_deed_is_free(self):
        state = _own(self.state, "Mercury", "ada")
        state = roll(state, (1, 3))
        self.assertEqual(current_player(state).credits, RULES.start_credits)
        self.assertEqual(state.players[1].credits, RULES.start_credits)
        self.assertEqual(state.phase, POST_ROLL)

    def test_unpaid_rent_is_a_debt_hook(self):
        state = _own(self.state, "Mercury", "bea")
        state = _seat(state, "ada", credits=50)
        state = roll(state, (1, 3))
        self.assertEqual(state.phase, DEBT)
        self.assertEqual(current_player(state).credits, 50)
        self.assertEqual(state.players[1].credits, RULES.start_credits)
        self.assertEqual(state.pending, DebtDue("ada", "bea", 1035, "Mercury"))
        with self.assertRaises(TurnError):
            end_turn(state)

    def test_failing_to_leave_pays_rent_again_and_does_not_sell_the_deed(self):
        state = _seat(self.state, "ada", node_id="Jupiter_Ganymede", fuel=3)
        state = _own(state, "Jupiter_Ganymede", "bea")
        state = roll(state, (4, 3))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Jupiter_Ganymede")
        self.assertEqual(ada.fuel, 3)
        self.assertEqual(ada.credits, RULES.start_credits - 125)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 125)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertNotIn("buy_offer", _kinds(state))
        self.assertNotIn("station_bonus", _kinds(state))

    def test_wells_keep_the_ship_and_the_rent(self):
        state = _seat(self.state, "ada", node_id="Jupiter_Sinope", fuel=10)
        state = _own(state, "Jupiter_Sinope", "bea")
        state = roll(state, (1, 2))
        self.assertEqual(current_player(state).node_id, "Jupiter_Sinope")
        self.assertEqual(current_player(state).fuel, 10)
        self.assertEqual(current_player(state).credits, RULES.start_credits - 20)
        self.assertEqual(state.phase, POST_ROLL)

    def test_a_stay_on_an_unowned_deed_is_not_a_new_offer(self):
        state = _seat(self.state, "ada", node_id="Jupiter_Sinope", fuel=10)
        state = roll(state, (1, 2))
        self.assertEqual(state.phase, POST_ROLL)
        self.assertIsNone(state.deeds["Jupiter_Sinope"].owner_id)

    def test_a_full_orbit_back_pays_rent_again(self):
        # Ten pips from Nereid fly the whole Neptune orbit back to Nereid.
        state = _seat(self.state, "ada", node_id="Neptune_Nereid")
        state = _own(state, "Neptune_Nereid", "bea")
        state = roll(state, (4, 6))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Neptune_Nereid")
        self.assertEqual(ada.fuel, RULES.start_fuel - 10)
        self.assertEqual(ada.credits, RULES.start_credits - 190)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 190)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertIn("moved", _kinds(state))
        self.assertIn("rent_paid", _kinds(state))

    def test_a_full_orbit_back_is_rent_not_a_second_takeover_chance(self):
        # Two pellets left after the flight would qualify on a fresh landing.
        state = _seat(self.state, "ada", node_id="Neptune_Nereid", fuel=12)
        state = _own(state, "Neptune_Nereid", "bea")
        state = roll(state, (4, 6))
        self.assertEqual(state.phase, POST_ROLL)
        self.assertNotIn("takeover_offer", _kinds(state))
        self.assertIn("rent_paid", _kinds(state))

    def test_a_full_orbit_back_to_an_unowned_deed_is_not_a_new_offer(self):
        state = _seat(self.state, "ada", node_id="Neptune_Nereid")
        state = roll(state, (4, 6))
        self.assertEqual(state.phase, POST_ROLL)
        self.assertIsNone(state.deeds["Neptune_Nereid"].owner_id)
        self.assertNotIn("buy_offer", _kinds(state))


class TestBuying(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_buy_and_decline(self):
        offered = roll(self.state, (1, 3))
        self.assertEqual(offered.phase, BUY)
        self.assertEqual(offered.pending, BuyOffer("Mercury", 375))
        self.assertEqual(purchase_price(offered, "Mercury"), 375)
        bought = buy_deed(offered)
        self.assertEqual(bought.phase, POST_ROLL)
        self.assertEqual(bought.deeds["Mercury"].owner_id, "ada")
        self.assertEqual(current_player(bought).credits, RULES.start_credits - 375)
        declined = decline_buy(offered)
        self.assertEqual(declined.phase, POST_ROLL)
        self.assertIsNone(declined.deeds["Mercury"].owner_id)
        self.assertEqual(current_player(declined).credits, RULES.start_credits)

    def test_a_station_left_on_the_deed_adds_its_price(self):
        state = roll(self.state, (1, 3))
        deeds = dict(state.deeds)
        deeds["Mercury"] = DeedState(has_station=True)
        state = replace(state, deeds=deeds, pending=BuyOffer("Mercury", 375 + 500))
        self.assertEqual(purchase_price(state, "Mercury"), 875)
        bought = buy_deed(state)
        self.assertEqual(current_player(bought).credits, RULES.start_credits - 875)
        self.assertTrue(bought.deeds["Mercury"].has_station)
        self.assertEqual(bought.deeds["Mercury"].owner_id, "ada")

    def test_cannot_buy_what_you_cannot_afford(self):
        state = _seat(self.state, "ada", credits=100)
        state = roll(state, (1, 3))
        self.assertEqual(state.pending.price, 375)
        with self.assertRaises(TurnError):
            buy_deed(state)
        self.assertEqual(current_player(state).credits, 100)
        self.assertIsNone(state.deeds["Mercury"].owner_id)
        declined = decline_buy(state)
        self.assertEqual(declined.phase, POST_ROLL)


class TestHooks(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_doubles_do_not_move_or_spend_or_pay(self):
        state = _own(self.state, "Earth_Moon", "bea")
        state = roll(state, (4, 4))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Earth")
        self.assertEqual(ada.fuel, RULES.start_fuel)
        self.assertEqual(ada.credits, RULES.start_credits)
        self.assertEqual(state.players[1].credits, RULES.start_credits)
        self.assertEqual(state.phase, SOLAR_FLARE)
        self.assertIsInstance(state.pending, FlareReveal)
        self.assertEqual(state.pending.card_id, "SF_ADV_MERCURY")
        self.assertIn("flare_drawn", _kinds(state))
        self.assertEqual(state.last_roll, (4, 4))
        with self.assertRaises(TurnError):
            end_turn(state)

    def test_two_pellets_can_still_roll(self):
        # The threshold is "fewer than 2". Exactly 2 is a legal tank.
        # Doubles still do not move. A higher roll that the tank cannot pay stays.
        state = _seat(self.state, "ada", node_id="Mars", fuel=2)
        flared = roll(state, (1, 1))
        self.assertEqual(flared.phase, SOLAR_FLARE)
        self.assertEqual(current_player(flared).fuel, 2)
        stayed = roll(state, (5, 4))
        self.assertEqual(stayed.phase, POST_ROLL)
        self.assertEqual(current_player(stayed).node_id, "Mars")
        self.assertEqual(current_player(stayed).fuel, 2)
        self.assertIn("stayed", _kinds(stayed))

    def test_stranding_is_checked_before_the_roll(self):
        state = _seat(self.state, "ada", node_id="Mars", fuel=1)
        state = roll(state, (6, 6))
        ada = current_player(state)
        self.assertEqual(state.phase, STRANDED)
        self.assertEqual(state.pending, StrandedPending("ada"))
        self.assertEqual(ada.node_id, "Mars")
        self.assertEqual(ada.fuel, 1)
        self.assertEqual(ada.credits, RULES.start_credits)
        self.assertIsNone(state.last_roll)
        self.assertFalse(ada.eliminated)
        with self.assertRaises(TurnError):
            roll(state, (1, 2))

    def test_one_pellet_on_open_space_is_not_stranded(self):
        state = _seat(self.state, "ada", node_id="Dock_Solar", fuel=1)
        state = roll(state, (1, 2))
        self.assertNotEqual(state.phase, STRANDED)
        self.assertNotEqual(current_player(state).node_id, "Dock_Solar")

    def test_actions_respect_the_phase(self):
        with self.assertRaises(TurnError):
            end_turn(self.state)
        with self.assertRaises(TurnError):
            buy_deed(self.state)
        with self.assertRaises(TurnError):
            choose_destination(self.state, "Earth_Moon")
        moved = _roll_past_station_offer(self.state, (2, 3))
        with self.assertRaises(TurnError):
            roll(moved, (1, 2))


class TestTurnOrder(unittest.TestCase):
    def test_end_turn_advances_and_wraps(self):
        state = _roll_past_station_offer(new_game(("ada", "bea", "cy")), (2, 3))
        self.assertEqual(state.phase, POST_ROLL)
        state = end_turn(state)
        self.assertEqual(state.turn_index, 1)
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertIsNone(state.last_roll)
        self.assertEqual(current_player(state).id, "bea")
        state = _roll_past_station_offer(state, (2, 3))
        state = end_turn(state)
        self.assertEqual(current_player(state).id, "cy")
        state = _roll_past_station_offer(state, (2, 3))
        state = end_turn(state)
        self.assertEqual(current_player(state).id, "ada")

    def test_end_turn_skips_an_eliminated_seat(self):
        state = _seat(new_game(("ada", "bea", "cy")), "bea", eliminated=True)
        state = _roll_past_station_offer(state, (2, 3))
        state = end_turn(state)
        self.assertEqual(current_player(state).id, "cy")

    def test_one_player_left_ends_the_game(self):
        state = _seat(new_game(("ada", "bea")), "bea", eliminated=True)
        state = _roll_past_station_offer(state, (2, 3))
        state = end_turn(state)
        self.assertEqual(state.phase, GAME_OVER)
        self.assertEqual(state.log[-1].kind, "game_over")
        self.assertEqual(state.log[-1].player_id, "ada")


class TestCamping(unittest.TestCase):
    def test_ending_on_a_new_node_starts_the_camp_count(self):
        state = replace(new_game(("ada", "bea")), phase=POST_ROLL)
        state = end_turn(state)
        ada = state.players[0]
        self.assertEqual(ada.camp_node_id, "Earth")
        self.assertEqual(ada.camp_turns, 1)
        self.assertIn("turn_ended", _kinds(state))
        self.assertNotIn("camp_warning", _kinds(state))

    def test_ending_on_the_same_node_counts_up(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", node_id="Mars", camp_node_id="Mars", camp_turns=3
        )
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        ada = state.players[0]
        self.assertFalse(ada.eliminated)
        self.assertEqual(ada.camp_turns, 4)

    def test_the_camp_count_ticking_up_logs_a_warning(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", node_id="Mars", camp_node_id="Mars", camp_turns=2
        )
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        self.assertEqual(state.log[-2].kind, "camp_warning")
        self.assertEqual(state.log[-2].player_id, "ada")
        self.assertEqual(state.log[-2].node_id, "Mars")
        self.assertEqual(state.log[-2].amount, RULES.camp_turn_limit - 3)
        self.assertEqual(state.log[-1].kind, "turn_ended")

    def test_starting_a_new_camp_count_logs_no_warning(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", node_id="Venus", camp_node_id="Mars", camp_turns=4
        )
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        self.assertNotIn("camp_warning", _kinds(state))
        self.assertEqual(state.log[-1].kind, "turn_ended")

    def test_landing_elsewhere_resets_the_camp_count(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", node_id="Venus", camp_node_id="Mars", camp_turns=4
        )
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        ada = state.players[0]
        self.assertFalse(ada.eliminated)
        self.assertEqual(ada.camp_node_id, "Venus")
        self.assertEqual(ada.camp_turns, 1)

    def test_the_fifth_turn_on_one_node_eliminates_the_camper(self):
        state = _seat(
            new_game(("ada", "bea", "cy")),
            "ada",
            node_id="Mars",
            camp_node_id="Mars",
            camp_turns=4,
        )
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        ada = state.players[0]
        self.assertTrue(ada.eliminated)
        self.assertEqual(ada.node_id, "")
        self.assertEqual(state.log[-2].kind, "eliminated")
        self.assertEqual(state.log[-2].detail, "camping")
        self.assertEqual(state.log[-2].node_id, "Mars")
        self.assertEqual(state.log[-1].kind, "turn_ended")
        self.assertEqual(current_player(state).id, "bea")
        self.assertNotIn("camp_warning", _kinds(state))

    def test_camping_returns_the_holdings_to_the_syndicate(self):
        state = _seat(
            new_game(("ada", "bea", "cy")),
            "ada",
            node_id="Mars",
            camp_node_id="Mars",
            camp_turns=4,
            credits=700,
            unplaced_stations=2,
        )
        state = _own(state, "Mercury", "ada", has_station=True)
        supply = state.station_supply
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        ada = state.players[0]
        self.assertEqual(ada.credits, 0)
        self.assertEqual(ada.unplaced_stations, 0)
        self.assertIsNone(state.deeds["Mercury"].owner_id)
        self.assertTrue(state.deeds["Mercury"].has_station)
        self.assertEqual(state.station_supply, supply + 2)

    def test_the_last_camper_loses_the_game(self):
        state = _seat(
            new_game(("ada", "bea")), "ada", node_id="Mars", camp_node_id="Mars", camp_turns=4
        )
        state = replace(state, phase=POST_ROLL)
        state = end_turn(state)
        self.assertEqual(state.phase, GAME_OVER)
        self.assertEqual(state.log[-1].kind, "game_over")
        self.assertEqual(state.log[-1].player_id, "bea")


if __name__ == "__main__":
    unittest.main()
