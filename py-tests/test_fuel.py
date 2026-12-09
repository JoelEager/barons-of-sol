"""Fusion pellets, fuel stations, and the low-tank takeover.

Prices are the published columns: Earth is 25 Credits a pellet, Dock Solar's
tiers are 10/15/20/30/40, Io's third tier is 25. A ship under 2 pellets
is stranded only when this space cannot sell enough to close the gap.
"""

import unittest
from dataclasses import replace

import _paths  # noqa: F401

from board import get_board  # noqa: E402
from fuel import for_sale, takeover_eligible  # noqa: E402
from turn import (  # noqa: E402
    BUY,
    DEBT,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    STRANDED,
    TAKEOVER,
    DeedState,
    TakeoverOffer,
    TurnError,
    accept_takeover,
    buy_deed,
    buy_stations,
    current_player,
    decline_buy,
    decline_takeover,
    new_game,
    place_station,
    refuel,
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


class TestQuotes(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_earth_dock_and_a_stationed_body(self):
        self.assertEqual(for_sale(self.state.deeds, "Earth", "ada").price, 25)
        self.assertIsNone(for_sale(self.state.deeds, "Earth", "ada").payee_id)
        # Unowned dock: Syndicate, first tier.
        dock = for_sale(self.state.deeds, "Dock_Solar", "ada")
        self.assertEqual((dock.price, dock.payee_id), (10, None))
        self.assertIsNone(for_sale(self.state.deeds, "Lab_Earth", "ada"))
        self.assertIsNone(for_sale(self.state.deeds, "Station_1", "ada"))
        self.assertIsNone(for_sale(self.state.deeds, "Space_Earth_Jupiter_1", "ada"))
        self.assertIsNone(for_sale(self.state.deeds, "Mercury", "ada"))

        owned = _own(self.state, "Dock_Solar", "ada")
        self.assertEqual(for_sale(owned.deeds, "Dock_Solar", "ada").price, 0)
        visitors = _own(self.state, "Dock_Solar", "bea")
        sale = for_sale(visitors.deeds, "Dock_Solar", "ada")
        self.assertEqual((sale.price, sale.payee_id), (10, "bea"))

        stationed = _own(self.state, "Jupiter_Io", None, has_station=True)
        # owner_id None is Syndicate. _own passes None.
        syndicate = for_sale(stationed.deeds, "Jupiter_Io", "ada")
        self.assertEqual((syndicate.price, syndicate.payee_id), (15, None))

    def test_owner_group_picks_the_tier(self):
        state = _own(self.state, "Jupiter_Io", "bea", has_station=True)
        self.assertEqual(for_sale(state.deeds, "Jupiter_Io", "ada").price, 15)
        state = _own(state, "Jupiter_Elara", "bea")
        state = _own(state, "Jupiter_Callisto", "bea")
        sale = for_sale(state.deeds, "Jupiter_Io", "ada")
        self.assertEqual((sale.price, sale.payee_id), (25, "bea"))
        self.assertEqual(for_sale(state.deeds, "Jupiter_Io", "bea").price, 0)

    def test_takeover_is_a_bare_planet_or_moon_in_the_gray_band(self):
        state = _own(self.state, "Mercury", "bea")
        self.assertTrue(takeover_eligible(state.deeds, "Mercury", "ada", 11))
        self.assertTrue(takeover_eligible(state.deeds, "Mercury", "ada", 0))
        self.assertFalse(takeover_eligible(state.deeds, "Mercury", "ada", 12))
        self.assertFalse(takeover_eligible(state.deeds, "Mercury", "bea", 0))
        stationed = _own(self.state, "Mercury", "bea", has_station=True)
        self.assertFalse(takeover_eligible(stationed.deeds, "Mercury", "ada", 5))
        self.assertFalse(takeover_eligible(self.state.deeds, "Dock_Solar", "ada", 5))
        self.assertFalse(takeover_eligible(self.state.deeds, "Earth", "ada", 0))


class TestRefuel(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_earth_sells_a_partial_fill_to_the_syndicate(self):
        state = _seat(self.state, "ada", fuel=10)
        state = refuel(state, 3)
        ada = current_player(state)
        self.assertEqual(ada.fuel, 13)
        self.assertEqual(ada.credits, RULES.start_credits - 75)
        self.assertEqual(state.players[1].credits, RULES.start_credits)
        self.assertEqual(state.phase, PRE_ROLL)
        with self.assertRaises(TurnError):
            refuel(_seat(state, "ada", fuel=24), 2)
        full = refuel(_seat(state, "ada", fuel=24), 1)
        self.assertEqual(current_player(full).fuel, 25)

    def test_owner_draws_free_and_a_visitor_pays_the_tier(self):
        state = _seat(self.state, "ada", node_id="Dock_Solar")
        state = _own(state, "Dock_Solar", "ada")
        state = refuel(_seat(state, "ada", fuel=20), 4)
        self.assertEqual(current_player(state).fuel, 24)
        self.assertEqual(current_player(state).credits, RULES.start_credits)

        state = _seat(self.state, "ada", node_id="Dock_Solar", fuel=20)
        state = _own(state, "Dock_Solar", "bea")
        state = _own(state, "Dock_Jupiter", "bea")
        state = _own(state, "Dock_Uranus", "bea")
        # Three docks: Solar's third tier is 20.
        state = refuel(state, 2)
        self.assertEqual(current_player(state).fuel, 22)
        self.assertEqual(current_player(state).credits, RULES.start_credits - 40)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 40)

    def test_syndicate_sells_the_first_tier_after_a_decline(self):
        # Earth, three pips, lands on the Solar dock and is offered the deed.
        offered = roll(self.state, (1, 2))
        self.assertEqual(offered.phase, BUY)
        self.assertEqual(current_player(offered).node_id, "Dock_Solar")
        with self.assertRaises(TurnError):
            refuel(offered, 1)
        declined = decline_buy(offered)
        self.assertEqual(declined.phase, POST_ROLL)
        # The flight spent 3 pellets; two more at the Syndicate's 10.
        self.assertEqual(current_player(declined).fuel, RULES.start_fuel - 3)
        filled = refuel(declined, 2)
        self.assertEqual(current_player(filled).fuel, RULES.start_fuel - 1)
        self.assertEqual(current_player(filled).credits, RULES.start_credits - 20)
        self.assertEqual(filled.players[1].credits, RULES.start_credits)

        bought = buy_deed(offered)
        free = refuel(_seat(bought, "ada", fuel=20), 5)
        self.assertEqual(current_player(free).fuel, 25)
        self.assertEqual(current_player(free).credits, current_player(bought).credits)

    def test_a_station_on_a_body_is_what_sells_pellets(self):
        bare = _seat(self.state, "ada", node_id="Mercury")
        bare = _own(bare, "Mercury", "ada")
        with self.assertRaises(TurnError):
            refuel(bare, 1)
        placed = place_station(bare, "Mercury")
        self.assertTrue(placed.deeds["Mercury"].has_station)
        self.assertEqual(current_player(placed).unplaced_stations, RULES.start_stations - 1)
        filled = refuel(_seat(placed, "ada", fuel=10), 2)
        self.assertEqual(current_player(filled).fuel, 12)
        self.assertEqual(current_player(filled).credits, RULES.start_credits)

        visitors = _seat(self.state, "ada", node_id="Mercury", fuel=10)
        visitors = _own(visitors, "Mercury", "bea", has_station=True)
        filled = refuel(visitors, 1)
        self.assertEqual(current_player(filled).credits, RULES.start_credits - 25)
        self.assertEqual(filled.players[1].credits, RULES.start_credits + 25)

    def test_not_sold_and_not_affordable(self):
        state = _seat(self.state, "ada", node_id="Lab_Venus", credits=10, fuel=10)
        with self.assertRaises(TurnError):
            refuel(state, 1)
        poor = _seat(self.state, "ada", credits=20, fuel=10)
        with self.assertRaises(TurnError):
            refuel(poor, 1)
        self.assertEqual(current_player(poor).fuel, 10)
        with self.assertRaises(TurnError):
            refuel(self.state, 0)
        moved = roll(self.state, (2, 3))
        self.assertEqual(moved.phase, BUY)
        declined = decline_buy(moved)
        self.assertEqual(declined.phase, POST_ROLL)
        # Station I does not sell pellets, and the buy-offer phase does not either.
        with self.assertRaises(TurnError):
            refuel(declined, 1)


class TestStations(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_tokens_are_bought_only_at_a_trader_station(self):
        with self.assertRaises(TurnError):
            buy_stations(self.state, 1)
        landed = decline_buy(roll(self.state, (2, 3)))
        self.assertEqual(current_player(landed).node_id, "Station_1")
        bought = buy_stations(landed, 2)
        ada = current_player(bought)
        self.assertEqual(ada.unplaced_stations, RULES.start_stations + 2)
        self.assertEqual(ada.credits, RULES.start_credits + 450 - 1000)
        self.assertEqual(bought.station_supply, landed.station_supply - 2)
        self.assertEqual(bought.phase, POST_ROLL)

    def test_place_on_a_moon_you_own_from_anywhere(self):
        owned = buy_deed(roll(self.state, (1, 3)))
        self.assertEqual(current_player(owned).node_id, "Mercury")
        elsewhere = _seat(owned, "ada", node_id="Earth")
        placed = place_station(elsewhere, "Mercury")
        self.assertEqual(current_player(placed).node_id, "Earth")
        self.assertTrue(placed.deeds["Mercury"].has_station)
        self.assertEqual(current_player(placed).unplaced_stations, RULES.start_stations - 1)
        with self.assertRaises(TurnError):
            place_station(placed, "Mercury")
        with self.assertRaises(TurnError):
            place_station(elsewhere, "Dock_Solar")
        with self.assertRaises(TurnError):
            place_station(elsewhere, "Venus")

    def test_the_supply_and_the_tank_of_tokens_are_finite(self):
        landed = decline_buy(roll(self.state, (2, 3)))
        dry = replace(landed, station_supply=0)
        with self.assertRaises(TurnError):
            buy_stations(dry, 1)
        broke = _seat(landed, "ada", unplaced_stations=0)
        with self.assertRaises(TurnError):
            place_station(_own(broke, "Venus", "ada"), "Venus")


class TestStranding(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_a_tap_you_can_pay_blocks_the_roll_until_you_use_it(self):
        state = _seat(self.state, "ada", node_id="Earth", fuel=0, credits=50)
        with self.assertRaises(TurnError) as caught:
            roll(state, (3, 3))
        self.assertIn("refuel", str(caught.exception))
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(current_player(state).fuel, 0)
        filled = refuel(state, 2)
        self.assertEqual(current_player(filled).fuel, 2)
        self.assertEqual(current_player(filled).credits, 0)
        flared = roll(filled, (3, 3))
        self.assertEqual(flared.phase, SOLAR_FLARE)

    def test_one_pellet_short_of_the_price_is_stranded(self):
        # Two pellets at Earth cost 50. 24 Credits buy none.
        state = _seat(self.state, "ada", fuel=0, credits=24)
        state = roll(state, (1, 2))
        self.assertEqual(state.phase, STRANDED)
        self.assertEqual(current_player(state).fuel, 0)
        self.assertEqual(current_player(state).credits, 24)
        # One pellet in the tank, and exactly the price of the one still needed.
        close = _seat(self.state, "ada", fuel=1, credits=25)
        with self.assertRaises(TurnError):
            roll(close, (1, 2))
        stranded = _seat(self.state, "ada", fuel=1, credits=24)
        self.assertEqual(roll(stranded, (1, 2)).phase, STRANDED)

    def test_your_own_station_is_a_free_way_out(self):
        state = _seat(self.state, "ada", node_id="Venus", fuel=0, credits=0)
        state = _own(state, "Venus", "ada", has_station=True)
        with self.assertRaises(TurnError):
            roll(state, (1, 3))
        filled = refuel(state, 2)
        self.assertEqual(current_player(filled).credits, 0)
        self.assertEqual(current_player(filled).fuel, 2)
        moved = roll(filled, (1, 3))
        self.assertNotEqual(moved.phase, STRANDED)

    def test_a_bare_moon_with_no_credits_still_strands(self):
        state = _seat(self.state, "ada", node_id="Mars", fuel=1, credits=5000)
        self.assertEqual(roll(state, (2, 2)).phase, STRANDED)


class TestTakeover(unittest.TestCase):
    def setUp(self):
        self.state = new_game(("ada", "bea"))

    def test_eleven_on_arrival_may_buy_the_deed_from_the_owner(self):
        # Earth to Mercury spends 4. Starting at 15 lands on 11, inside the band.
        state = _seat(self.state, "ada", fuel=15)
        state = _own(state, "Mercury", "bea")
        state = roll(state, (1, 3))
        ada = current_player(state)
        self.assertEqual(ada.node_id, "Mercury")
        self.assertEqual(ada.fuel, 11)
        self.assertEqual(state.phase, TAKEOVER)
        self.assertEqual(state.pending, TakeoverOffer("Mercury", 375, "bea"))
        self.assertNotIn("rent_paid", _kinds(state))
        taken = accept_takeover(state)
        self.assertEqual(taken.phase, POST_ROLL)
        self.assertEqual(taken.deeds["Mercury"].owner_id, "ada")
        self.assertFalse(taken.deeds["Mercury"].has_station)
        self.assertEqual(current_player(taken).credits, RULES.start_credits - 375)
        self.assertEqual(taken.players[1].credits, RULES.start_credits + 375)
        placed = place_station(taken, "Mercury")
        filled = refuel(placed, 4)
        self.assertEqual(current_player(filled).fuel, 15)
        self.assertEqual(current_player(filled).credits, RULES.start_credits - 375)

    def test_twelve_on_arrival_is_rent(self):
        state = _seat(self.state, "ada", fuel=16)
        state = _own(state, "Mercury", "bea")
        state = roll(state, (1, 3))
        self.assertEqual(current_player(state).fuel, 12)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertEqual(current_player(state).credits, RULES.start_credits - 1035)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 1035)

    def test_declining_owes_the_rent(self):
        state = _seat(self.state, "ada", fuel=15, credits=100)
        state = _own(state, "Mercury", "bea")
        state = roll(state, (1, 3))
        with self.assertRaises(TurnError):
            accept_takeover(state)
        self.assertEqual(current_player(state).credits, 100)
        declined = decline_takeover(state)
        self.assertEqual(declined.phase, DEBT)
        self.assertEqual(declined.pending.amount, 1035)
        self.assertEqual(current_player(declined).credits, 100)
        self.assertEqual(declined.players[1].credits, RULES.start_credits)

    def test_a_stay_does_not_offer_the_deed_again(self):
        state = _seat(self.state, "ada", node_id="Mercury", fuel=5)
        state = _own(state, "Mercury", "bea")
        state = roll(state, (4, 3))
        self.assertEqual(state.phase, POST_ROLL)
        self.assertEqual(current_player(state).node_id, "Mercury")
        self.assertEqual(current_player(state).fuel, 5)
        self.assertEqual(state.deeds["Mercury"].owner_id, "bea")
        self.assertIn("rent_paid", _kinds(state))

    def test_a_station_already_there_is_rent_and_then_pellets(self):
        state = _seat(self.state, "ada", fuel=15)
        state = _own(state, "Mercury", "bea", has_station=True)
        state = roll(state, (1, 3))
        self.assertEqual(state.phase, POST_ROLL)
        self.assertIn("rent_paid", _kinds(state))
        filled = refuel(state, 2)
        # Mercury's only tier is 25.
        self.assertEqual(current_player(filled).credits, RULES.start_credits - 1035 - 50)
        self.assertEqual(filled.players[1].credits, RULES.start_credits + 1035 + 50)


if __name__ == "__main__":
    unittest.main()
