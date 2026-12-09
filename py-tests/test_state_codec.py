import unittest

import _paths  # noqa: F401

from state_codec import (  # noqa: E402
    state_from_document,
    state_to_document,
    state_to_public,
)
from turn import new_game, roll  # noqa: E402


class TestStateCodec(unittest.TestCase):
    def test_public_state_omits_deck_order(self):
        state = new_game(("ada", "bea"))
        document = state_to_public(state)
        self.assertNotIn("deck", document)
        self.assertEqual(document["deck_count"], 39)

    def test_round_trip(self):
        state = new_game(("ada", "bea"))
        state = roll(state, (2, 3))
        restored = state_from_document(state_to_document(state))
        self.assertEqual(restored.phase, state.phase)
        self.assertEqual(restored.last_roll, state.last_roll)
        self.assertEqual(restored.players[0].node_id, state.players[0].node_id)
        self.assertEqual(restored.log, state.log)

    def test_legacy_flare_pick_loads_as_choose_flare_deed(self):
        # Saves written before the deed picks unified use the old kinds.
        state = new_game(("ada", "bea"))
        document = state_to_document(state)
        document["phase"] = "choose_flare_lose"
        document["pending"] = {"kind": "choose_flare_lose", "card_id": "SF_LOSE_1"}
        restored = state_from_document(document)
        self.assertEqual(restored.phase, "choose_flare_deed")
        self.assertEqual(restored.pending.card_id, "SF_LOSE_1")
        self.assertEqual(
            state_to_document(restored)["pending"]["kind"], "choose_flare_deed"
        )

    def test_move_path_survives_serialization(self):
        state = roll(new_game(("ada", "bea")), (2, 3))
        document = state_to_public(state)
        event = next(row for row in document["log"] if row["kind"] == "moved")
        self.assertEqual(
            event["path"],
            ["Earth", "Well_Earth_1", "Earth_Moon", "Dock_Solar", "Mercury", "Station_1"],
        )
        restored = state_from_document(document)
        self.assertIsInstance(restored.log[1].path, tuple)
        self.assertEqual(restored.log[1].path, tuple(event["path"]))


if __name__ == "__main__":
    unittest.main()