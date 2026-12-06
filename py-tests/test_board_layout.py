"""Flight-map layout: every node has coordinates and route edges must not cross."""
from __future__ import annotations

import itertools
import json
import math
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOARD_PATH = ROOT / "backend" / "data" / "board.json"
LAYOUT_PATH = ROOT / "frontend" / "src" / "board" / "board_layout.json"
MIN_NODE_DISTANCE = 28.0


def _edges(board: dict) -> list[tuple[str, str]]:
    seen: set[tuple[str, str]] = set()
    out: list[tuple[str, str]] = []
    for node in board["nodes"]:
        for nxt in node["next"]:
            key = tuple(sorted((node["id"], nxt)))
            if key not in seen:
                seen.add(key)
                out.append(key)
    return out


def _orient(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


class BoardLayoutTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.board = json.loads(BOARD_PATH.read_text(encoding="utf-8"))
        cls.layout = json.loads(LAYOUT_PATH.read_text(encoding="utf-8"))
        cls.pos = {n["id"]: (n["x"], n["y"]) for n in cls.layout["nodes"]}
        cls.ids = [n["id"] for n in cls.board["nodes"]]

    def test_every_board_node_has_a_position(self) -> None:
        self.assertEqual(len(self.layout["nodes"]), len(self.ids))
        self.assertEqual(set(self.pos), set(self.ids))

    def test_no_edge_crossings(self) -> None:
        edges = _edges(self.board)
        crossings: list[tuple[tuple[str, str], tuple[str, str]]] = []
        for (a, b1), (c, d) in itertools.combinations(edges, 2):
            if {a, b1} & {c, d}:
                continue
            A, B, C, D = self.pos[a], self.pos[b1], self.pos[c], self.pos[d]
            if _orient(A, B, C) * _orient(A, B, D) < 0 and _orient(C, D, A) * _orient(C, D, B) < 0:
                crossings.append(((a, b1), (c, d)))
        self.assertEqual(crossings, [], msg=str(crossings[:3]))

    def test_phoebe_clusters_with_saturn_not_mars_corridor(self) -> None:
        phoebe = self.pos["Saturn_Phoebe"]
        mars = self.pos["Mars"]
        saturn_c = (self.layout["clusters"]["Saturn"]["cx"], self.layout["clusters"]["Saturn"]["cy"])
        rx = self.layout["clusters"]["Saturn"]["rx"]
        self.assertLess(math.dist(phoebe, saturn_c), math.dist(phoebe, mars))
        self.assertLess(math.dist(phoebe, saturn_c), rx * 1.65)

    def test_nodes_stay_minimum_distance_apart(self) -> None:
        too_close: list[tuple[float, str, str]] = []
        for a, b in itertools.combinations(self.ids, 2):
            d = math.dist(self.pos[a], self.pos[b])
            if d < MIN_NODE_DISTANCE:
                too_close.append((d, a, b))
        self.assertEqual(too_close, [], msg=str(too_close[:5]))

    def test_phoebe_outside_saturn_moon_ring_and_clear_of_dock(self) -> None:
        phoebe = self.pos["Saturn_Phoebe"]
        dock = self.pos["Dock_Saturn"]
        cluster = self.layout["clusters"]["Saturn"]
        cx, cy, rx, ry = cluster["cx"], cluster["cy"], cluster["rx"], cluster["ry"]
        ellipse = ((phoebe[0] - cx) / rx) ** 2 + ((phoebe[1] - cy) / ry) ** 2
        self.assertGreater(ellipse, 1.08, "Phoebe should sit outside the moon ring ellipse")
        self.assertGreaterEqual(math.dist(phoebe, dock), MIN_NODE_DISTANCE)

    def test_gas_giant_properties_use_expanded_cluster_placement(self) -> None:
        expected_rx = {"Jupiter": 160, "Uranus": 120, "Saturn": 152.5, "Neptune": 120}
        representatives = {
            "Jupiter": "Jupiter_Io",
            "Uranus": "Uranus_Miranda",
            "Saturn": "Saturn_Mimas",
            "Neptune": "Neptune_Nereid",
        }
        for group, rx in expected_rx.items():
            cluster = self.layout["clusters"][group]
            self.assertEqual(cluster["rx"], rx)
            x, y = self.pos[representatives[group]]
            ellipse = ((x - cluster["cx"]) / cluster["rx"]) ** 2 + ((y - cluster["cy"]) / cluster["ry"]) ** 2
            self.assertAlmostEqual(ellipse, 1.0, delta=0.01)
