"""Where a roll lands, and what it costs in Fusion pellets.

The walk is the 1986 flight rule. On the canonical map every node has one
successor, except four branches, whose first successor is the exit lane
and whose second keeps the ship in orbit. The walker itself reads whatever
graph it is given. The exit is attempted first. If that lane would
finish on a gravity well, the whole move is flown along the orbit instead.
A pull-well (the single well after Earth, and the one after Venus) never
holds a ship: a roll that would end there lands on the body in front of it.

`legal_moves` is pure. It does not roll dice, charge a player, or decide
rent. Callers pass the distance (a dice total, or that total times a
Solar Flare multiplier) and, when they know it, the pellet tank.

Fuel is applied in the order the turn uses:

1. On a body, a distance the tank cannot pay is not flown. The ship stays
   and spends nothing. Stranding (fewer than `min_fuel_to_depart` pellets
   at the moment of the roll) is an elimination check the turn resolver
   makes before it asks for a move.
2. Otherwise the graph speaks. No landing means the ship stays and spends
   nothing. That is the orbit-well rule, including a ship already on an
   exit lane such as Sinope.
3. A landing spends one pellet per pip when the ship leaves a body,
   including a pull-well that puts the ship back on the body it left.
   Docks, labs, Trader Stations, and open-space lanes spend nothing.
4. A destination with `arrival_min_fuel` is then dropped unless the tank
   already covers it. Sinope is the only such node: choosing it requires
   5 pellets in the tank at decision time, or an immediate refuel up to
   that. Refuel prices are game state, so the caller passes the tank
   *after* any refuel it is committing to. The check is not "pellets left
   after this move"; paying the departure cost may leave the ship short
   of 5, and the next turn's ordinary fuel gate then keeps it there until
   it can pay a clearing roll.
"""

from collections import deque
from dataclasses import dataclass

from board import get_board

STAY_INSUFFICIENT_FUEL = "insufficient_fuel"
STAY_BLOCKED_BY_WELLS = "blocked_by_wells"
STAY_ARRIVAL_FUEL = "arrival_fuel"
STAY_NO_LANDING = "no_landing"


class MovementError(ValueError):
    """The move could not be evaluated. The arguments, not the rules, are wrong."""


@dataclass(frozen=True)
class MoveOption:
    """One legal landing.

    `path` includes the origin and the destination. A rejected exit lane
    is not part of the path: the ship never enters it. `passes_earth` is
    true when Earth sits strictly between the two ends. Landing on Earth
    reports `lands_on_earth` and not a pass, because the land bonus
    replaces the pass bonus. `pulled_back` means a pull-well cancelled the
    last pip and the ship landed on the body in front of that well.
    """

    destination_id: str
    path: tuple
    passes_earth: bool
    lands_on_earth: bool
    pulled_back: bool


@dataclass(frozen=True)
class MovePlan:
    """The whole answer for one roll from one node.

    `options` has length 0 (stay), 1 (fly there), or 2 (the player picks).
    `fuel_cost` is what a landing spends. A stay always costs 0. Every
    option of one plan costs the same amount: the cost depends on the
    origin and the distance, not on which branch is picked.
    `reason` is None when there is a landing.
    """

    origin_id: str
    distance: int
    options: tuple
    fuel_cost: int
    reason: str | None

    @property
    def stayed(self):
        return not self.options

    @property
    def requires_choice(self):
        return len(self.options) > 1

    @property
    def destinations(self):
        return tuple(option.destination_id for option in self.options)


@dataclass(frozen=True)
class _Raw:
    path: tuple
    pulled_back: bool


def departure_fuel_cost(origin, distance, *, moved):
    """Pellets spent to resolve a move that leaves `origin`.

    One pellet per pip, and only for a body. `moved` is false when the
    ship stays (unpaid roll, or wells with nowhere to land). A pull-well
    resolution counts as moved: the roll was flown, even if the ship ends
    on the body it started from.
    """
    if not moved or not origin.consumes_fuel:
        return 0
    return distance


def legal_moves(origin_id, distance, *, fuel=None, board=None):
    """Legal landings for a ship at `origin_id` moving `distance` spaces.

    Omit `fuel` to evaluate the graph alone. Pass the Fusion-pellet tank
    at decision time to apply the departure gate and the Sinope gate.
    """
    board = get_board() if board is None else board
    distance = _require_distance(distance)
    if fuel is not None:
        fuel = _require_fuel(fuel)
    try:
        origin = board.node(origin_id)
    except KeyError as exc:
        raise MovementError(str(exc)) from exc

    if fuel is not None and origin.consumes_fuel and fuel < distance:
        return _stay(origin_id, distance, STAY_INSUFFICIENT_FUEL)

    raws, blocked = _destinations(board, origin_id, distance)
    if not raws:
        return _stay(origin_id, distance, blocked or STAY_NO_LANDING)

    options = tuple(_option(board, raw) for raw in raws)
    if fuel is not None:
        options = tuple(
            option for option in options
            if _arrival_allowed(board, option.destination_id, fuel)
        )
        if not options:
            return _stay(origin_id, distance, STAY_ARRIVAL_FUEL)

    return MovePlan(
        origin_id=origin_id,
        distance=distance,
        options=options,
        fuel_cost=departure_fuel_cost(origin, distance, moved=True),
        reason=None,
    )


def shortest_path(origin_id, destination_id, *, board=None):
    """Shortest directed path, both ends included.

    Used for Solar Flare advances, which teleport. Dice movement reports
    the path actually flown on each `MoveOption`, because an orbit
    fallback is not always a shortest path.
    """
    board = get_board() if board is None else board
    try:
        board.node(origin_id)
        board.node(destination_id)
    except KeyError as exc:
        raise MovementError(str(exc)) from exc
    if origin_id == destination_id:
        return (origin_id,)

    previous = {origin_id: None}
    queue = deque([origin_id])
    while queue:
        current = queue.popleft()
        for nxt in board.node(current).next:
            if nxt in previous:
                continue
            previous[nxt] = current
            if nxt == destination_id:
                path = [nxt]
                while previous[path[-1]] is not None:
                    path.append(previous[path[-1]])
                path.reverse()
                return tuple(path)
            queue.append(nxt)
    raise MovementError(f"no directed path from {origin_id!r} to {destination_id!r}")


def route_passes_earth(origin_id, destination_id, *, board=None):
    """Whether a teleport from origin to destination passes Earth.

    False when the destination is Earth (that is a landing, not a pass).
    The origin itself does not count as a visit.
    """
    board = get_board() if board is None else board
    return path_passes_earth(shortest_path(origin_id, destination_id, board=board), board.start_id)


def path_passes_earth(path, start_id):
    """Earth strictly between the ends, and the path does not land there."""
    if len(path) < 3 or path[-1] == start_id:
        return False
    return start_id in path[1:-1]


def _destinations(board, origin_id, distance):
    """Graph walk. Returns raw landings and, when there are none, a stay reason."""
    last_branch = None
    remain_at_branch = 0
    branch_path = ()
    current = origin_id
    remain = distance
    path = (origin_id,)
    seen = set()
    limit = (distance + 2) * (len(board.nodes) + 1)

    for _ in range(limit):
        state = (current, remain, last_branch)
        if state in seen:
            return [], STAY_NO_LANDING
        seen.add(state)

        node = board.node(current)
        dests = node.next
        if not dests:
            return [], STAY_NO_LANDING

        if remain <= 0:
            if node.landable:
                return [_Raw(path, pulled_back=False)], None
            if last_branch is None:
                return [], STAY_BLOCKED_BY_WELLS
            current = board.node(last_branch).next[1]
            remain = remain_at_branch - 1
            path = branch_path + (current,)
            continue

        if remain == 1 and len(dests) > 1:
            choices = [
                _Raw(path + (dest_id,), pulled_back=False)
                for dest_id in dests
                if board.node(dest_id).landable
            ]
            if not choices:
                return [], STAY_NO_LANDING
            return choices, None

        if remain == 1 and board.node(dests[0]).kind == "well_pull" and node.landable:
            return [_Raw(path, pulled_back=True)], None

        if len(dests) > 1:
            last_branch = current
            remain_at_branch = remain
            branch_path = path

        current = dests[0]
        remain -= 1
        path = path + (current,)

    return [], STAY_NO_LANDING


def _option(board, raw):
    start_id = board.start_id
    destination = raw.path[-1]
    return MoveOption(
        destination_id=destination,
        path=raw.path,
        passes_earth=path_passes_earth(raw.path, start_id),
        lands_on_earth=destination == start_id,
        pulled_back=raw.pulled_back,
    )


def _arrival_allowed(board, destination_id, fuel):
    minimum = board.node(destination_id).arrival_min_fuel
    if minimum is None:
        return True
    return fuel >= minimum


def _stay(origin_id, distance, reason):
    return MovePlan(
        origin_id=origin_id,
        distance=distance,
        options=(),
        fuel_cost=0,
        reason=reason,
    )


def _require_distance(distance):
    if isinstance(distance, bool) or not isinstance(distance, int) or distance < 1:
        raise MovementError(f"distance must be a positive integer, got {distance!r}")
    return distance


def _require_fuel(fuel):
    if isinstance(fuel, bool) or not isinstance(fuel, int) or fuel < 0:
        raise MovementError(f"fuel must be a non-negative integer, got {fuel!r}")
    return fuel
