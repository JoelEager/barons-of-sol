"""Player-to-player trades during the turn owner's free windows and debts.

Only the turn owner opens a negotiation, and the turn does not pass. The
other seat answers, and either side may counter while counters remain.
Deeds (a placed Fuel Depot stays on the deed) and Credits are the only
tradables. Ending the negotiation restores the phase that was interrupted.
"""

from dataclasses import replace

from .core import (
    find_player,
    _put_player,
    _settle_debt_if_paid,
    _with_log,
    current_player,
)
from .model import (
    DEBT,
    POST_ROLL,
    PRE_ROLL,
    TRADE_OFFER,
    DeedState,
    Event,
    TradeOffer,
    TurnError,
)

MAX_TRADE_COUNTERS = 2
MAX_DECLINED_TRADE_NEGOTIATIONS_PER_RECIPIENT_PER_TURN = 2

_OPEN_PHASES = frozenset({PRE_ROLL, POST_ROLL, DEBT})


def propose_trade(
    state,
    recipient_id,
    give_deeds=(),
    give_credits=0,
    get_deeds=(),
    get_credits=0,
):
    """Open a negotiation. Give and get are the opener's side of the deal."""
    if state.phase not in _OPEN_PHASES:
        raise TurnError(
            "a trade can be opened before the roll, after landing, or while "
            f"in debt, currently {state.phase}"
        )
    opener = current_player(state)
    if opener.eliminated:
        raise TurnError("player is eliminated")
    partner = _require_partner(state, opener.id, recipient_id)
    declined = state.trade_declines.get(partner.id, 0)
    if declined >= MAX_DECLINED_TRADE_NEGOTIATIONS_PER_RECIPIENT_PER_TURN:
        raise TurnError("that player has declined two trades this turn")
    give_deeds, give_credits, get_deeds, get_credits = _validate_terms(
        state, opener.id, partner.id, give_deeds, give_credits, get_deeds, get_credits,
    )
    offer = TradeOffer(
        opener_id=opener.id,
        partner_id=partner.id,
        acting_id=partner.id,
        give_deeds=give_deeds,
        give_credits=give_credits,
        get_deeds=get_deeds,
        get_credits=get_credits,
        counters_used=0,
        ai_countered=False,
        prior_phase=state.phase,
        prior_pending=state.pending,
    )
    return _with_log(
        replace(state, phase=TRADE_OFFER, pending=offer),
        Event(
            kind="trade_offered",
            player_id=opener.id,
            other_id=partner.id,
            terms=_terms(offer),
        ),
    )


def accept_trade(state):
    """The acting seat takes the current terms. Ownership is checked again."""
    offer = _require_offer(state)
    _validate_terms(
        state,
        offer.opener_id,
        offer.partner_id,
        offer.give_deeds,
        offer.give_credits,
        offer.get_deeds,
        offer.get_credits,
    )
    deeds = dict(state.deeds)
    for node_id in offer.give_deeds:
        held = deeds[node_id]
        deeds[node_id] = DeedState(owner_id=offer.partner_id, has_station=held.has_station)
    for node_id in offer.get_deeds:
        held = deeds[node_id]
        deeds[node_id] = DeedState(owner_id=offer.opener_id, has_station=held.has_station)
    opener = find_player(state, offer.opener_id)
    partner = find_player(state, offer.partner_id)
    opener = replace(opener, credits=opener.credits - offer.give_credits + offer.get_credits)
    partner = replace(partner, credits=partner.credits + offer.give_credits - offer.get_credits)
    state = _put_player(replace(state, deeds=deeds), opener)
    state = _put_player(state, partner)
    other_id = offer.opener_id if offer.acting_id == offer.partner_id else offer.partner_id
    return _close_trade(state, offer, Event(
        kind="trade_completed",
        player_id=offer.acting_id,
        other_id=other_id,
        terms=_terms(offer),
    ))


def decline_trade(state):
    """The acting seat ends the negotiation. A decline counts toward the cap."""
    offer = _require_offer(state)
    declines = dict(state.trade_declines)
    declines[offer.partner_id] = declines.get(offer.partner_id, 0) + 1
    other_id = offer.opener_id if offer.acting_id == offer.partner_id else offer.partner_id
    state = replace(state, trade_declines=declines)
    return _close_trade(state, offer, Event(
        kind="trade_declined",
        player_id=offer.acting_id,
        other_id=other_id,
        terms=_terms(offer),
    ))


def counter_trade(
    state,
    give_deeds=(),
    give_credits=0,
    get_deeds=(),
    get_credits=0,
):
    """Replace the terms. The same two players stay; the other one answers."""
    offer = _require_offer(state)
    if offer.counters_used >= MAX_TRADE_COUNTERS:
        raise TurnError("no counters left")
    give_deeds, give_credits, get_deeds, get_credits = _validate_terms(
        state,
        offer.opener_id,
        offer.partner_id,
        give_deeds,
        give_credits,
        get_deeds,
        get_credits,
    )
    actor = find_player(state, offer.acting_id)
    next_actor = offer.opener_id if actor.id == offer.partner_id else offer.partner_id
    updated = replace(
        offer,
        acting_id=next_actor,
        give_deeds=give_deeds,
        give_credits=give_credits,
        get_deeds=get_deeds,
        get_credits=get_credits,
        counters_used=offer.counters_used + 1,
        ai_countered=offer.ai_countered or actor.is_ai,
    )
    return _with_log(
        replace(state, pending=updated),
        Event(
            kind="trade_countered",
            player_id=actor.id,
            other_id=next_actor,
            detail=str(updated.counters_used),
            terms=_terms(updated),
        ),
    )


def _close_trade(state, offer, event):
    state = _with_log(
        replace(state, phase=offer.prior_phase, pending=offer.prior_pending),
        event,
    )
    if state.phase == DEBT:
        state = _settle_debt_if_paid(state)
    return state


def _require_offer(state):
    if state.phase != TRADE_OFFER or not isinstance(state.pending, TradeOffer):
        raise TurnError("no trade is open")
    return state.pending


def _require_partner(state, opener_id, recipient_id):
    if not isinstance(recipient_id, str) or not recipient_id or recipient_id == opener_id:
        raise TurnError("choose another player")
    try:
        partner = find_player(state, recipient_id)
    except TurnError as exc:
        raise TurnError("choose another player") from exc
    if partner.eliminated:
        raise TurnError("that player is eliminated")
    return partner


def _validate_terms(state, opener_id, partner_id, give_deeds, give_credits, get_deeds, get_credits):
    give_deeds = _deed_ids(give_deeds, "give_deeds")
    get_deeds = _deed_ids(get_deeds, "get_deeds")
    give_credits = _credits(give_credits, "give_credits")
    get_credits = _credits(get_credits, "get_credits")
    if len(give_deeds) != len(set(give_deeds)) or len(get_deeds) != len(set(get_deeds)):
        raise TurnError("a deed can only be traded once")
    if set(give_deeds) & set(get_deeds):
        raise TurnError("a deed cannot be on both sides")
    if not give_deeds and give_credits == 0:
        raise TurnError("each side must give a deed or Credits")
    if not get_deeds and get_credits == 0:
        raise TurnError("each side must give a deed or Credits")
    if not give_deeds and not get_deeds:
        raise TurnError("a trade must include a deed")
    opener = find_player(state, opener_id)
    partner = find_player(state, partner_id)
    for node_id in give_deeds:
        _require_owned(state, node_id, opener.id)
    for node_id in get_deeds:
        _require_owned(state, node_id, partner.id)
    if give_credits > opener.credits:
        raise TurnError("not enough Credits")
    if get_credits > partner.credits:
        raise TurnError("not enough Credits")
    return give_deeds, give_credits, get_deeds, get_credits


def _require_owned(state, node_id, owner_id):
    held = state.deeds.get(node_id)
    if held is None or held.owner_id != owner_id:
        raise TurnError(f"{node_id} is not held by the player giving it")


def _deed_ids(value, label):
    if isinstance(value, (str, bytes)) or not isinstance(value, (list, tuple)):
        raise TurnError(f"{label} must be a list of deeds")
    ids = []
    for item in value:
        if not isinstance(item, str) or not item:
            raise TurnError(f"{label} must be deed ids")
        ids.append(item)
    return tuple(ids)


def _credits(value, label):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise TurnError(f"{label} must be a non-negative integer")
    return value


def _terms(offer):
    return {
        "opener_id": offer.opener_id,
        "partner_id": offer.partner_id,
        "give_deeds": offer.give_deeds,
        "give_credits": offer.give_credits,
        "get_deeds": offer.get_deeds,
        "get_credits": offer.get_credits,
    }
