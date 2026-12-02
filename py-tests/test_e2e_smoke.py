"""End-to-end smoke: one API-driven game through every major phase."""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from dev.e2e_harness import ApiHarness, auto_play_once, current_id, event_kinds  # noqa: E402
from flare import default_deck_order  # noqa: E402


def _deck(*first):
    rest = [card for card in default_deck_order() if card not in first]
    return tuple(first) + tuple(rest)


def _wait_my_turn(h, game_id, version, tokens, state, player_id, dice=(2, 1)):
    guard = 0
    while current_id(state) != player_id and guard < 48:
        guard += 1
        version, state = _tick(h, game_id, version, tokens, state, dice)
    if current_id(state) != player_id:
        raise AssertionError(f"timed out waiting for {player_id}")
    return version, state


def _tick(h, game_id, version, tokens, state, dice=(2, 1)):
    plan = "end_turn" if state["phase"] == "post_roll" else "roll"
    return auto_play_once(h, game_id, version, tokens, state, dice, plan=plan)


REQUIRED = frozenset({
    "refueled",
    "bought_stations",
    "solar_flare",
    "flare_drawn",
    "rent_paid",
    "debt",
    "bankrupt",
    "eliminated",
    "game_over",
})


class TestE2ESmoke(unittest.TestCase):
    def setUp(self):
        self.h = ApiHarness()

    def tearDown(self):
        self.h.close()

    def test_full_game_through_api(self):
        h = self.h
        game_id, version, tokens, state = h.create(
            ("ada", "bea", "cy"),
            names={"ada": "Ada", "bea": "Bea", "cy": "Cy"},
            flare_deck=_deck("SF_DISC_400"),
        )
        for pid in tokens:
            self.assertEqual(h.join(game_id, pid), tokens[pid])

        seen = set()

        def bump():
            nonlocal seen
            seen |= event_kinds(state)

        # Ada: refuel at Earth, station + token, doubles → flare, buy Mercury.
        version, state = _wait_my_turn(h, game_id, version, tokens, state, "ada")
        version, state = h.action(
            game_id,
            tokens["ada"],
            version,
            "dev_place_ship",
            {"node_id": "Earth", "fuel": 24},
        )
        version, state = auto_play_once(
            h, game_id, version, tokens, state, (1, 1), plan="refuel"
        )
        bump()
        version, state = auto_play_once(h, game_id, version, tokens, state, (2, 3), plan="roll")
        bump()
        while state["phase"] not in ("post_roll", "pre_roll"):
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="roll"
            )
            bump()
        if state["phase"] == "post_roll":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="buy_stations"
            )
            bump()
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="end_turn"
            )
        version, state = _wait_my_turn(h, game_id, version, tokens, state, "ada")
        version, state = auto_play_once(h, game_id, version, tokens, state, (4, 4), plan="roll")
        bump()
        while state["phase"] == "solar_flare" and current_id(state) == "ada":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="roll"
            )
            bump()
        while state["phase"] == "post_roll" and current_id(state) == "ada":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="end_turn"
            )
        version, state = _wait_my_turn(h, game_id, version, tokens, state, "ada")
        version, state = h.action(
            game_id,
            tokens["ada"],
            version,
            "dev_grant_deed",
            {"node_id": "Mercury"},
        )
        while state["phase"] == "post_roll" and current_id(state) == "ada":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="end_turn"
            )

        # Bea pays rent on Mercury, then goes broke and bankrupts there.
        version, state = _wait_my_turn(h, game_id, version, tokens, state, "bea")
        version, state = auto_play_once(h, game_id, version, tokens, state, (1, 3), plan="roll")
        bump()
        while state["phase"] not in ("post_roll", "pre_roll"):
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="roll"
            )
            bump()
        if state["phase"] == "post_roll":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="end_turn"
            )

        version, state = _wait_my_turn(h, game_id, version, tokens, state, "bea")
        version, state = auto_play_once(h, game_id, version, tokens, state, (2, 3), plan="roll")
        bump()
        while state["phase"] not in ("post_roll", "pre_roll") and current_id(state) == "bea":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="roll"
            )
            bump()
        if state["phase"] == "post_roll" and current_id(state) == "bea":
            player_row = next(p for p in state["players"] if p["id"] == "bea")
            if player_row["node_id"].startswith("Station"):
                version, state = h.action(
                    game_id,
                    tokens["bea"],
                    version,
                    "buy_stations",
                    {"count": 3},
                )
                bump()
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="end_turn"
            )
        version, state = _wait_my_turn(h, game_id, version, tokens, state, "bea")
        version, state = h.action(
            game_id,
            tokens["bea"],
            version,
            "dev_tune_seat",
            {"node_id": "Earth", "fuel": 25, "credits": 100},
        )
        version, state = auto_play_once(h, game_id, version, tokens, state, (1, 3), plan="roll")
        bump()
        while state["phase"] == "debt":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="bankruptcy"
            )
            bump()

        self.assertIn("bankrupt", seen)

        version, state = _wait_my_turn(h, game_id, version, tokens, state, "cy")
        version, state = h.action(
            game_id,
            tokens["cy"],
            version,
            "dev_place_ship",
            {"node_id": "Mars", "fuel": 1},
        )
        version, state = auto_play_once(h, game_id, version, tokens, state, (2, 2), plan="roll")
        bump()
        while state["phase"] == "stranded":
            version, state = auto_play_once(
                h, game_id, version, tokens, state, (1, 1), plan="roll"
            )
            bump()

        seen |= event_kinds(state)
        self.assertEqual(state["phase"], "game_over")
        survivors = [p for p in state["players"] if not p["eliminated"]]
        self.assertEqual(len(survivors), 1)
        self.assertEqual(survivors[0]["id"], "ada")

        missing = REQUIRED - seen
        self.assertEqual(missing, set(), f"missing events: {missing}")


if __name__ == "__main__":
    unittest.main()