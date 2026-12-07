"""Solar Flare deck is shuffled at game creation and hidden from public state."""

import unittest
from unittest.mock import patch

import _paths  # noqa: F401

from dev.memory_store import create_game, reset_memory_store
from flare import default_deck_order, shuffled_deck_order
from state_codec import state_to_public
from turn import new_game


class TestFlareDeckShuffle(unittest.TestCase):
    def test_shuffled_order_is_a_full_permutation(self):
        deck = shuffled_deck_order()
        self.assertEqual(len(deck), 36)
        self.assertEqual(set(deck), set(default_deck_order()))

    def test_uses_system_random_shuffle(self):
        fixed = tuple(default_deck_order())
        reversed_fixed = tuple(reversed(fixed))
        with patch("flare.secrets.SystemRandom.shuffle") as shuffle:
            shuffle.side_effect = lambda seq: seq.reverse()
            self.assertEqual(shuffled_deck_order(), reversed_fixed)

    def test_memory_store_shuffles_by_default(self):
        reset_memory_store()
        record, _ = create_game(":memory:", None, ("ada", "bea"))
        self.assertEqual(len(record.state.deck), 36)
        self.assertEqual(set(record.state.deck), set(default_deck_order()))

    def test_memory_store_accepts_fixed_deck(self):
        reset_memory_store()
        fixed = tuple(default_deck_order())
        record, _ = create_game(":memory:", None, ("ada", "bea"), flare_deck=fixed)
        self.assertEqual(record.state.deck, fixed)

    def test_public_state_hides_deck_order(self):
        pub = state_to_public(new_game(("ada", "bea"), flare_deck=default_deck_order()))
        self.assertNotIn("deck", pub)
        self.assertEqual(pub["deck_count"], 36)


if __name__ == "__main__":
    unittest.main()