"""Integrity of the canonical flight map.

Census numbers (91 nodes, 48 deeds, price sum 8810) are the 1986 board.
Structural checks live in board.structural_problems so a broken edge fails
even if a census assertion is not looking at it.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from board import (  # noqa: E402
    DATA_PATH,
    Deed,
    Node,
    get_board,
    load_board,
    parse_board,
    structural_problems,
)


BRANCHES = {
    "Jupiter_Ganymede": ("Jupiter_Sinope", "Lab_Jupiter"),
    "Uranus_Ariel": ("Well_Uranus_1", "Station_4"),
    "Saturn_Hyperion": ("Well_Saturn_1", "Saturn_Titan"),
    "Space_Neptune_4": ("Well_Neptune_1", "Space_Neptune_5"),
}

# Where an orbit lane rejoins the entry lane. Everyone else has in-degree 1.
REJOINS = {"Jupiter_Io", "Uranus_Miranda", "Saturn_Mimas", "Neptune_Nereid"}

KIND_COUNTS = {
    "body": 38,
    "dock": 5,
    "lab": 6,
    "station": 9,
    "space": 17,
    "well_orbit": 14,
    "well_pull": 2,
}

GROUP_SIZES = {
    "Earth": 1,
    "Mercury": 1,
    "Venus": 1,
    "Mars": 3,
    "Jupiter": 11,
    "Saturn": 10,
    "Uranus": 6,
    "Neptune": 2,
    "Pluto": 2,
    "Labs": 6,
    "Docks": 5,
}

# Trader Station landing awards. IV hands out a fuel-station piece, not Credits.
STATION_BONUSES = {
    "Station_1": ("credits", 450),
    "Station_2": ("credits", 200),
    "Station_3": ("credits", 600),
    "Station_4": ("free_station", 1),
    "Station_5": ("credits", 400),
    "Station_6": ("credits", 250),
    "Station_7": ("credits", 350),
    "Station_8": ("credits", 500),
    "Station_9": ("credits", 300),
}


class TestCanonicalBoard(unittest.TestCase):
    def setUp(self):
        self.board = load_board()

    def test_loader_accepts_the_file_the_lambda_ships(self):
        self.assertTrue(DATA_PATH.is_file())
        self.assertEqual(structural_problems(self.board), [])
        self.assertIs(get_board(), get_board())

    def test_census(self):
        nodes = list(self.board.nodes.values())
        self.assertEqual(len(nodes), 91)
        self.assertEqual(sum(KIND_COUNTS.values()), 91)
        counts = {}
        for node in nodes:
            counts[node.kind] = counts.get(node.kind, 0) + 1
        self.assertEqual(counts, KIND_COUNTS)

        deeds = [node for node in nodes if node.deed is not None]
        self.assertEqual(len(deeds), 48)
        self.assertEqual(sum(node.deed.price for node in deeds), 8810)
        self.assertEqual(sum(1 for node in nodes if node.kind == "body" and node.deed), 37)
        self.assertIsNone(self.board.node("Earth").deed)
        self.assertTrue(self.board.node("Earth").start)
        self.assertEqual(self.board.start_id, "Earth")

    def test_groups_and_the_dione_example(self):
        self.assertEqual(set(self.board.groups), set(GROUP_SIZES))
        by_group = {}
        for node in self.board.nodes.values():
            if node.deed is None:
                continue
            by_group.setdefault(node.deed.group, []).append(node)
        for gid, size in GROUP_SIZES.items():
            members = by_group[gid]
            self.assertEqual(len(members), size, gid)
            for member in members:
                self.assertEqual(len(member.deed.rent), size, member.id)
                if gid == "Labs":
                    self.assertEqual(member.deed.fuel, ())
                else:
                    self.assertEqual(len(member.deed.fuel), size, member.id)

        dione = self.board.node("Saturn_Dione").deed
        self.assertEqual(dione.price, 150)
        self.assertEqual(dione.rent[0], 80)
        self.assertEqual(dione.rent[2], 190)
        self.assertEqual(dione.fuel[0], 15)
        self.assertEqual(dione.fuel[2], 20)

        # The component list and an earlier data file disagree here. The
        # component list says 90, and that is the value this board ships.
        tethys = self.board.node("Saturn_Tethys").deed
        self.assertEqual(tethys.fuel[-1], 90)
        self.assertEqual(len(tethys.fuel), 10)

    def test_trader_station_bonuses_and_the_1986_moon_name(self):
        for node_id, (bonus_type, amount) in STATION_BONUSES.items():
            node = self.board.node(node_id)
            self.assertEqual(node.kind, "station")
            self.assertTrue(node.name.startswith("Trader Station"), node.name)
            self.assertEqual((node.bonus.type, node.bonus.amount), (bonus_type, amount))
        self.assertEqual(self.board.node("Uranus_Puck").name, "1985 U1")
        self.assertNotIn("Portia", self.board.node("Uranus_Puck").name)

    def test_branches_rejoin_and_the_circuit(self):
        branches = {
            node.id: node.next
            for node in self.board.nodes.values()
            if len(node.next) == 2
        }
        self.assertEqual(branches, BRANCHES)
        for node_id, nxt in BRANCHES.items():
            exit_kind = self.board.node(nxt[0]).kind
            if node_id == "Jupiter_Ganymede":
                # Sinope is landable, which is why a roll of 1 is a choice.
                self.assertEqual(exit_kind, "body")
            else:
                self.assertEqual(exit_kind, "well_orbit")
            self.assertTrue(self.board.node(nxt[1]).landable)

        indegree = {node_id: 0 for node_id in self.board.nodes}
        for node in self.board.nodes.values():
            for nxt in node.next:
                indegree[nxt] += 1
        rejoins = {node_id for node_id, degree in indegree.items() if degree == 2}
        self.assertEqual(rejoins, REJOINS)
        self.assertTrue(all(degree >= 1 for degree in indegree.values()))

        # next[0] all the way around. Longer than a Solar Flare move (4 * 12),
        # so a ship that starts on Earth cannot reach Earth again in one move.
        current = self.board.start_id
        steps = 0
        while True:
            current = self.board.node(current).next[0]
            steps += 1
            if current == self.board.start_id:
                break
            if steps > len(self.board.nodes):
                self.fail("exit lane never returned to Earth")
        self.assertEqual(steps, 81)
        self.assertGreater(steps, 48)

    def test_every_node_can_reach_earth_and_earth_can_reach_it(self):
        outward = _reachable(self.board, self.board.start_id)
        self.assertEqual(outward, set(self.board.nodes))
        for node_id in self.board.nodes:
            seen = _reachable(self.board, node_id)
            self.assertIn(self.board.start_id, seen, node_id)

    def test_rules_record_the_1986_numbers_once(self):
        rules = self.board.rules
        self.assertEqual(self.board.ruleset, "1986")
        self.assertEqual(self.board.currency, "Credits")
        self.assertEqual(self.board.fuel_unit, "Fusion pellets")
        self.assertEqual(self.board.bank, "The Syndicate")
        self.assertEqual(rules.start_credits, 1995)
        self.assertEqual(rules.start_fuel, 25)
        self.assertEqual(rules.max_fuel, 25)
        self.assertEqual(rules.start_stations, 3)
        self.assertEqual(rules.total_stations, 46)
        self.assertEqual(rules.station_price, 500)
        self.assertEqual(rules.pass_earth_credits, 500)
        self.assertEqual(rules.land_earth_credits, 1000)
        self.assertEqual(rules.earth_fuel_price, 25)
        self.assertEqual(rules.min_fuel_to_depart, 2)
        self.assertEqual(rules.low_fuel_threshold, 11)
        self.assertEqual(self.board.node("Jupiter_Sinope").arrival_min_fuel, 5)
        others = [
            node.id for node in self.board.nodes.values()
            if node.arrival_min_fuel is not None and node.id != "Jupiter_Sinope"
        ]
        self.assertEqual(others, [])

    def test_file_text_has_no_trademarked_terms(self):
        text = DATA_PATH.read_text(encoding="utf-8").lower()
        for term in ("solarquest", "federon", "hydron", "red shift", "redshift", "federation", "portia"):
            self.assertNotIn(term, text, term)

    def test_broken_edge_is_reported(self):
        earth = self.board.node("Earth")
        broken = Node(
            id=earth.id,
            name=earth.name,
            kind=earth.kind,
            next=("missing",),
            start=True,
        )
        problems = structural_problems(self.board.replace(broken))
        self.assertTrue(any("missing" in problem for problem in problems), problems)

    def test_rent_table_must_match_the_group(self):
        io = self.board.node("Jupiter_Io")
        short = Node(
            id=io.id,
            name=io.name,
            kind=io.kind,
            next=io.next,
            start=io.start,
            deed=Deed(price=io.deed.price, group=io.deed.group, rent=(1,), fuel=io.deed.fuel),
        )
        problems = structural_problems(self.board.replace(short))
        self.assertTrue(any("Jupiter" in problem and "rent" in problem for problem in problems), problems)

    def test_trademarked_name_is_rejected(self):
        earth = self.board.node("Earth")
        renamed = Node(
            id=earth.id,
            name="Federation Outpost",
            kind=earth.kind,
            next=earth.next,
            start=True,
        )
        problems = structural_problems(self.board.replace(renamed))
        self.assertTrue(any("federation" in problem for problem in problems), problems)

    def test_schema_rejects_a_non_object(self):
        board, problems = parse_board(["nope"])
        self.assertIsNone(board)
        self.assertTrue(problems)


def _reachable(board, origin_id):
    seen = set()
    stack = [origin_id]
    while stack:
        current = stack.pop()
        if current in seen:
            continue
        seen.add(current)
        stack.extend(board.node(current).next)
    return seen


if __name__ == "__main__":
    unittest.main()
