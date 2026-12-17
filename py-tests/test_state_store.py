import gzip
import json
import unittest

import _paths  # noqa: F401

from state_codec import state_to_document  # noqa: E402
from state_store import _marshal_item, _marshal_state, _unmarshal_item  # noqa: E402
from turn import new_game, roll  # noqa: E402


class TestStateStoreMarshalling(unittest.TestCase):
    def test_state_round_trip_gzip_binary(self):
        state = roll(new_game(("ada", "bea")), (2, 3))
        document = json.loads(json.dumps(state_to_document(state)))
        item = {
            "pk": "game-1",
            "version": 3,
            "state": _marshal_state(state),
            "tokens": {"token-a": "ada"},
            "expires_at": 1234567890,
        }
        marshalled = _marshal_item(item)
        attribute = marshalled["state"]
        self.assertIn("B", attribute)
        self.assertLess(len(attribute["B"]), len(json.dumps(document)))
        self.assertEqual(
            json.loads(gzip.decompress(attribute["B"]).decode("utf-8")), document
        )
        restored = _unmarshal_item(marshalled)
        self.assertEqual(json.loads(restored["state"]), document)

    def test_unmarshal_reads_legacy_plain_json(self):
        document = json.loads(json.dumps(state_to_document(new_game(("ada", "bea")))))
        item = _unmarshal_item({
            "pk": {"S": "game-1"},
            "version": {"N": "3"},
            "state": {"S": json.dumps(document)},
            "tokens": {"M": {"token-a": {"S": "ada"}}},
            "expires_at": {"N": "1234567890"},
        })
        self.assertEqual(json.loads(item["state"]), document)


if __name__ == "__main__":
    unittest.main()
