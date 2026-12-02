"""Movement against the 1986 flight rule.

The destination table is the published roll check. Path tests lock the
decision that a failed exit is not flown. Fuel tests lock when pellets
are spent and when Sinope may be chosen.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from board import Node, get_board  # noqa: E402
from movement import (  # noqa: E402
    STAY_BLOCKED_BY_WELLS,
    STAY_INSUFFICIENT_FUEL,
    MovementError,
    legal_moves,
    route_passes_earth,
    shortest_path,
)

# (origin, distance, destinations in successor order). Empty means the ship stays.
VECTORS = (
    ("Earth", 2, ("Earth_Moon",)),
    ("Earth", 8, ("Jupiter_Io",)),
    ("Earth", 12, ("Jupiter_Callisto",)),
    ("Lab_Earth", 2, ("Earth",)),
    ("Lab_Earth", 3, ("Earth_Moon",)),
    ("Lab_Venus", 2, ("Venus",)),
    ("Lab_Venus", 3, ("Saturn_Phoebe",)),
    ("Venus", 2, ("Saturn_Phoebe",)),
    ("Jupiter_Metis", 2, ("Jupiter_Sinope", "Lab_Jupiter")),
    ("Jupiter_Metis", 3, ("Jupiter_Himalia",)),
    ("Jupiter_Ganymede", 1, ("Jupiter_Sinope", "Lab_Jupiter")),
    ("Jupiter_Ganymede", 2, ("Jupiter_Himalia",)),
    ("Jupiter_Ganymede", 5, ("Jupiter_Adrastea",)),
    ("Jupiter_Ganymede", 6, ("Station_3",)),
    ("Jupiter_Ganymede", 8, ("Uranus_Miranda",)),
    ("Jupiter_Sinope", 3, ()),
    ("Jupiter_Sinope", 5, ("Station_3",)),
    ("Uranus_Ariel", 2, ("Uranus_Titania",)),
    ("Uranus_Ariel", 3, ("Uranus_Miranda",)),
    ("Uranus_Ariel", 4, ("Pluto",)),
    ("Saturn_Hyperion", 4, ("Dock_Saturn",)),
    ("Saturn_Hyperion", 5, ("Station_8",)),
    ("Saturn_Hyperion", 6, ("Space_Saturn_Neptune_1",)),
    ("Space_Neptune_4", 2, ("Neptune_Nereid",)),
    ("Space_Neptune_4", 3, ("Space_Neptune_1",)),
    ("Space_Neptune_4", 4, ("Lab_Earth",)),
    ("Space_Neptune_4", 5, ("Earth",)),
    ("Jupiter_Adrastea", 2, ("Dock_Jupiter",)),
    ("Neptune_Triton", 12, ("Station_1",)),
)


class TestSpecVectors(unittest.TestCase):
    def test_published_destinations(self):
        self.assertEqual(len(VECTORS), 29)
        for origin, distance, expected in VECTORS:
            with self.subTest(origin=origin, distance=distance):
                plan = legal_moves(origin, distance)
                self.assertEqual(plan.destinations, expected)
                self.assertEqual(plan.stayed, not expected)
                if expected:
                    self.assertIsNone(plan.reason)
                else:
                    self.assertEqual(plan.reason, STAY_BLOCKED_BY_WELLS)
                    self.assertEqual(plan.fuel_cost, 0)

    def test_failed_exit_is_not_part_of_the_path(self):
        cases = {
            ("Jupiter_Ganymede", 2): (
                "Jupiter_Ganymede", "Lab_Jupiter", "Jupiter_Himalia",
            ),
            ("Jupiter_Ganymede", 5): (
                "Jupiter_Ganymede", "Lab_Jupiter", "Jupiter_Himalia",
                "Jupiter_Europa", "Jupiter_Amalthea", "Jupiter_Adrastea",
            ),
            ("Jupiter_Ganymede", 6): (
                "Jupiter_Ganymede", "Jupiter_Sinope", "Well_Jupiter_1",
                "Well_Jupiter_2", "Well_Jupiter_3", "Well_Jupiter_4", "Station_3",
            ),
            ("Uranus_Ariel", 2): ("Uranus_Ariel", "Station_4", "Uranus_Titania"),
            ("Uranus_Ariel", 3): (
                "Uranus_Ariel", "Station_4", "Uranus_Titania", "Uranus_Miranda",
            ),
            ("Saturn_Hyperion", 4): (
                "Saturn_Hyperion", "Saturn_Titan", "Station_7", "Saturn_Mimas", "Dock_Saturn",
            ),
            ("Space_Neptune_4", 2): (
                "Space_Neptune_4", "Space_Neptune_5", "Neptune_Nereid",
            ),
            ("Space_Neptune_4", 3): (
                "Space_Neptune_4", "Space_Neptune_5", "Neptune_Nereid", "Space_Neptune_1",
            ),
            ("Jupiter_Sinope", 5): (
                "Jupiter_Sinope", "Well_Jupiter_1", "Well_Jupiter_2",
                "Well_Jupiter_3", "Well_Jupiter_4", "Station_3",
            ),
        }
        for (origin, distance), path in cases.items():
            with self.subTest(origin=origin, distance=distance):
                plan = legal_moves(origin, distance)
                self.assertEqual(plan.options[0].path, path)
                self.assertFalse(plan.options[0].pulled_back)

    def test_pull_wells_stop_on_the_body(self):
        earth = legal_moves("Earth", 1)
        self.assertEqual(earth.destinations, ("Earth",))
        self.assertTrue(earth.options[0].pulled_back)
        self.assertFalse(earth.options[0].passes_earth)
        self.assertTrue(earth.options[0].lands_on_earth)
        self.assertEqual(earth.fuel_cost, 1)

        venus = legal_moves("Lab_Venus", 2)
        self.assertEqual(venus.destinations, ("Venus",))
        self.assertTrue(venus.options[0].pulled_back)
        self.assertEqual(venus.options[0].path, ("Lab_Venus", "Venus"))
        self.assertEqual(venus.fuel_cost, 0)

        # Exact count lands on Earth. One pip more would have been the well,
        # so the ship is pulled back onto Earth. Both land; only the second
        # is a pull.
        exact = legal_moves("Space_Neptune_4", 5)
        pulled = legal_moves("Space_Neptune_4", 6)
        self.assertEqual(exact.destinations, ("Earth",))
        self.assertFalse(exact.options[0].pulled_back)
        self.assertTrue(exact.options[0].lands_on_earth)
        self.assertFalse(exact.options[0].passes_earth)
        self.assertEqual(pulled.destinations, ("Earth",))
        self.assertTrue(pulled.options[0].pulled_back)
        self.assertEqual(pulled.options[0].path[-1], "Earth")
        self.assertNotIn("Well_Earth_1", pulled.options[0].path)

    def test_passing_earth_uses_the_flown_path(self):
        passed = legal_moves("Lab_Earth", 3)
        self.assertEqual(passed.destinations, ("Earth_Moon",))
        self.assertTrue(passed.options[0].passes_earth)
        self.assertFalse(passed.options[0].lands_on_earth)
        self.assertEqual(
            passed.options[0].path,
            ("Lab_Earth", "Earth", "Well_Earth_1", "Earth_Moon"),
        )

        onward = legal_moves("Space_Neptune_4", 7)
        self.assertEqual(onward.destinations, ("Earth_Moon",))
        self.assertTrue(onward.options[0].passes_earth)
        self.assertIn("Earth", onward.options[0].path[1:-1])

        leaving = legal_moves("Earth", 8)
        self.assertFalse(leaving.options[0].passes_earth)
        self.assertFalse(leaving.options[0].lands_on_earth)

        triton = legal_moves("Neptune_Triton", 12)
        self.assertEqual(triton.destinations, ("Station_1",))
        self.assertTrue(triton.options[0].passes_earth)
        self.assertEqual(triton.fuel_cost, 12)
        self.assertEqual(triton.options[0].path[0], "Neptune_Triton")
        self.assertEqual(triton.options[0].path[-1], "Station_1")
        self.assertIn("Earth", triton.options[0].path)

    def test_teleport_pass_uses_the_shortest_path(self):
        self.assertTrue(route_passes_earth("Station_9", "Earth_Moon"))
        self.assertTrue(route_passes_earth("Lab_Earth", "Earth_Moon"))
        self.assertFalse(route_passes_earth("Earth", "Earth_Moon"))
        self.assertFalse(route_passes_earth("Station_9", "Earth"))
        self.assertEqual(shortest_path("Earth", "Earth"), ("Earth",))
        # The orbit lane is the short way to Himalia. The exit lane is not.
        self.assertEqual(
            shortest_path("Jupiter_Ganymede", "Jupiter_Himalia"),
            ("Jupiter_Ganymede", "Lab_Jupiter", "Jupiter_Himalia"),
        )
        self.assertFalse(route_passes_earth("Jupiter_Ganymede", "Jupiter_Himalia"))

    def test_fuel_is_one_pellet_per_pip_only_when_a_body_is_left(self):
        self.assertEqual(legal_moves("Earth", 2).fuel_cost, 2)
        self.assertEqual(legal_moves("Venus", 2).fuel_cost, 2)
        self.assertEqual(legal_moves("Jupiter_Ganymede", 1).fuel_cost, 1)
        self.assertEqual(legal_moves("Lab_Earth", 3).fuel_cost, 0)
        self.assertEqual(legal_moves("Space_Neptune_4", 4).fuel_cost, 0)
        self.assertEqual(legal_moves("Station_1", 3).fuel_cost, 0)
        self.assertEqual(legal_moves("Dock_Solar", 2).fuel_cost, 0)

        # A full tank still cannot finish on the Jupiter wells from Sinope.
        stayed = legal_moves("Jupiter_Sinope", 4, fuel=25)
        self.assertTrue(stayed.stayed)
        self.assertEqual(stayed.reason, STAY_BLOCKED_BY_WELLS)
        self.assertEqual(stayed.fuel_cost, 0)

        # The fuel gate is checked first, so a roll the tank cannot pay does
        # not get to report the wells.
        unpaid = legal_moves("Jupiter_Sinope", 4, fuel=3)
        self.assertEqual(unpaid.reason, STAY_INSUFFICIENT_FUEL)
        self.assertEqual(unpaid.fuel_cost, 0)

        paid = legal_moves("Jupiter_Sinope", 5, fuel=5)
        self.assertEqual(paid.destinations, ("Station_3",))
        self.assertEqual(paid.fuel_cost, 5)

        # Open space spends nothing even on an empty tank.
        lane = legal_moves("Space_Neptune_4", 2, fuel=0)
        self.assertEqual(lane.destinations, ("Neptune_Nereid",))
        self.assertEqual(lane.fuel_cost, 0)

    def test_sinope_requires_five_pellets_at_decision_time(self):
        # Graph only: the published choice includes Sinope.
        both = legal_moves("Jupiter_Ganymede", 1)
        self.assertEqual(both.destinations, ("Jupiter_Sinope", "Lab_Jupiter"))

        # Five pellets allows the choice. Departure then spends the one pip,
        # so the ship can arrive with fewer than five. That is intentional:
        # the gate is the tank at decision time, after any refuel the caller
        # has already folded in.
        allowed = legal_moves("Jupiter_Ganymede", 1, fuel=5)
        self.assertEqual(allowed.destinations, ("Jupiter_Sinope", "Lab_Jupiter"))
        self.assertEqual(allowed.fuel_cost, 1)
        self.assertTrue(allowed.requires_choice)

        # Four pellets cannot choose Sinope. The orbit landing remains, and
        # it is no longer a choice.
        refused = legal_moves("Jupiter_Ganymede", 1, fuel=4)
        self.assertEqual(refused.destinations, ("Lab_Jupiter",))
        self.assertFalse(refused.requires_choice)
        self.assertEqual(refused.fuel_cost, 1)

        # Same gate one step back, where the branch is not the origin.
        from_metis = legal_moves("Jupiter_Metis", 2, fuel=4)
        self.assertEqual(from_metis.destinations, ("Lab_Jupiter",))
        self.assertEqual(from_metis.options[0].path[0], "Jupiter_Metis")

        # A roll the tank cannot pay never offers the choice.
        stay = legal_moves("Jupiter_Ganymede", 6, fuel=5)
        self.assertEqual(stay.reason, STAY_INSUFFICIENT_FUEL)

    def test_a_full_lap_is_outside_a_flare_move_and_uses_the_flown_path(self):
        # 81 exit-lane steps return to Earth. Arriving there with one pip left
        # is a pull-well and lands on Earth again. Arriving with two pips left
        # (distance 83) crosses the well and lands on the Moon, so Earth was
        # an intermediate visit. The shortest Earth-to-Moon path has no such
        # visit. Play never asks: 2d6 times a Solar Flare multiplier is at
        # most 48, short of this lap.
        plan = legal_moves("Earth", 83)
        self.assertEqual(plan.destinations, ("Earth_Moon",))
        self.assertTrue(plan.options[0].passes_earth)
        self.assertFalse(plan.options[0].pulled_back)
        self.assertFalse(route_passes_earth("Earth", "Earth_Moon"))

    def test_multiplier_distance_is_just_a_longer_walk(self):
        # Sinope, eight pips: four wells, then Station III, the lane, Miranda, the dock.
        plan = legal_moves("Jupiter_Sinope", 8)
        self.assertEqual(plan.destinations, ("Dock_Uranus",))
        self.assertEqual(plan.fuel_cost, 8)
        self.assertFalse(plan.options[0].passes_earth)

    def test_results_are_deterministic_and_arguments_are_checked(self):
        self.assertEqual(legal_moves("Earth", 8), legal_moves("Earth", 8))
        with self.assertRaises(MovementError):
            legal_moves("Earth", 0)
        with self.assertRaises(MovementError):
            legal_moves("Earth", -3)
        with self.assertRaises(MovementError):
            legal_moves("Earth", True)
        with self.assertRaises(MovementError):
            legal_moves("Nowhere", 2)
        with self.assertRaises(MovementError):
            legal_moves("Earth", 2, fuel=-1)

    def test_every_roll_lands_on_a_real_edge_or_stays(self):
        board = get_board()
        for origin in board.nodes.values():
            for distance in range(1, 49):
                with self.subTest(origin=origin.id, distance=distance):
                    plan = legal_moves(origin.id, distance)
                    self.assertLessEqual(len(plan.options), 2)
                    self.assertEqual(plan.stayed, not plan.options)
                    if plan.stayed:
                        self.assertEqual(plan.fuel_cost, 0)
                        self.assertEqual(plan.reason, STAY_BLOCKED_BY_WELLS)
                        continue
                    self.assertIsNone(plan.reason)
                    self.assertEqual(
                        plan.fuel_cost,
                        distance if origin.consumes_fuel else 0,
                    )
                    for option in plan.options:
                        self.assertEqual(option.path[0], origin.id)
                        self.assertEqual(option.path[-1], option.destination_id)
                        self.assertTrue(board.node(option.destination_id).landable)
                        self.assertNotIn(board.node(option.destination_id).kind, {"well_orbit", "well_pull"})
                        for left, right in zip(option.path, option.path[1:]):
                            self.assertIn(right, board.node(left).next)
                        if option.pulled_back:
                            self.assertEqual(len(option.path), distance)
                        else:
                            self.assertEqual(len(option.path), distance + 1)
                        self.assertEqual(
                            option.passes_earth,
                            route_passes_earth(origin.id, option.destination_id),
                        )

    def test_fuel_gate_matches_the_body_rule_across_the_map(self):
        board = get_board()
        for origin in board.nodes.values():
            for distance in (1, 2, 12):
                with self.subTest(origin=origin.id, distance=distance):
                    rich = legal_moves(origin.id, distance, fuel=25)
                    broke = legal_moves(origin.id, distance, fuel=0)
                    if origin.consumes_fuel:
                        self.assertEqual(broke.reason, STAY_INSUFFICIENT_FUEL)
                        self.assertEqual(broke.fuel_cost, 0)
                        if rich.stayed:
                            self.assertEqual(rich.fuel_cost, 0)
                        else:
                            self.assertEqual(rich.fuel_cost, distance)
                    else:
                        # Departure is free. An empty tank can still lose a
                        # destination that demands pellets on arrival (Sinope).
                        self.assertEqual(broke.fuel_cost, 0)
                        self.assertEqual(rich.fuel_cost, 0)
                        for dest_id in broke.destinations:
                            self.assertIn(dest_id, rich.destinations)
                        for dest_id in rich.destinations:
                            if dest_id in broke.destinations:
                                continue
                            minimum = board.node(dest_id).arrival_min_fuel
                            self.assertIsNotNone(minimum)
                            self.assertGreater(minimum, 0)


class TestSyntheticGraph(unittest.TestCase):
    """The walk reads the graph. It does not special-case moon names."""

    def setUp(self):
        rules = get_board().rules
        nodes = [
            Node("Hub", "Hub", "body", ("ExitBody", "Around"), start=True),
            Node("ExitBody", "Exit", "body", ("Pit",), arrival_min_fuel=5),
            Node("Pit", "Pit", "well_orbit", ("Out",)),
            Node("Out", "Out", "space", ("End",)),
            Node("End", "End", "space", ("Hub",)),
            Node("Around", "Around", "space", ("Loop",)),
            Node("Loop", "Loop", "body", ("Hub",)),
            Node("Home", "Home", "body", ("Pull",)),
            Node("Pull", "Pull", "well_pull", ("Far",)),
            Node("Far", "Far", "body", ("Home",)),
        ]
        # Home is a second component; the canonical loader is not used.
        # Two start flags would throw, so only Hub starts. Home is still
        # a legal origin for the pull-well cases.
        self.board = _board(nodes, rules)

    def test_branch_fallback_and_the_arrival_gate(self):
        choice = legal_moves("Hub", 1, board=self.board)
        self.assertEqual(choice.destinations, ("ExitBody", "Around"))

        orbit = legal_moves("Hub", 2, board=self.board)
        self.assertEqual(orbit.destinations, ("Loop",))
        self.assertEqual(orbit.options[0].path, ("Hub", "Around", "Loop"))

        exited = legal_moves("Hub", 3, board=self.board)
        self.assertEqual(exited.destinations, ("Out",))
        self.assertEqual(exited.options[0].path, ("Hub", "ExitBody", "Pit", "Out"))

        gated = legal_moves("Hub", 1, fuel=4, board=self.board)
        self.assertEqual(gated.destinations, ("Around",))
        self.assertEqual(legal_moves("Hub", 1, fuel=5, board=self.board).destinations,
                         ("ExitBody", "Around"))

    def test_pull_well_on_a_board_that_is_not_the_canonical_one(self):
        pulled = legal_moves("Home", 1, board=self.board)
        self.assertEqual(pulled.destinations, ("Home",))
        self.assertTrue(pulled.options[0].pulled_back)
        self.assertEqual(pulled.fuel_cost, 1)
        self.assertEqual(legal_moves("Home", 2, board=self.board).destinations, ("Far",))


def _board(nodes, rules):
    from board import Board

    return Board(
        id="synthetic",
        ruleset="1986",
        currency="Credits",
        fuel_unit="Fusion pellets",
        bank="The Syndicate",
        groups={},
        rules=rules,
        nodes={node.id: node for node in nodes},
    )


if __name__ == "__main__":
    unittest.main()
