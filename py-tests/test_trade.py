"""Player-to-player trades: who may open, terms, counters, and the decline cap."""

import json
import unittest
from dataclasses import replace

import _paths  # noqa: F401

from action_request import apply_player_action  # noqa: E402
from game_actions import assert_can_act  # noqa: E402
from state_codec import state_to_public  # noqa: E402
from turn import (  # noqa: E402
    DEBT,
    POST_ROLL,
    PRE_ROLL,
    TRADE_OFFER,
    DebtDue,
    DeedState,
    TurnError,
    accept_trade,
    counter_trade,
    current_player,
    decline_trade,
    end_turn,
    new_game,
    propose_trade,
)
from turn.core import acting_player  # noqa: E402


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


def _credits(state, player_id):
    return next(player.credits for player in state.players if player.id == player_id)


def _offer_venus(state=None, **credits):
    state = new_game(("ada", "bea", "cy")) if state is None else state
    state = _own(state, "Venus", "ada", has_station=credits.pop("station", False))
    if "ada" in credits or "bea" in credits:
        if "ada" in credits:
            state = _seat(state, "ada", credits=credits["ada"])
        if "bea" in credits:
            state = _seat(state, "bea", credits=credits["bea"])
    return propose_trade(
        state, "bea", give_deeds=("Venus",), give_credits=0, get_deeds=(), get_credits=10,
    )


class TestProposeTrade(unittest.TestCase):
    def test_only_the_turn_owner_opens_and_only_in_three_phases(self):
        state = _own(new_game(("ada", "bea")), "Venus", "ada")
        self.assertEqual(state.phase, PRE_ROLL)
        with self.assertRaises(TurnError):
            apply_player_action(state, "bea", "propose_trade", {
                "recipient_id": "ada",
                "give_deeds": [],
                "give_credits": 10,
                "get_deeds": ["Venus"],
                "get_credits": 0,
            })
        for phase in ("choose_move", "buy", "takeover", "solar_flare", "stranded", "game_over"):
            blocked = replace(state, phase=phase)
            with self.assertRaises(TurnError):
                propose_trade(blocked, "bea", ("Venus",), 0, (), 10)
        opened = propose_trade(state, "bea", ("Venus",), 0, (), 10)
        self.assertEqual(opened.phase, TRADE_OFFER)
        self.assertEqual(opened.turn_index, state.turn_index)
        after_landing = propose_trade(replace(state, phase=POST_ROLL), "bea", ("Venus",), 0, (), 10)
        self.assertEqual(after_landing.pending.prior_phase, POST_ROLL)
        in_debt = replace(
            state,
            phase=DEBT,
            pending=DebtDue("ada", "bea", 50, "Mercury"),
        )
        offered = propose_trade(in_debt, "bea", ("Venus",), 0, (), 10)
        self.assertEqual(offered.pending.prior_phase, DEBT)
        self.assertEqual(offered.pending.prior_pending, in_debt.pending)

    def test_recipient_and_terms_must_be_tradable(self):
        state = _own(new_game(("ada", "bea", "cy")), "Venus", "ada")
        state = _own(state, "Mercury", "bea")
        with self.assertRaises(TurnError):
            propose_trade(state, "ada", ("Venus",), 0, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "missing", ("Venus",), 0, (), 10)
        eliminated = _seat(state, "cy", eliminated=True)
        with self.assertRaises(TurnError):
            propose_trade(eliminated, "cy", ("Venus",), 0, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", (), 0, (), 0)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", (), 10, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Venus", "Venus"), 0, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Venus",), 0, ("Venus",), 0)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Mercury",), 0, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Earth",), 0, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Venus",), True, (), 10)
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Venus",), -1, (), 10)
        broke = _seat(state, "ada", credits=0)
        with self.assertRaises(TurnError):
            propose_trade(broke, "bea", (), 1, ("Mercury",), 0)
        poor = _seat(state, "bea", credits=0)
        with self.assertRaises(TurnError):
            propose_trade(poor, "bea", ("Venus",), 0, (), 1)
        station = _own(new_game(("ada", "bea")), "Station_1", "ada")
        opened = propose_trade(station, "bea", ("Station_1",), 0, (), 10)
        self.assertEqual(opened.pending.give_deeds, ("Station_1",))

    def test_accept_swaps_deeds_and_keeps_a_placed_depot(self):
        state = _offer_venus(station=True, ada=400, bea=80)
        self.assertEqual(state.turn_index, 0)
        done = accept_trade(state)
        self.assertEqual(done.phase, PRE_ROLL)
        self.assertIsNone(done.pending)
        self.assertEqual(done.turn_index, 0)
        self.assertEqual(done.deeds["Venus"].owner_id, "bea")
        self.assertTrue(done.deeds["Venus"].has_station)
        self.assertEqual(_credits(done, "ada"), 410)
        self.assertEqual(_credits(done, "bea"), 70)
        self.assertEqual(done.log[-1].kind, "trade_completed")
        self.assertEqual(done.trade_declines, {})

    def test_accept_revalidation_failure_leaves_the_negotiation_open(self):
        state = _offer_venus()
        stolen = _own(state, "Venus", "cy")
        with self.assertRaises(TurnError):
            accept_trade(stolen)
        self.assertEqual(stolen.phase, TRADE_OFFER)
        self.assertEqual(stolen.pending.give_deeds, ("Venus",))
        self.assertEqual(stolen.deeds["Venus"].owner_id, "cy")


class TestCounterAndDecline(unittest.TestCase):
    def test_counter_replaces_terms_and_a_third_is_rejected(self):
        state = _offer_venus()
        self.assertEqual(state.pending.acting_id, "bea")
        once = counter_trade(state, ("Venus",), 0, (), 25)
        self.assertEqual(once.phase, TRADE_OFFER)
        self.assertEqual(once.pending.acting_id, "ada")
        self.assertEqual(once.pending.counters_used, 1)
        self.assertEqual(once.pending.get_credits, 25)
        self.assertEqual(once.pending.give_deeds, ("Venus",))
        self.assertFalse(once.pending.ai_countered)
        self.assertEqual(once.log[-1].kind, "trade_countered")
        self.assertEqual(once.log[-1].detail, "1")
        self.assertEqual(once.log[-1].player_id, "bea")
        twice = counter_trade(once, ("Venus",), 5, (), 25)
        self.assertEqual(twice.pending.acting_id, "bea")
        self.assertEqual(twice.pending.counters_used, 2)
        self.assertEqual(twice.pending.give_credits, 5)
        with self.assertRaises(TurnError):
            counter_trade(twice, ("Venus",), 0, (), 30)
        self.assertEqual(twice.pending.counters_used, 2)

    def test_decline_restores_phase_and_debt_settles_or_stays(self):
        state = _offer_venus()
        declined = decline_trade(state)
        self.assertEqual(declined.phase, PRE_ROLL)
        self.assertIsNone(declined.pending)
        self.assertEqual(declined.turn_index, 0)
        self.assertEqual(declined.deeds["Venus"].owner_id, "ada")
        self.assertEqual(declined.trade_declines, {"bea": 1})
        self.assertEqual(declined.log[-1].kind, "trade_declined")
        self.assertEqual(declined.log[-1].player_id, "bea")

        debt = DebtDue("ada", "bea", 500, "Mercury")
        short = _seat(_own(new_game(("ada", "bea")), "Venus", "ada"), "ada", credits=100)
        short = replace(short, phase=DEBT, pending=debt)
        still_due = decline_trade(propose_trade(short, "bea", ("Venus",), 0, (), 10))
        self.assertEqual(still_due.phase, DEBT)
        self.assertEqual(still_due.pending, debt)
        self.assertEqual(_credits(still_due, "ada"), 100)

        covered = _seat(short, "ada", credits=800)
        settled = decline_trade(propose_trade(covered, "bea", ("Venus",), 0, (), 10))
        self.assertEqual(settled.phase, POST_ROLL)
        self.assertIsNone(settled.pending)
        self.assertEqual(_credits(settled, "ada"), 300)
        self.assertEqual(_credits(settled, "bea"), 2000 + 500)

        paid_by_trade = propose_trade(
            _seat(short, "bea", credits=2000), "bea", ("Venus",), 0, (), 500,
        )
        cleared = accept_trade(paid_by_trade)
        self.assertEqual(cleared.phase, POST_ROLL)
        self.assertEqual(cleared.deeds["Venus"].owner_id, "bea")
        self.assertEqual(_credits(cleared, "ada"), 100)
        self.assertEqual(cleared.turn_index, 0)

        unpaid = propose_trade(short, "bea", ("Venus",), 0, (), 50)
        still = accept_trade(unpaid)
        self.assertEqual(still.phase, DEBT)
        self.assertEqual(still.pending, debt)
        self.assertEqual(_credits(still, "ada"), 150)


class TestDeclineCap(unittest.TestCase):
    def test_two_declines_block_a_third_with_that_recipient_only(self):
        state = _own(new_game(("ada", "bea", "cy")), "Venus", "ada")
        for _ in range(2):
            state = decline_trade(propose_trade(state, "bea", ("Venus",), 0, (), 10))
        self.assertEqual(state.trade_declines, {"bea": 2})
        with self.assertRaises(TurnError):
            propose_trade(state, "bea", ("Venus",), 0, (), 10)
        other = propose_trade(state, "cy", ("Venus",), 0, (), 10)
        self.assertEqual(other.pending.partner_id, "cy")

    def test_accepted_trades_do_not_count_and_the_cap_resets_on_turn_pass(self):
        state = _own(new_game(("ada", "bea")), "Venus", "ada")
        state = _own(state, "Mercury", "ada")
        state = _own(state, "Mars", "ada")
        for node_id in ("Venus", "Mercury", "Mars"):
            state = accept_trade(propose_trade(state, "bea", (node_id,), 0, (), 1))
            self.assertEqual(state.phase, PRE_ROLL)
        self.assertEqual(state.trade_declines, {})
        self.assertEqual(state.deeds["Mars"].owner_id, "bea")

        capped = _own(new_game(("ada", "bea")), "Venus", "ada")
        for _ in range(2):
            capped = decline_trade(propose_trade(capped, "bea", ("Venus",), 0, (), 10))
        passed = end_turn(replace(capped, phase=POST_ROLL))
        self.assertEqual(passed.trade_declines, {})
        self.assertNotEqual(current_player(passed).id, "ada")


class TestActingPlayer(unittest.TestCase):
    def test_partner_acts_off_turn_and_public_state_names_them(self):
        state = _offer_venus()
        self.assertEqual(current_player(state).id, "ada")
        self.assertEqual(acting_player(state).id, "bea")
        assert_can_act(state, "bea")
        with self.assertRaises(TurnError):
            assert_can_act(state, "ada")
        with self.assertRaises(TurnError):
            apply_player_action(state, "ada", "accept_trade", {})
        done = apply_player_action(state, "bea", "decline_trade", {})
        self.assertEqual(done.phase, PRE_ROLL)
        self.assertEqual(state_to_public(state)["actingPlayerId"], "bea")
        self.assertEqual(state_to_public(new_game(("ada", "bea")))["actingPlayerId"], "ada")
        public = json.loads(json.dumps(state_to_public(state)))
        self.assertEqual(public["pending"]["kind"], "trade_offer")
        self.assertEqual(public["pending"]["give_deeds"], ["Venus"])


if __name__ == "__main__":
    unittest.main()
