"""The AI answers trades and never opens one.

Jupiter_Metis rents 25 alone and buys back at 50, so receiving it is worth
200 to the AI (buyback plus three times each side's 25 of group income).
Mercury rents 1035 and buys back at 375, worth 6585 the same way.
Io, Elara, and Callisto together rent 605 at three deeds.
"""

import unittest
from dataclasses import replace

import _paths  # noqa: F401

from action_request import apply_player_action  # noqa: E402
from ai_player import plan_ai_step  # noqa: E402
from ai_trade import AI_TRADE_CREDIT_CUSHION, trade_net  # noqa: E402
from game_actions import apply_action  # noqa: E402
from turn import (  # noqa: E402
    DEBT,
    DebtDue,
    DeedState,
    TurnError,
    acting_player,
    counter_trade,
    current_player,
    new_game,
    propose_trade,
)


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


def _table():
    return new_game(("ada", "bea"), ai_players=("bea",))


class TestAiTradeValue(unittest.TestCase):
    def test_stations_are_worth_buyback_and_same_group_deeds_share_one_margin(self):
        bare = _own(_table(), "Station_1", "ada")
        self.assertEqual(
            trade_net(bare, "bea", "ada", (), ("Station_1",), 0, 0),
            3000,
        )
        placed = _own(bare, "Station_1", "ada", has_station=True)
        self.assertEqual(
            trade_net(placed, "bea", "ada", (), ("Station_1",), 0, 0),
            3500,
        )
        moons = ("Jupiter_Io", "Jupiter_Elara", "Jupiter_Callisto")
        held = _table()
        for node_id in moons:
            held = _own(held, node_id, "bea")
        # 230 + 65 + 260 buyback, plus 3 × (605 lost + 605 gained).
        self.assertEqual(trade_net(held, "bea", "ada", moons, (), 0, 0), -4185)

    def test_the_ai_charges_a_premium_to_part_with_a_trader_station(self):
        state = _seat(_own(_table(), "Station_1", "bea"), "ada", credits=5000)
        self.assertEqual(
            trade_net(state, "bea", "ada", ("Station_1",), (), 0, 0),
            -3900,
        )
        placed = _own(state, "Station_1", "bea", has_station=True)
        self.assertEqual(
            trade_net(placed, "bea", "ada", ("Station_1",), (), 0, 0),
            -4550,
        )
        priced = propose_trade(state, "bea", (), 3900, ("Station_1",), 0)
        self.assertEqual(plan_ai_step(priced), ("accept_trade", {}))
        short = propose_trade(state, "bea", (), 3850, ("Station_1",), 0)
        self.assertEqual(
            plan_ai_step(short),
            ("counter_trade", {
                "give_deeds": [],
                "give_credits": 3900,
                "get_deeds": ["Station_1"],
                "get_credits": 0,
            }),
        )

    def test_ai_accepts_declines_for_cushion_and_counters_once(self):
        owned = _own(_table(), "Mercury", "ada")
        acceptable = propose_trade(owned, "bea", ("Mercury",), 0, (), 500)
        self.assertEqual(acting_player(acceptable).id, "bea")
        self.assertEqual(current_player(acceptable).id, "ada")
        self.assertEqual(plan_ai_step(acceptable), ("accept_trade", {}))

        rich = propose_trade(owned, "bea", ("Mercury",), 0, (), 1200)
        self.assertGreaterEqual(_seat_credits(rich, "bea") - 1200, 0)
        self.assertLess(_seat_credits(rich, "bea") - 1200, AI_TRADE_CREDIT_CUSHION)
        self.assertEqual(plan_ai_step(rich), ("decline_trade", {}))

        metis = _own(_table(), "Jupiter_Metis", "ada")
        # Worth 200. Priced at 250 or 201, the counter reprices it at 200.
        for ask in (250, 201):
            priced = propose_trade(metis, "bea", ("Jupiter_Metis",), 0, (), ask)
            self.assertEqual(
                plan_ai_step(priced),
                ("counter_trade", {
                    "give_deeds": ["Jupiter_Metis"],
                    "give_credits": 0,
                    "get_deeds": [],
                    "get_credits": 200,
                }),
            )

    def test_a_poor_ai_still_deals_when_its_credits_grow(self):
        state = _seat(_own(_table(), "Jupiter_Metis", "bea"), "bea", credits=35)
        # Worth 200, priced at 250. Under the cushion after, but richer than before.
        offered = propose_trade(state, "bea", (), 250, ("Jupiter_Metis",), 0)
        self.assertEqual(plan_ai_step(offered), ("accept_trade", {}))

        # Priced at 100, the counter asks up to the 200 the deed is worth.
        short = propose_trade(state, "bea", (), 100, ("Jupiter_Metis",), 0)
        self.assertEqual(
            plan_ai_step(short),
            ("counter_trade", {
                "give_deeds": [],
                "give_credits": 200,
                "get_deeds": ["Jupiter_Metis"],
                "get_credits": 0,
            }),
        )

        # A deed swap that moves no Credits still breaks the cushion.
        swap = propose_trade(
            _own(state, "Mercury", "ada"),
            "bea",
            ("Mercury",),
            0,
            ("Jupiter_Metis",),
            0,
        )
        self.assertEqual(plan_ai_step(swap), ("decline_trade", {}))

    def test_the_counter_ignores_the_credits_on_the_table(self):
        state = _own(_table(), "Jupiter_Metis", "bea")
        # AI gives Metis (worth 200) and 30 credits, and receives 10. The
        # counter drops both legs and just reprices the deed at 200.
        offered = propose_trade(state, "bea", (), 10, ("Jupiter_Metis",), 30)
        self.assertEqual(
            plan_ai_step(offered),
            ("counter_trade", {
                "give_deeds": [],
                "give_credits": 200,
                "get_deeds": ["Jupiter_Metis"],
                "get_credits": 0,
            }),
        )

    def test_infeasible_counter_declines(self):
        state = _own(_table(), "Station_1", "bea")
        offered = propose_trade(state, "bea", (), 100, ("Station_1",), 0)
        self.assertEqual(plan_ai_step(offered), ("decline_trade", {}))

    def test_a_human_counter_is_accepted_only_when_the_new_net_is_positive(self):
        state = propose_trade(
            _own(_table(), "Jupiter_Metis", "ada"),
            "bea",
            ("Jupiter_Metis",),
            0,
            (),
            250,
        )
        action, args = plan_ai_step(state)
        countered = apply_action(state, action, args)
        self.assertTrue(countered.pending.ai_countered)
        self.assertEqual(countered.pending.acting_id, "ada")
        self.assertIsNone(plan_ai_step(countered))

        better = counter_trade(countered, ("Jupiter_Metis",), 0, (), 100)
        self.assertEqual(plan_ai_step(better), ("accept_trade", {}))
        worse = counter_trade(countered, ("Jupiter_Metis",), 0, (), 400)
        self.assertEqual(plan_ai_step(worse), ("decline_trade", {}))

    def test_the_ai_never_opens_and_answers_inside_the_same_request(self):
        state = _table()
        self.assertNotEqual(plan_ai_step(replace(state, turn_index=1))[0], "propose_trade")
        indebted = _own(state, "Mercury", "bea")
        indebted = replace(
            indebted,
            turn_index=1,
            phase=DEBT,
            pending=DebtDue("bea", "ada", 9000, "Venus"),
        )
        self.assertEqual(plan_ai_step(indebted)[0], "sell_tokens")
        self.assertNotEqual(plan_ai_step(indebted)[0], "propose_trade")

        offered = _own(state, "Mercury", "ada")
        resolved = apply_player_action(offered, "ada", "propose_trade", {
            "recipient_id": "bea",
            "give_deeds": ["Mercury"],
            "give_credits": 0,
            "get_deeds": [],
            "get_credits": 500,
        })
        self.assertEqual(resolved.phase, "pre_roll")
        self.assertEqual(resolved.deeds["Mercury"].owner_id, "bea")
        self.assertTrue(any(
            event.kind == "ai_action" and event.player_id == "bea" and event.detail == "accept_trade"
            for event in resolved.log
        ))
        with self.assertRaises(TurnError):
            apply_player_action(offered, "bea", "propose_trade", {
                "recipient_id": "ada",
                "give_deeds": [],
                "give_credits": 1,
                "get_deeds": ["Mercury"],
                "get_credits": 0,
            })


def _seat_credits(state, player_id):
    return next(player.credits for player in state.players if player.id == player_id)


if __name__ == "__main__":
    unittest.main()
