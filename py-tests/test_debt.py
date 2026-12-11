"""Debt settlement, bankruptcy, and stranding.

Mercury's rent is 1035. A fuel-station token refunds 500. Venus refunds
475, or 975 with a station still on it. Two players means the survivor
wins as soon as the other is eliminated.
"""

import unittest
from dataclasses import replace

import _paths  # noqa: F401

from board import get_board  # noqa: E402
from turn import (  # noqa: E402
    DEBT,
    GAME_OVER,
    POST_ROLL,
    PRE_ROLL,
    STRANDED,
    DebtDue,
    DeedState,
    TurnError,
    buyback_price,
    current_player,
    decline_buy,
    declare_bankruptcy,
    new_game,
    purchase_price,
    resolve_stranded,
    roll,
    sell_deed,
    sell_tokens,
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


def _mercury_debt(**ada):
    """Ada lands on Bea's Mercury and cannot pay the 1035 rent."""
    state = new_game(("ada", "bea", "cy")[:ada.pop("seats", 2)])
    state = _own(state, "Mercury", "bea")
    state = _seat(state, "ada", **ada)
    state = roll(state, (1, 3))
    assert state.phase == DEBT
    assert state.pending == DebtDue("ada", "bea", 1035, "Mercury")
    return state


class TestBuyback(unittest.TestCase):
    def test_a_deed_can_be_sold_from_anywhere(self):
        state = _own(new_game(("ada", "bea")), "Mercury", "ada")
        self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(current_player(state).node_id, "Earth")
        self.assertEqual(buyback_price(state, "Mercury"), 375)
        sold = sell_deed(state, "Mercury")
        self.assertIsNone(sold.deeds["Mercury"].owner_id)
        self.assertFalse(sold.deeds["Mercury"].has_station)
        self.assertEqual(current_player(sold).credits, RULES.start_credits + 375)
        self.assertEqual(sold.phase, PRE_ROLL)

    def test_a_station_stays_on_the_deed_and_is_paid_for(self):
        state = _own(new_game(("ada", "bea")), "Venus", "ada", has_station=True)
        self.assertEqual(buyback_price(state, "Venus"), 475 + 500)
        sold = sell_deed(state, "Venus")
        self.assertIsNone(sold.deeds["Venus"].owner_id)
        self.assertTrue(sold.deeds["Venus"].has_station)
        self.assertEqual(current_player(sold).credits, RULES.start_credits + 975)
        self.assertEqual(purchase_price(sold, "Venus"), 975)

    def test_tokens_are_sold_at_a_trader_station_and_return_to_the_supply(self):
        state = new_game(("ada", "bea"))
        with self.assertRaises(TurnError):
            sell_tokens(state, 1)
        state = decline_buy(roll(state, (2, 3)))
        self.assertEqual(current_player(state).node_id, "Station_1")
        supply = state.station_supply
        sold = sell_tokens(state, 1)
        self.assertEqual(current_player(sold).unplaced_stations, RULES.start_stations - 1)
        self.assertEqual(current_player(sold).credits, RULES.start_credits + 450 + 500)
        self.assertEqual(sold.station_supply, supply + 1)
        with self.assertRaises(TurnError):
            sell_deed(roll(new_game(("ada", "bea")), (1, 2)), "Dock_Solar")


class TestDebt(unittest.TestCase):
    def test_one_token_covers_the_rent(self):
        state = _mercury_debt(credits=535)
        self.assertEqual(current_player(state).node_id, "Mercury")
        supply = state.station_supply
        paid = sell_tokens(state, 1)
        ada = current_player(paid)
        self.assertEqual(paid.phase, POST_ROLL)
        self.assertIsNone(paid.pending)
        self.assertEqual(ada.credits, 0)
        self.assertEqual(ada.unplaced_stations, RULES.start_stations - 1)
        self.assertEqual(paid.players[1].credits, RULES.start_credits + 1035)
        self.assertEqual(paid.station_supply, supply + 1)
        self.assertIn("debt_paid", [event.kind for event in paid.log])

    def test_tokens_and_deeds_sell_in_any_order(self):
        state = _mercury_debt(credits=0, unplaced_stations=1)
        state = _own(state, "Venus", "ada", has_station=True)
        state = sell_deed(state, "Venus")
        self.assertEqual(state.phase, DEBT)
        self.assertEqual(current_player(state).credits, 975)
        self.assertIsNone(state.deeds["Venus"].owner_id)
        self.assertTrue(state.deeds["Venus"].has_station)
        state = sell_tokens(state, 1)
        self.assertEqual(state.phase, POST_ROLL)
        self.assertEqual(current_player(state).credits, 975 + 500 - 1035)
        self.assertEqual(state.players[1].credits, RULES.start_credits + 1035)

    def test_bankruptcy_gives_the_creditor_what_is_left(self):
        # 50 + 975 for Venus with its depot falls short of the 1035 rent.
        state = _mercury_debt(credits=50, unplaced_stations=0)
        state = _own(state, "Venus", "ada", has_station=True)
        done = declare_bankruptcy(state)
        self.assertEqual(done.phase, GAME_OVER)
        self.assertEqual(current_player(done).id, "bea")
        self.assertTrue(done.players[0].eliminated)
        self.assertEqual(done.players[0].node_id, "")
        self.assertEqual(done.players[0].credits, 0)
        self.assertEqual(done.players[0].unplaced_stations, 0)
        self.assertEqual(done.deeds["Venus"].owner_id, "bea")
        self.assertTrue(done.deeds["Venus"].has_station)
        # The 1035 is not paid on top of the assets she already took.
        self.assertEqual(done.players[1].credits, RULES.start_credits + 50)
        self.assertEqual(done.players[1].unplaced_stations, RULES.start_stations)
        self.assertEqual(done.log[-1].kind, "game_over")
        self.assertEqual(done.log[-1].player_id, "bea")
        bankrupt = next(event for event in done.log if event.kind == "bankrupt")
        self.assertEqual(bankrupt.amount, 1035)
        self.assertEqual(
            bankrupt.holdings,
            {"credits": 50, "deeds": ("Venus",), "stations": 0},
        )

    def test_bankruptcy_reports_unplaced_depots_in_the_holdings(self):
        # 20 credits and one unplaced depot fall short of the 1035 rent.
        state = _mercury_debt(credits=20, unplaced_stations=1)
        done = declare_bankruptcy(state)
        bankrupt = next(event for event in done.log if event.kind == "bankrupt")
        self.assertEqual(
            bankrupt.holdings,
            {"credits": 20, "deeds": (), "stations": 1},
        )
        self.assertEqual(done.players[1].credits, RULES.start_credits + 20)
        self.assertEqual(done.players[1].unplaced_stations, RULES.start_stations + 1)

    def test_bankruptcy_is_refused_while_assets_can_cover_the_debt(self):
        # 100 + 975 for Venus with its depot covers the 1035.
        state = _mercury_debt(credits=100, unplaced_stations=0)
        state = _own(state, "Venus", "ada", has_station=True)
        with self.assertRaises(TurnError):
            declare_bankruptcy(state)
        # Unplaced Fuel Depots count toward the same total.
        state = _mercury_debt(credits=0, unplaced_stations=3)
        with self.assertRaises(TurnError):
            declare_bankruptcy(state)

    def test_bankruptcy_is_refused_when_the_debt_can_be_paid(self):
        state = _mercury_debt(credits=0)
        payable = replace(
            current_player(state),
            credits=state.pending.amount,
        )
        state = replace(
            state,
            players=(payable, state.players[1]),
        )
        with self.assertRaises(TurnError):
            declare_bankruptcy(state)

    def test_a_third_seat_keeps_playing(self):
        state = _mercury_debt(credits=0, unplaced_stations=0, seats=3)
        done = declare_bankruptcy(state)
        self.assertEqual(done.phase, PRE_ROLL)
        self.assertEqual(current_player(done).id, "bea")
        self.assertTrue(done.players[0].eliminated)
        self.assertFalse(done.players[2].eliminated)


class TestStranded(unittest.TestCase):
    def test_deeds_and_cash_return_to_the_syndicate_and_the_other_player_wins(self):
        state = new_game(("ada", "bea"))
        state = _seat(state, "ada", node_id="Mars", fuel=1, credits=80, unplaced_stations=2)
        state = _own(state, "Venus", "ada", has_station=True)
        supply = state.station_supply
        stranded = roll(state, (2, 2))
        self.assertEqual(stranded.phase, STRANDED)
        self.assertEqual(stranded.players[1].credits, RULES.start_credits)
        done = resolve_stranded(stranded)
        self.assertEqual(done.phase, GAME_OVER)
        self.assertEqual(current_player(done).id, "bea")
        self.assertEqual(done.players[1].credits, RULES.start_credits)
        self.assertEqual(done.players[1].unplaced_stations, RULES.start_stations)
        self.assertTrue(done.players[0].eliminated)
        self.assertEqual(done.players[0].credits, 0)
        self.assertEqual(done.players[0].node_id, "")
        self.assertIsNone(done.deeds["Venus"].owner_id)
        self.assertTrue(done.deeds["Venus"].has_station)
        self.assertEqual(done.station_supply, supply + 2)

    def test_a_third_seat_takes_the_next_turn(self):
        state = new_game(("ada", "bea", "cy"))
        state = _seat(state, "ada", node_id="Mars", fuel=0)
        done = resolve_stranded(roll(state, (1, 2)))
        self.assertEqual(done.phase, PRE_ROLL)
        self.assertEqual(current_player(done).id, "bea")
        self.assertFalse(done.players[2].eliminated)

    def test_resolve_is_only_for_a_stranded_ship(self):
        with self.assertRaises(TurnError):
            resolve_stranded(new_game(("ada", "bea")))


if __name__ == "__main__":
    unittest.main()
