"""What a Fusion Pellet costs at the space a ship is on.

Docks sell pellets on their own. A planet or moon sells them only with a
Fuel Depot on it. Earth sells them at the flat price in the rules.
Research labs, Trader Stations, open space, space bars, and gravity
wells do not.

The owner draws for free. Another player's price is that deed's fuel
column, indexed by how many deeds in the group they hold, and the Credits
go to them. The Syndicate sells at the first tier. The turn decides when a
sale is allowed: this module only prices one.
"""

from dataclasses import dataclass

from board import get_board


class FuelError(ValueError):
    """The fuel table or the space cannot answer the question."""


@dataclass(frozen=True)
class FuelSale:
    """Price of one pellet. `payee_id` None means The Syndicate."""

    price: int
    payee_id: str | None


def for_sale(deeds, node_id, buyer_id, board=None):
    """The pellet on offer at `node_id`, or None when this space sells none."""
    board = get_board() if board is None else board
    try:
        node = board.node(node_id)
    except KeyError as exc:
        raise FuelError(str(exc)) from exc
    if node.start:
        return FuelSale(price=board.rules.earth_fuel_price, payee_id=None)
    if node.deed is None or node.kind not in ("dock", "body"):
        return None
    held = deeds.get(node_id)
    if held is None:
        return None
    if node.kind == "body" and not held.has_station:
        return None
    if not node.deed.fuel:
        return None
    if held.owner_id == buyer_id:
        return FuelSale(price=0, payee_id=buyer_id)
    if held.owner_id is None:
        return FuelSale(price=node.deed.fuel[0], payee_id=None)
    return FuelSale(
        price=_tier_price(node, deeds, board, held.owner_id),
        payee_id=held.owner_id,
    )


def can_reach(sale, *, credits, fuel, target, max_fuel):
    """Whether `fuel` can be brought up to `target` by one purchase here.

    A tank already at `target` counts. So does a free tap. A purchase that
    would pass `max_fuel`, or that the Credits cannot cover, does not.
    """
    if fuel >= target:
        return True
    if sale is None or target > max_fuel:
        return False
    need = target - fuel
    return credits >= sale.price * need


def takeover_eligible(deeds, node_id, visitor_id, fuel, board=None):
    """Low tank on someone else's planet or moon with no Fuel Depot.

    The gray band is `low_fuel_threshold` pellets or fewer, measured after
    the move. Docks, labs, and a body that already has a Fuel Depot are not
    eligible. The owner must sell if the visitor takes the offer; the price
    is the deed price, paid to that owner.
    """
    board = get_board() if board is None else board
    try:
        node = board.node(node_id)
    except KeyError as exc:
        raise FuelError(str(exc)) from exc
    if node.kind != "body" or node.deed is None:
        return False
    held = deeds.get(node_id)
    if held is None or held.owner_id in (None, visitor_id) or held.has_station:
        return False
    return fuel <= board.rules.low_fuel_threshold


def owners_in_group(deeds, board, owner_id, group):
    """How many deeds in `group` `owner_id` holds."""
    count = 0
    for node_id, held in deeds.items():
        if held.owner_id != owner_id:
            continue
        node = board.node(node_id)
        if node.deed is not None and node.deed.group == group:
            count += 1
    return count


def _tier_price(node, deeds, board, owner_id):
    table = node.deed.fuel
    count = owners_in_group(deeds, board, owner_id, node.deed.group)
    if count < 1 or count > len(table):
        raise FuelError(
            f"fuel table does not cover {count} deeds in {node.deed.group}"
        )
    return table[count - 1]
