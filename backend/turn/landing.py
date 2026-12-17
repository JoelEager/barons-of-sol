"""Landing resolution, purchase offers, takeovers, and rent."""

from dataclasses import replace

from board import get_board
from fuel import takeover_eligible
from .core import (
    _enter_post,
    _node,
    find_player,
    _put_player,
    _require_phase,
    _with_log,
    current_player,
)
from .economy import purchase_price, rent_due
from .model import (
    BUY,
    DEBT,
    TAKEOVER,
    BuyOffer,
    DebtDue,
    DeedState,
    Event,
    TakeoverOffer,
    TurnError,
)


def buy_deed(state, *, board=None):
    """Pay The Syndicate for the deed just offered."""
    board = get_board() if board is None else board
    _require_phase(state, BUY)
    offer = state.pending
    if not isinstance(offer, BuyOffer):
        raise TurnError("no deed is on offer")
    player = current_player(state)
    price = purchase_price(state, offer.node_id, board)
    if price != offer.price:
        raise TurnError("the offered price no longer matches the deed")
    if player.credits < price:
        raise TurnError("not enough Credits")
    deed = state.deeds[offer.node_id]
    deeds = dict(state.deeds)
    deeds[offer.node_id] = DeedState(owner_id=player.id, has_station=deed.has_station)
    player = replace(player, credits=player.credits - price)
    state = _put_player(replace(state, deeds=deeds), player)
    return _enter_post(state, [Event(
        kind="bought", player_id=player.id, node_id=offer.node_id, amount=price,
    )])


def decline_buy(state):
    """Leave the offered deed with The Syndicate. No auction."""
    _require_phase(state, BUY)
    offer = state.pending
    if not isinstance(offer, BuyOffer):
        raise TurnError("no deed is on offer")
    return _enter_post(state, [Event(
        kind="declined_buy",
        player_id=current_player(state).id,
        node_id=offer.node_id,
        amount=offer.price,
    )])


def accept_takeover(state, *, board=None):
    """Pay the owner the deed price and take the planet or moon. No rent."""
    board = get_board() if board is None else board
    _require_phase(state, TAKEOVER)
    offer = state.pending
    if not isinstance(offer, TakeoverOffer):
        raise TurnError("no takeover is on offer")
    player = current_player(state)
    if player.credits < offer.price:
        raise TurnError("not enough Credits")
    held = state.deeds[offer.node_id]
    if held.owner_id != offer.owner_id:
        raise TurnError("that deed changed hands")
    owner = find_player(state, offer.owner_id)
    player = replace(player, credits=player.credits - offer.price)
    owner = replace(owner, credits=owner.credits + offer.price)
    deeds = dict(state.deeds)
    deeds[offer.node_id] = DeedState(owner_id=player.id, has_station=held.has_station)
    state = _put_player(state, player)
    state = _put_player(state, owner)
    state = replace(state, deeds=deeds)
    return _enter_post(state, [Event(
        kind="takeover",
        player_id=player.id,
        other_id=offer.owner_id,
        node_id=offer.node_id,
        amount=offer.price,
    )])


def decline_takeover(state, *, board=None):
    """Refuse the deed and owe the rent instead."""
    board = get_board() if board is None else board
    _require_phase(state, TAKEOVER)
    offer = state.pending
    if not isinstance(offer, TakeoverOffer):
        raise TurnError("no takeover is on offer")
    player = current_player(state)
    return _charge_rent(state, player, board, [Event(
        kind="declined_takeover",
        player_id=player.id,
        other_id=offer.owner_id,
        node_id=offer.node_id,
        amount=offer.price,
    )])


def _arrival_bonuses(state, player, option, board):
    """Earth first, then the Trader Station on the space where the ship stops.

    Landing on Earth pays the land bonus and not the pass bonus as well.
    """
    events = []
    rules = board.rules
    if option.lands_on_earth:
        player = replace(player, credits=player.credits + rules.land_earth_credits)
        state = _put_player(state, player)
        events.append(Event(
            kind="landed_earth", player_id=player.id, amount=rules.land_earth_credits,
        ))
    elif option.passes_earth:
        player = replace(player, credits=player.credits + rules.pass_earth_credits)
        state = _put_player(state, player)
        events.append(Event(
            kind="passed_earth", player_id=player.id, amount=rules.pass_earth_credits,
        ))
    node = _node(board, player.node_id)
    if node.bonus is None:
        return state, player, events
    recipient_id = _station_bonus_recipient(state, player.id, node)
    if recipient_id == player.id:
        return _grant_station_bonus(state, player, node, board, events, visitor_id=player.id)
    owner = find_player(state, recipient_id)
    state, owner, events = _grant_station_bonus(
        state, owner, node, board, events, visitor_id=player.id,
    )
    return state, player, events


def _station_bonus_recipient(state, visitor_id, node):
    """Who collects a Trader Station landing bonus when `visitor_id` stops there."""
    held = state.deeds.get(node.id)
    if held is None or held.owner_id in (None, visitor_id):
        return visitor_id
    return held.owner_id


def _grant_station_bonus(state, recipient, node, board, events, *, visitor_id):
    if node.bonus.type == "credits":
        recipient = replace(recipient, credits=recipient.credits + node.bonus.amount)
        state = _put_player(state, recipient)
        events.append(Event(
            kind="station_bonus",
            player_id=recipient.id,
            node_id=node.id,
            amount=node.bonus.amount,
            detail="credits",
        ))
        return state, recipient, events
    if node.bonus.type != "free_station":
        raise TurnError(f"unknown station bonus {node.bonus.type!r}")
    grant = node.bonus.amount
    if state.station_supply < grant:
        events.append(Event(
            kind="station_unavailable",
            player_id=visitor_id,
            node_id=node.id,
            amount=grant,
        ))
        return state, recipient, events
    recipient = replace(recipient, unplaced_stations=recipient.unplaced_stations + grant)
    state = _put_player(state, recipient)
    state = replace(state, station_supply=state.station_supply - grant)
    events.append(Event(
        kind="station_bonus",
        player_id=recipient.id,
        node_id=node.id,
        amount=grant,
        detail="free_station",
    ))
    return state, recipient, events


def _resolve_landing(state, player, board, events, *, arrived):
    node = _node(board, player.node_id)
    deed = state.deeds.get(player.node_id)
    owned_by_other = (
        node.deed is not None
        and deed is not None
        and deed.owner_id not in (None, player.id)
    )
    # A low tank on a fresh landing may take the deed instead of paying rent.
    # Failing to leave is rent again, not a second chance at the deed.
    if arrived and takeover_eligible(state.deeds, player.node_id, player.id, player.fuel, board):
        price = node.deed.price
        events.append(Event(
            kind="takeover_offer",
            player_id=player.id,
            other_id=deed.owner_id,
            node_id=player.node_id,
            amount=price,
        ))
        pending = TakeoverOffer(player.node_id, price, deed.owner_id)
        return _with_log(replace(state, phase=TAKEOVER, pending=pending), *events)
    # Any move that ends on someone else's deed owes rent: a new landing, a
    # departure that failed, or a full orbit back to the node it left.
    if owned_by_other and node.kind != "station":
        return _charge_rent(state, player, board, events)
    # An unowned deed is offered only on a fresh landing.
    if arrived and node.deed is not None and deed is not None and deed.owner_id is None:
        price = purchase_price(state, player.node_id, board)
        events.append(Event(
            kind="buy_offer", player_id=player.id, node_id=player.node_id, amount=price,
        ))
        return _with_log(
            replace(state, phase=BUY, pending=BuyOffer(player.node_id, price)),
            *events,
        )
    return _enter_post(state, events)


def _charge_rent(state, player, board, events):
    node_id = player.node_id
    amount = rent_due(state, node_id, player.id, board)
    owner_id = state.deeds[node_id].owner_id
    if player.credits < amount:
        events.append(Event(
            kind="debt",
            player_id=player.id,
            other_id=owner_id,
            node_id=node_id,
            amount=amount,
        ))
        pending = DebtDue(
            debtor_id=player.id,
            creditor_id=owner_id,
            amount=amount,
            node_id=node_id,
        )
        return _with_log(replace(state, phase=DEBT, pending=pending), *events)
    owner = find_player(state, owner_id)
    player = replace(player, credits=player.credits - amount)
    owner = replace(owner, credits=owner.credits + amount)
    state = _put_player(state, player)
    state = _put_player(state, owner)
    events.append(Event(
        kind="rent_paid",
        player_id=player.id,
        other_id=owner_id,
        node_id=node_id,
        amount=amount,
    ))
    return _enter_post(state, events)
