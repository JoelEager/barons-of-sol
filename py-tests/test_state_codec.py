import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from state_codec import state_from_document, state_to_document  # noqa: E402
from turn import new_game, roll  # noqa: E402


class TestStateCodec(unittest.TestCase):
    def test_round_trip(self):
        state = new_game(("ada", "bea"))
        state = roll(state, (2, 3))
        restored = state_from_document(state_to_document(state))
        self.assertEqual(restored.phase, state.phase)
        self.assertEqual(restored.last_roll, state.last_roll)
        self.assertEqual(restored.players[0].node_id, state.players[0].node_id)


if __name__ == "__main__":
    unittest.main()