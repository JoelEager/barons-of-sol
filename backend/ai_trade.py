"""Deterministic answers to a trade the AI did not open.

Rent is valued from the whole trade's before-and-after ownership. A deed's
buyback price is added once. Credits move at face value. The AI counters
at most once per negotiation, and only by repricing Credits. Deals keep the
credit cushion unless they still grow the AI's Credits.
"""

from dataclasses import replace

from board import get_board
from fuel import owners_in_group
from turn.economy import buyback_price
from turn.model import TradeOffer, TurnError
from turn.trade import MAX_TRADE_COUNTERS, _validate_terms

AI_TRADE_RENT_MULTIPLIER = 3
AI_TRADE_CREDIT_CUSHION = 1000
AI_TRADE_STATION_PREMIUM = 0.3


def plan_ai_trade(state) -> tuple[str, dict]:
    """Accept, decline, or counter the trade the AI is being asked to answer."""
    offer = state.pending
    if not isinstance(offer, TradeOffer):
        raise TurnError("no trade is open")
    ai_id = offer.acting_id
    other_id = offer.partner_id if ai_id == offer.opener_id else offer.opener_id
    given, received, paid, received_credits = _ai_sides(offer, ai_id)
    net = trade_net(
        state, ai_id, other_id, given, received, paid, received_credits,
    )
    ai_credits = _credits(state, ai_id)
    if net >= 0:
        if _cushion_ok(ai_credits, ai_credits - paid + received_credits):
            return ("accept_trade", {})
        return ("decline_trade", {})
    if offer.ai_countered or offer.counters_used >= MAX_TRADE_COUNTERS:
        return ("decline_trade", {})
    countered = _counter_terms(state, offer, ai_id, other_id, paid, received_credits, net)
    if countered is None:
        return ("decline_trade", {})
    give_deeds, give_credits, get_deeds, get_credits = countered
    return ("counter_trade", {
        "give_deeds": list(give_deeds),
        "give_credits": give_credits,
        "get_deeds": list(get_deeds),
        "get_credits": get_credits,
    })


def trade_net(
    state,
    ai_id,
    other_id,
    deeds_given,
    deeds_received,
    credits_paid,
    credits_received,
    board=None,
):
    """Value of the trade to `ai_id`. Positive means the AI comes out ahead."""
    board = get_board() if board is None else board
    after = _ownership_after(state.deeds, ai_id, other_id, deeds_given, deeds_received)
    groups = []
    for node_id in tuple(deeds_given) + tuple(deeds_received):
        group = board.node(node_id).deed.group
        if group not in groups:
            groups.append(group)
    rent_gain = 0
    rent_cost = 0
    for group in groups:
        ai_before = group_income(state.deeds, board, ai_id, group)
        ai_after = group_income(after, board, ai_id, group)
        other_before = group_income(state.deeds, board, other_id, group)
        other_after = group_income(after, board, other_id, group)
        ai_lost = max(0, ai_before - ai_after)
        ai_gained = max(0, ai_after - ai_before)
        other_lost = max(0, other_before - other_after)
        other_gained = max(0, other_after - other_before)
        rent_gain += AI_TRADE_RENT_MULTIPLIER * (ai_gained + other_lost)
        rent_cost += AI_TRADE_RENT_MULTIPLIER * (ai_lost + other_gained)
    buyback_gain = sum(buyback_price(state, node_id, board) for node_id in deeds_received)
    buyback_cost = sum(_ask_price(state, node_id, board) for node_id in deeds_given)
    return (buyback_gain + rent_gain) - (buyback_cost + rent_cost) + credits_received - credits_paid


def _ask_price(state, node_id, board):
    """Buyback price the AI will accept for a deed. Trader Stations carry a
    premium: their landing income never shows up in the rent math."""
    price = buyback_price(state, node_id, board)
    if board.node(node_id).kind == "station":
        price += round(price * AI_TRADE_STATION_PREMIUM)
    return price


def group_income(deeds, board, owner_id, group):
    """Sum of each owned deed's rent at the owner's count in `group`."""
    count = owners_in_group(deeds, board, owner_id, group)
    if count == 0:
        return 0
    total = 0
    for node_id, held in deeds.items():
        if held.owner_id != owner_id:
            continue
        node = board.node(node_id)
        if node.deed is None or node.deed.group != group or not node.deed.rent:
            continue
        if count > len(node.deed.rent):
            raise TurnError(f"rent table does not cover {count} deeds in {group}")
        total += node.deed.rent[count - 1]
    return total


def _counter_terms(state, offer, ai_id, other_id, paid, received_credits, net):
    """Reprice the deal's Credits from scratch; the deed legs stay.

    The counter asks for, or pays, a round figure covering the value gap by
    less than 50 — independent of the Credits originally offered.
    """
    value = net - received_credits + paid
    if value < 0:
        new_paid = 0
        new_received = ((-value + 49) // 50) * 50
    else:
        new_received = 0
        new_paid = (value // 50) * 50
    if ai_id == offer.opener_id:
        give_credits = new_paid
        get_credits = new_received
    else:
        give_credits = new_received
        get_credits = new_paid
    try:
        _validate_terms(
            state,
            offer.opener_id,
            offer.partner_id,
            offer.give_deeds,
            give_credits,
            offer.get_deeds,
            get_credits,
        )
    except TurnError:
        return None
    ai_credits = _credits(state, ai_id)
    if not _cushion_ok(ai_credits, ai_credits - new_paid + new_received):
        return None
    if _credits(state, other_id) < new_received:
        return None
    return offer.give_deeds, give_credits, offer.get_deeds, get_credits


def _ai_sides(offer, ai_id):
    if ai_id == offer.opener_id:
        return offer.give_deeds, offer.get_deeds, offer.give_credits, offer.get_credits
    return offer.get_deeds, offer.give_deeds, offer.get_credits, offer.give_credits


def _ownership_after(deeds, ai_id, other_id, given, received):
    updated = dict(deeds)
    for node_id in given:
        updated[node_id] = replace(updated[node_id], owner_id=other_id)
    for node_id in received:
        updated[node_id] = replace(updated[node_id], owner_id=ai_id)
    return updated


def _cushion_ok(before, after):
    """Post-trade Credits are safe at the cushion, or when the deal grows them."""
    return after >= AI_TRADE_CREDIT_CUSHION or after > before


def _credits(state, player_id):
    for player in state.players:
        if player.id == player_id:
            return player.credits
    raise TurnError(f"unknown player {player_id!r}")
