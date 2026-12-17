import json
import unittest
from dataclasses import replace

import _paths  # noqa: F401

from state_codec import (  # noqa: E402
    state_from_document,
    state_to_document,
    state_to_public,
)
from turn import (  # noqa: E402
    DEBT,
    DebtDue,
    DeedState,
    Event,
    new_game,
    propose_trade,
    roll,
)


class TestStateCodec(unittest.TestCase):
    def test_public_state_omits_deck_order(self):
        state = new_game(("ada", "bea"))
        document = state_to_public(state)
        self.assertNotIn("deck", document)
        self.assertEqual(document["deck_count"], 39)
        self.assertEqual(document["actingPlayerId"], "ada")
        self.assertEqual(document["trade_declines"], {})

    def test_round_trip(self):
        state = new_game(("ada", "bea"))
        state = roll(state, (2, 3))
        restored = state_from_document(state_to_document(state))
        self.assertEqual(restored.phase, state.phase)
        self.assertEqual(restored.last_roll, state.last_roll)
        self.assertEqual(restored.players[0].node_id, state.players[0].node_id)
        self.assertEqual(restored.log, state.log)

    def test_move_path_survives_serialization(self):
        state = roll(new_game(("ada", "bea")), (2, 3))
        document = json.loads(json.dumps(state_to_public(state)))
        event = next(row for row in document["log"] if row["kind"] == "moved")
        self.assertEqual(
            event["path"],
            ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury", "Station_1"],
        )
        restored = state_from_document(document)
        self.assertIsInstance(restored.log[1].path, tuple)
        self.assertEqual(restored.log[1].path, tuple(event["path"]))

    def test_trade_offer_round_trip_keeps_nested_debt_and_terms(self):
        state = new_game(("ada", "bea"))
        deeds = dict(state.deeds)
        deeds["Venus"] = DeedState(owner_id="ada", has_station=True)
        debt = DebtDue("ada", "bea", 40, "Mercury")
        state = replace(state, deeds=deeds, phase=DEBT, pending=debt, trade_declines={"bea": 1})
        state = propose_trade(state, "bea", ("Venus",), 0, (), 10)
        state = replace(state, log=state.log + (
            Event(
                kind="trade_offered",
                player_id="ada",
                other_id="bea",
                terms=state.log[-1].terms,
            ),
        ))
        document = json.loads(json.dumps(state_to_document(state)))
        restored = state_from_document(document)
        self.assertEqual(restored.pending.kind, "trade_offer")
        self.assertIsInstance(restored.pending.give_deeds, tuple)
        self.assertEqual(restored.pending.give_deeds, ("Venus",))
        self.assertEqual(restored.pending.get_deeds, ())
        self.assertEqual(restored.pending.prior_pending, debt)
        self.assertEqual(restored.pending.prior_phase, DEBT)
        self.assertEqual(restored.trade_declines, {"bea": 1})
        self.assertEqual(restored.log[-1].terms["give_deeds"], ("Venus",))
        self.assertEqual(restored.log[-1].terms["get_credits"], 10)
        public = state_to_public(state)
        self.assertEqual(public["actingPlayerId"], "bea")

    def test_bankrupt_holdings_round_trip(self):
        state = new_game(("ada", "bea"))
        state = replace(state, log=state.log + (
            Event(
                kind="bankrupt",
                player_id="ada",
                other_id="bea",
                node_id="Mercury",
                amount=1035,
                holdings={"credits": 50, "deeds": ("Venus",), "stations": 1},
            ),
        ))
        document = json.loads(json.dumps(state_to_document(state)))
        event = document["log"][-1]
        self.assertEqual(event["holdings"]["deeds"], ["Venus"])
        restored = state_from_document(document)
        self.assertEqual(restored.log[-1].holdings["deeds"], ("Venus",))
        self.assertEqual(restored.log[-1].holdings["credits"], 50)
        self.assertEqual(restored.log[-1].holdings["stations"], 1)
        self.assertEqual(restored.log, state.log)

    def test_legacy_documents_without_trade_fields_still_load(self):
        document = state_to_document(new_game(("ada", "bea")))
        document.pop("trade_declines")
        for event in document["log"]:
            event.pop("terms", None)
        restored = state_from_document(document)
        self.assertEqual(restored.trade_declines, {})
        self.assertIsNone(restored.log[0].terms)
        self.assertEqual(restored.phase, "pre_roll")


if __name__ == "__main__":
    unittest.main()