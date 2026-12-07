"""The 36-card Solar Flare deck.

Loads `data/solar_flare.json`. Game logic lives in `turn.py`; this file
only supplies card metadata.
"""

import json
import secrets
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent / "data" / "solar_flare.json"


class FlareError(ValueError):
    """The deck file or a card id is not usable."""


@dataclass(frozen=True)
class FlareCard:
    id: str
    kind: str
    title: str
    flavor: str
    target: str | None = None
    fuel_cost: int = 0
    multiplier: int | None = None
    credits: int | None = None


def load_deck(path=None):
    path = DATA_PATH if path is None else Path(path)
    with path.open(encoding="utf-8") as handle:
        data = json.load(handle)
    cards = {}
    order = []
    for raw in data["cards"]:
        card = _parse_card(raw)
        if card.id in cards:
            raise FlareError(f"duplicate card id {card.id}")
        cards[card.id] = card
        order.append(card.id)
    if len(order) != 36:
        raise FlareError(f"expected 36 cards, found {len(order)}")
    return order, cards


@lru_cache(maxsize=1)
def get_cards():
    _, cards = load_deck()
    return cards


def default_deck_order():
    order, _ = load_deck()
    return tuple(order)


def shuffled_deck_order():
    """Return a random permutation of the 36 Solar Flare cards."""
    order = list(default_deck_order())
    secrets.SystemRandom().shuffle(order)
    return tuple(order)


def get_card(card_id):
    try:
        return get_cards()[card_id]
    except KeyError as exc:
        raise FlareError(f"unknown Solar Flare card {card_id!r}") from exc


def _parse_card(raw):
    if not isinstance(raw, dict):
        raise FlareError("each card must be an object")
    kind = raw.get("kind")
    cid = raw.get("id")
    title = raw.get("title")
    flavor = raw.get("flavor")
    if not all(isinstance(x, str) and x for x in (kind, cid, title, flavor)):
        raise FlareError("card needs kind, id, title, and flavor")
    fuel = int(raw.get("fuelCost", 0) or 0)
    target = raw.get("target")
    if kind == "advance":
        if not isinstance(target, str) or not target:
            raise FlareError(f"{cid} advance needs a target")
    multiplier = raw.get("multiplier")
    if kind == "multiplier":
        if not isinstance(multiplier, int) or multiplier < 2:
            raise FlareError(f"{cid} multiplier needs multiplier >= 2")
        fuel = int(raw["fuelCost"])
    credits = raw.get("credits")
    if kind == "discover":
        if not isinstance(credits, int) or credits < 1:
            raise FlareError(f"{cid} discover needs credits")
    if kind == "meteor":
        fuel = int(raw.get("fuelCost", 3))
    return FlareCard(
        id=cid,
        kind=kind,
        title=title,
        flavor=flavor,
        target=target if isinstance(target, str) else None,
        fuel_cost=fuel,
        multiplier=multiplier if isinstance(multiplier, int) else None,
        credits=credits if isinstance(credits, int) else None,
    )