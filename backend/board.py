"""The flight map shared by the Lambda and the Svelte app.

`data/board.json` is the only copy of the board. This module loads it into
plain objects and checks that the graph and the deed tables are usable.
The front end imports that same file; its types live in
`frontend/src/game/board.ts`.

There is one rule set, the 1986 printing. Numbers that later turn
resolution will need (starting Credits, Earth bonuses, pellet prices)
sit in the file so they are not hardcoded twice. This module does not
branch on them. Buy-back is allowed anywhere and Solar Flare chains are
not capped; those owner decisions are intentionally not fields here.
"""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent / "data" / "board.json"

KINDS = frozenset({
    "body", "dock", "lab", "station", "space", "well_orbit", "well_pull",
})
WELL_KINDS = frozenset({"well_orbit", "well_pull"})
BONUS_TYPES = frozenset({"credits", "free_station"})
PROPERTY_KINDS = frozenset({"body", "dock", "lab"})

# Trademarked wording from the board game this map is drawn from.
# User-facing data must not carry these through.
FORBIDDEN_TERMS = (
    "solarquest",
    "federon",
    "hydron",
    "red shift",
    "redshift",
    "federation",
)

_TOP_KEYS = frozenset({
    "id", "ruleset", "currency", "fuelUnit", "bank", "groups", "rules", "nodes",
})
_NODE_REQUIRED = frozenset({"id", "name", "kind", "next", "start"})
_NODE_OPTIONAL = frozenset({"deed", "bonus", "arrivalMinFuel"})
_DEED_KEYS = frozenset({"price", "group", "rent", "fuel"})
_BONUS_KEYS = frozenset({"type", "amount"})
_GROUP_KEYS = frozenset({"name", "color"})

# JSON key, attribute on Rules, inclusive minimum.
_RULE_FIELDS = (
    ("startCredits", "start_credits", 0),
    ("startFuel", "start_fuel", 0),
    ("maxFuel", "max_fuel", 1),
    ("startStations", "start_stations", 0),
    ("totalStations", "total_stations", 0),
    ("stationPrice", "station_price", 0),
    ("passEarthCredits", "pass_earth_credits", 0),
    ("landEarthCredits", "land_earth_credits", 0),
    ("earthFuelPrice", "earth_fuel_price", 0),
    ("minFuelToDepart", "min_fuel_to_depart", 0),
    ("lowFuelThreshold", "low_fuel_threshold", 0),
)


class BoardError(Exception):
    """The board document failed an integrity check."""

    def __init__(self, problems):
        self.problems = list(problems)
        super().__init__("\n".join(self.problems))


@dataclass(frozen=True)
class Deed:
    price: int
    group: str
    rent: tuple
    fuel: tuple


@dataclass(frozen=True)
class Bonus:
    """Landing award on a Trader Station. `credits` or one `free_station`."""

    type: str
    amount: int


@dataclass(frozen=True)
class Node:
    id: str
    name: str
    kind: str
    next: tuple
    start: bool = False
    deed: Deed | None = None
    bonus: Bonus | None = None
    arrival_min_fuel: int | None = None

    @property
    def landable(self):
        """A ship may end a move here. Gravity wells never qualify."""
        return self.kind not in WELL_KINDS

    @property
    def consumes_fuel(self):
        """Leaving a planet, moon, or Earth spends one Fusion pellet per pip."""
        return self.kind == "body"


@dataclass(frozen=True)
class Group:
    id: str
    name: str
    color: str


@dataclass(frozen=True)
class Rules:
    """1986 constants recorded for later turn resolution.

    Movement does not read this object. The turn loop and the fuel prices
    do: Earth bonuses, `earth_fuel_price`, `station_price`, `max_fuel`,
    `min_fuel_to_depart`, and `low_fuel_threshold`. A body under the
    departure minimum is stranded only when the space cannot sell enough
    pellets to close the gap. The operational Sinope gate is
    `Node.arrival_min_fuel`. Disposing of a stranded player's assets is a
    later step.
    """

    start_credits: int
    start_fuel: int
    max_fuel: int
    start_stations: int
    total_stations: int
    station_price: int
    pass_earth_credits: int
    land_earth_credits: int
    earth_fuel_price: int
    min_fuel_to_depart: int
    low_fuel_threshold: int


@dataclass(frozen=True)
class Board:
    id: str
    ruleset: str
    currency: str
    fuel_unit: str
    bank: str
    groups: dict
    rules: Rules
    nodes: dict

    def node(self, node_id):
        try:
            return self.nodes[node_id]
        except KeyError:
            raise KeyError(f"unknown board node {node_id!r}") from None

    @property
    def start_id(self):
        starts = [node.id for node in self.nodes.values() if node.start]
        if len(starts) != 1:
            raise BoardError([f"expected one start node, found {len(starts)}"])
        return starts[0]

    def replace(self, *nodes):
        """Copy of this board with the given nodes swapped in by id."""
        updated = dict(self.nodes)
        for node in nodes:
            updated[node.id] = node
        return Board(
            id=self.id,
            ruleset=self.ruleset,
            currency=self.currency,
            fuel_unit=self.fuel_unit,
            bank=self.bank,
            groups=self.groups,
            rules=self.rules,
            nodes=updated,
        )


def load_board(path=None):
    """Load and validate a board document. The default path ships in the Lambda zip."""
    path = DATA_PATH if path is None else Path(path)
    with path.open(encoding="utf-8") as handle:
        data = json.load(handle)
    board, problems = parse_board(data)
    if board is None or problems:
        raise BoardError(problems or ["board could not be read"])
    return board


@lru_cache(maxsize=1)
def get_board():
    """Process-wide canonical board. Movement uses this when no board is passed."""
    return load_board()


def parse_board(data):
    """Return `(board, problems)`. `board` is None when the document cannot be built.

    Structural problems (broken edges, deed tables that do not match their
    group) are included only once a board object could be built.
    """
    problems = []
    board = _build(data, problems)
    if board is not None:
        problems.extend(structural_problems(board))
    return board, problems


def structural_problems(board):
    """Graph and deed-table problems on an already built board. Empty means usable."""
    problems = []
    nodes = board.nodes

    for node in nodes.values():
        if node.kind not in KINDS:
            problems.append(f"{node.id} has unknown kind {node.kind!r}")
        if not node.next:
            problems.append(f"{node.id} has no outgoing edge")
        elif len(node.next) > 2:
            problems.append(f"{node.id} has {len(node.next)} successors; the maximum is 2")
        elif len(set(node.next)) != len(node.next):
            problems.append(f"{node.id} lists the same successor twice")
        for nxt in node.next:
            if nxt not in nodes:
                problems.append(f"{node.id} points at unknown node {nxt!r}")
        if node.kind == "station" and node.bonus is None:
            problems.append(f"{node.id} is a trader station without a landing bonus")
        if node.kind != "station" and node.bonus is not None:
            problems.append(f"{node.id} has a landing bonus but is not a trader station")
        if node.bonus is not None:
            if node.bonus.type not in BONUS_TYPES:
                problems.append(f"{node.id} has unknown bonus {node.bonus.type!r}")
            if node.bonus.amount <= 0:
                problems.append(f"{node.id} bonus amount must be positive")
        if node.deed is not None and node.kind not in PROPERTY_KINDS:
            problems.append(f"{node.id} carries a deed but is a {node.kind}")
        if node.deed is not None and node.deed.group not in board.groups:
            problems.append(f"{node.id} deed group {node.deed.group!r} is not defined")
        if node.arrival_min_fuel is not None:
            if not node.landable:
                problems.append(f"{node.id} sets an arrival fuel gate but cannot be landed on")
            if node.arrival_min_fuel < 1:
                problems.append(f"{node.id} arrival fuel gate must be at least 1")

    starts = [node for node in nodes.values() if node.start]
    if len(starts) != 1:
        problems.append(f"expected one start node, found {len(starts)}")
    else:
        start = starts[0]
        if not start.landable:
            problems.append(f"start node {start.id} is not landable")
        reached = _reachable(board, start.id)
        missing = [node.id for node in nodes.values() if node.id not in reached]
        if missing:
            problems.append("not reachable from start: " + ", ".join(missing))

    problems.extend(_deed_table_problems(board))
    problems.extend(_term_problems(board))
    return problems


def _build(data, problems):
    if not isinstance(data, dict):
        problems.append("board document must be an object")
        return None
    _exact_keys(data, _TOP_KEYS, "board", problems)
    for key in ("id", "ruleset", "currency", "fuelUnit", "bank"):
        if key in data and (not isinstance(data[key], str) or not data[key].strip()):
            problems.append(f"board.{key} must be a non-empty string")

    groups = _build_groups(data.get("groups"), problems)
    rules = _build_rules(data.get("rules"), problems)
    nodes = _build_nodes(data.get("nodes"), problems)
    if groups is None or rules is None or nodes is None:
        return None
    return Board(
        id=data.get("id") if isinstance(data.get("id"), str) else "",
        ruleset=data.get("ruleset") if isinstance(data.get("ruleset"), str) else "",
        currency=data.get("currency") if isinstance(data.get("currency"), str) else "",
        fuel_unit=data.get("fuelUnit") if isinstance(data.get("fuelUnit"), str) else "",
        bank=data.get("bank") if isinstance(data.get("bank"), str) else "",
        groups=groups,
        rules=rules,
        nodes=nodes,
    )


def _build_groups(raw, problems):
    if not isinstance(raw, dict) or not raw:
        problems.append("board.groups must be a non-empty object")
        return None
    groups = {}
    for gid, body in raw.items():
        label = f"group {gid}"
        if not isinstance(gid, str) or not gid:
            problems.append("group ids must be non-empty strings")
            continue
        if not isinstance(body, dict):
            problems.append(f"{label} must be an object")
            continue
        _exact_keys(body, _GROUP_KEYS, label, problems)
        name = body.get("name")
        color = body.get("color")
        if not isinstance(name, str) or not name.strip():
            problems.append(f"{label} needs a name")
            name = gid
        if not isinstance(color, str) or not color.strip():
            problems.append(f"{label} needs a color")
            color = ""
        groups[gid] = Group(id=gid, name=name, color=color)
    return groups or None


def _build_rules(raw, problems):
    if not isinstance(raw, dict):
        problems.append("board.rules must be an object")
        return None
    allowed = {key for key, _, _ in _RULE_FIELDS}
    _exact_keys(raw, allowed, "rules", problems)
    values = {}
    ok = True
    for key, attr, minimum in _RULE_FIELDS:
        parsed = _integer(raw.get(key), f"rules.{key}", problems, minimum=minimum)
        if parsed is None:
            ok = False
        else:
            values[attr] = parsed
    if not ok:
        return None
    return Rules(**values)


def _build_nodes(raw, problems):
    if not isinstance(raw, list) or not raw:
        problems.append("board.nodes must be a non-empty list")
        return None
    nodes = {}
    failed = False
    for index, raw_node in enumerate(raw):
        label = f"node [{index}]"
        if not isinstance(raw_node, dict):
            problems.append(f"{label} must be an object")
            failed = True
            continue
        extra = set(raw_node) - _NODE_REQUIRED - _NODE_OPTIONAL
        missing = _NODE_REQUIRED - set(raw_node)
        for key in sorted(extra):
            problems.append(f"{label} has unexpected {key}")
        for key in sorted(missing):
            problems.append(f"{label} missing {key}")
        node_id = raw_node.get("id")
        if isinstance(node_id, str) and node_id:
            label = f"node {node_id}"
        else:
            problems.append(f"{label} needs a string id")
            failed = True
            continue
        if node_id in nodes:
            problems.append(f"duplicate node id {node_id}")
            failed = True
            continue
        name = raw_node.get("name")
        if not isinstance(name, str) or not name.strip():
            problems.append(f"{label} needs a name")
            failed = True
            name = node_id
        kind = raw_node.get("kind")
        if kind not in KINDS:
            problems.append(f"{label} has unknown kind {kind!r}")
            failed = True
            kind = "space"
        nxt = raw_node.get("next")
        if (
            not isinstance(nxt, list)
            or not nxt
            or not all(isinstance(item, str) and item for item in nxt)
        ):
            problems.append(f"{label} next must be a list of node ids")
            failed = True
            nxt = []
        if "start" in raw_node and not isinstance(raw_node.get("start"), bool):
            problems.append(f"{label} start must be a boolean")
            failed = True
        deed = _build_deed(raw_node.get("deed"), label, problems) if "deed" in raw_node else None
        bonus = _build_bonus(raw_node.get("bonus"), label, problems) if "bonus" in raw_node else None
        arrival = None
        if "arrivalMinFuel" in raw_node:
            arrival = _integer(
                raw_node.get("arrivalMinFuel"), f"{label} arrivalMinFuel", problems, minimum=1,
            )
            if arrival is None:
                failed = True
        if "deed" in raw_node and deed is None:
            failed = True
        if "bonus" in raw_node and bonus is None:
            failed = True
        nodes[node_id] = Node(
            id=node_id,
            name=name,
            kind=kind,
            next=tuple(nxt),
            start=bool(raw_node.get("start")) if isinstance(raw_node.get("start"), bool) else False,
            deed=deed,
            bonus=bonus,
            arrival_min_fuel=arrival,
        )
    if failed or not nodes:
        return None
    return nodes


def _build_deed(raw, label, problems):
    if not isinstance(raw, dict):
        problems.append(f"{label} deed must be an object")
        return None
    _exact_keys(raw, _DEED_KEYS, f"{label} deed", problems)
    price = _integer(raw.get("price"), f"{label} price", problems, minimum=0)
    group = raw.get("group")
    if not isinstance(group, str) or not group:
        problems.append(f"{label} deed needs a group")
        group = None
    rent = _int_list(raw.get("rent"), f"{label} rent", problems, minimum=0)
    fuel = _int_list(raw.get("fuel"), f"{label} fuel", problems, minimum=0)
    if price is None or group is None or rent is None or fuel is None:
        return None
    return Deed(price=price, group=group, rent=tuple(rent), fuel=tuple(fuel))


def _build_bonus(raw, label, problems):
    if not isinstance(raw, dict):
        problems.append(f"{label} bonus must be an object")
        return None
    _exact_keys(raw, _BONUS_KEYS, f"{label} bonus", problems)
    bonus_type = raw.get("type")
    if bonus_type not in BONUS_TYPES:
        problems.append(f"{label} has unknown bonus {bonus_type!r}")
        return None
    amount = _integer(raw.get("amount"), f"{label} bonus amount", problems, minimum=1)
    if amount is None:
        return None
    return Bonus(type=bonus_type, amount=amount)


def _deed_table_problems(board):
    problems = []
    by_group = {}
    for node in board.nodes.values():
        if node.deed is None:
            continue
        by_group.setdefault(node.deed.group, []).append(node)
    for gid, members in by_group.items():
        if gid not in board.groups:
            continue
        count = len(members)
        rent_lengths = {len(member.deed.rent) for member in members}
        fuel_lengths = {len(member.deed.fuel) for member in members}
        if rent_lengths != {count}:
            problems.append(
                f"group {gid} rent tables must have one entry per deed ({count})"
            )
        if len(fuel_lengths) != 1:
            problems.append(f"group {gid} fuel tables disagree on length")
        elif fuel_lengths != {0} and fuel_lengths != {count}:
            problems.append(
                f"group {gid} fuel tables must be empty or one entry per deed ({count})"
            )
    return problems


def _term_problems(board):
    texts = [board.id, board.ruleset, board.currency, board.fuel_unit, board.bank]
    for group in board.groups.values():
        texts.extend((group.id, group.name, group.color))
    for node in board.nodes.values():
        texts.extend((node.id, node.name, node.kind, *node.next))
        if node.deed is not None:
            texts.append(node.deed.group)
        if node.bonus is not None:
            texts.append(node.bonus.type)
    problems = []
    for text in texts:
        lowered = text.lower()
        for term in FORBIDDEN_TERMS:
            if term in lowered:
                problems.append(f"data contains forbidden term {term!r} in {text!r}")
    return problems


def _reachable(board, origin_id):
    seen = set()
    stack = [origin_id]
    while stack:
        current = stack.pop()
        if current in seen or current not in board.nodes:
            continue
        seen.add(current)
        stack.extend(board.nodes[current].next)
    return seen


def _exact_keys(obj, allowed, label, problems):
    if not isinstance(obj, dict):
        return
    for key in sorted(set(obj) - set(allowed)):
        problems.append(f"{label} has unexpected {key}")
    for key in sorted(set(allowed) - set(obj)):
        problems.append(f"{label} missing {key}")


def _integer(value, label, problems, *, minimum):
    if isinstance(value, bool) or not isinstance(value, int):
        problems.append(f"{label} must be an integer")
        return None
    if value < minimum:
        problems.append(f"{label} must be >= {minimum}")
        return None
    return value


def _int_list(value, label, problems, *, minimum):
    if not isinstance(value, list):
        problems.append(f"{label} must be a list of integers")
        return None
    parsed = []
    ok = True
    for index, item in enumerate(value):
        number = _integer(item, f"{label}[{index}]", problems, minimum=minimum)
        if number is None:
            ok = False
        else:
            parsed.append(number)
    if not ok:
        return None
    return parsed
