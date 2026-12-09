"""Solar Flare card resolution and its interactive turn phases."""

from dataclasses import replace

from board import get_board
from flare import get_card
from movement import (
    MovementError,
    MoveOption,
    legal_moves,
    route_passes_earth,
    shortest_path,
)
from .core import (
    _enter_post,
    _put_player,
    _require_dice,
    _require_phase,
    _with_log,
    current_player,
)
from .landing import _arrival_bonuses, _resolve_landing
from .model import (
    CHOOSE_FLARE_DEED,
    CHOOSE_MOVE,
    FLARE_MULTIPLIER,
    POST_ROLL,
    PRE_ROLL,
    SOLAR_FLARE,
    STRANDED,
    ChooseMove,
    DeedState,
    Event,
    FlareChooseDeed,
    FlareMultiplierPending,
    FlareReveal,
    StrandedPending,
    TurnError,
)
from .travel import _apply_option

def play_solar_flare(state, *, board=None):
    """Apply the Solar Flare card `roll` drew."""
    board = get_board() if board is None else board
    _require_phase(state, SOLAR_FLARE)
    pending = state.pending
    if not isinstance(pending, FlareReveal):
        raise TurnError("no Solar Flare card is pending")
    card_id = pending.card_id
    if card_id is None:
        # A save written before the draw moved into `roll` has no card
        # yet; draw now and resolve in the same step.
        if not state.deck:
            raise TurnError("Solar Flare deck is empty")
        card_id = state.deck[0]
        state = replace(state, deck=state.deck[1:] + (card_id,))
        state = _with_log(
            state,
            Event(
                kind="flare_drawn",
                player_id=current_player(state).id,
                detail=card_id,
            ),
        )
    return _resolve_flare_card(state, get_card(card_id), board)

def complete_flare_multiplier(state, dice, *, board=None):
    """Roll for a multiplier card already drawn."""
    board = get_board() if board is None else board
    pending = state.pending
    _require_phase(state, FLARE_MULTIPLIER)
    if not isinstance(pending, FlareMultiplierPending):
        raise TurnError("no multiplier card is waiting for dice")
    dice = _require_dice(dice)
    player = current_player(state)
    state, player, ok = _pay_flare_fuel(state, player, pending.fuel_cost, board)
    if not ok:
        return state
    distance = (dice[0] + dice[1]) * pending.multiplier
    state = replace(state, last_roll=dice, pending=None)
    try:
        plan = legal_moves(player.node_id, distance, fuel=player.fuel, board=board)
    except MovementError as exc:
        raise TurnError(str(exc)) from exc
    if plan.stayed:
        events = [Event(
            kind="flare_multiplier_stay",
            player_id=player.id,
            dice=dice,
            detail=plan.reason,
        )]
        return _resolve_landing(state, player, board, events, arrived=False, stayed=True)
    if plan.requires_choice:
        return _with_log(
            replace(state, phase=CHOOSE_MOVE, pending=ChooseMove(plan.destinations)),
            Event(kind="flare_multiplier_choice", player_id=player.id, dice=dice),
        )
    return _apply_option(state, plan, plan.options[0], board, player)

def choose_flare_deed(state, node_id, *, board=None):
    """Pick the deed a `choose_flare_deed` card resolves against.

    The card's kind fixes the rule (see `flare_deed_targets`); a seizure's
    victim is simply whoever owns the picked deed.
    """
    board = get_board() if board is None else board
    _require_phase(state, CHOOSE_FLARE_DEED)
    pending = state.pending
    if not isinstance(pending, FlareChooseDeed):
        raise TurnError("no deed pick is pending")
    card = get_card(pending.card_id)
    if node_id not in flare_deed_targets(state, card):
        raise TurnError("that deed is not a legal pick for this card")
    player = current_player(state)
    if card.kind == "lose_syndicate":
        owner_id, other_id, event_kind = None, None, "flare_lost_deed"
    elif card.kind == "win_syndicate":
        owner_id, other_id, event_kind = player.id, None, "flare_won_deed"
    else:
        owner_id = player.id
        other_id = state.deeds[node_id].owner_id
        event_kind = "flare_stole_deed"
    deeds = dict(state.deeds)
    deeds[node_id] = DeedState(
        owner_id=owner_id, has_station=state.deeds[node_id].has_station
    )
    return _with_log(
        replace(state, deeds=deeds, phase=POST_ROLL, pending=None),
        Event(
            kind=event_kind,
            player_id=player.id,
            other_id=other_id,
            node_id=node_id,
        ),
    )

def flare_deed_targets(state, card):
    """Deeds a `choose_flare_deed` card can legally point at. Empty for
    cards that do not pick a deed and when the pick would fizzle."""
    player = current_player(state)
    if card.kind == "lose_syndicate":
        return [nid for nid, held in state.deeds.items() if held.owner_id == player.id]
    if card.kind == "win_syndicate":
        return [nid for nid, held in state.deeds.items() if held.owner_id is None]
    if card.kind == "win_player":
        others = {p.id for p in state.players if p.id != player.id and not p.eliminated}
        return [nid for nid, held in state.deeds.items() if held.owner_id in others]
    return []

def _draw_flare(state, board, player, dice, *, event_kind="solar_flare"):
    """Doubles or a space bar turn: draw the top card, then pause on the
    reveal or go straight to the card's interactive phase."""
    if not state.deck:
        raise TurnError("Solar Flare deck is empty")
    card_id = state.deck[0]
    card = get_card(card_id)
    state = replace(state, deck=state.deck[1:] + (card_id,))
    state = _with_log(
        state,
        Event(kind=event_kind, player_id=player.id, node_id=player.node_id, dice=dice),
        Event(kind="flare_drawn", player_id=player.id, detail=card_id),
    )
    if _flare_needs_choice(state, card):
        return _resolve_flare_card(state, card, board)
    return replace(state, phase=SOLAR_FLARE, pending=FlareReveal(card_id))

def _flare_needs_choice(state, card):
    """Cards with their own prompt skip the confirm entirely."""
    if card.kind == "multiplier":
        return True
    if card.kind == "advance" and card.choice_of:
        return True
    return bool(flare_deed_targets(state, card))

def _resolve_flare_card(state, card, board):
    player = current_player(state)
    if card.kind == "advance":
        if card.choice_of:
            return _flare_advance_choice(state, player, card, board)
        return _flare_advance(state, player, card, board)
    if card.kind == "multiplier":
        return replace(
            state,
            phase=FLARE_MULTIPLIER,
            pending=FlareMultiplierPending(card.id, card.multiplier, card.fuel_cost),
        )
    if card.kind == "discover":
        events = []
        if card.credits:
            player = replace(player, credits=player.credits + card.credits)
            events.append(Event(
                kind="flare_discover", player_id=player.id, amount=card.credits,
            ))
        if card.stations:
            if state.station_supply < card.stations:
                events.append(Event(
                    kind="station_unavailable",
                    player_id=player.id,
                    node_id=player.node_id,
                    amount=card.stations,
                ))
            else:
                player = replace(
                    player, unplaced_stations=player.unplaced_stations + card.stations
                )
                state = replace(
                    state, station_supply=state.station_supply - card.stations
                )
                events.append(Event(
                    kind="station_bonus",
                    player_id=player.id,
                    node_id=player.node_id,
                    amount=card.stations,
                    detail="free_station",
                ))
        state = _put_player(state, player)
        return _with_log(replace(state, phase=PRE_ROLL, pending=None), *events)
    if card.kind == "meteor":
        return _flare_meteor(state, player, card, board)
    if card.kind in ("lose_syndicate", "win_syndicate", "win_player"):
        if not flare_deed_targets(state, card):
            return _enter_post(state, [Event(kind="flare_no_effect", player_id=player.id)])
        return replace(
            state,
            phase=CHOOSE_FLARE_DEED,
            pending=FlareChooseDeed(card.id),
        )
    raise TurnError(f"unknown Solar Flare card kind {card.kind!r}")

def choose_flare_destination(state, node_id, *, board=None):
    """Land on the node a `choiceOf` advance card offered."""
    board = get_board() if board is None else board
    _require_phase(state, CHOOSE_MOVE)
    pending = state.pending
    if not isinstance(pending, ChooseMove) or pending.card_id is None:
        raise TurnError("no Solar Flare advance is waiting for a destination")
    if node_id not in pending.destinations:
        raise TurnError(f"{node_id!r} is not one of the offered destinations")
    return _advance_to(
        state, current_player(state), get_card(pending.card_id), node_id, board
    )

def _flare_advance(state, player, card, board):
    state, player, ok = _pay_flare_fuel(state, player, card.fuel_cost, board)
    if not ok:
        return state
    return _advance_to(state, player, card, card.target, board)

def _flare_advance_choice(state, player, card, board):
    """A `choiceOf` advance pays its fuel, then waits on the destination."""
    state, player, ok = _pay_flare_fuel(state, player, card.fuel_cost, board)
    if not ok:
        return state
    destinations = tuple(
        node.id
        for node in board.nodes.values()
        if node.kind == card.choice_of and node.id != player.node_id
    )
    if not destinations:
        return _enter_post(state, [Event(kind="flare_no_effect", player_id=player.id)])
    return _with_log(
        replace(
            state,
            phase=CHOOSE_MOVE,
            pending=ChooseMove(destinations, card_id=card.id),
        ),
        Event(kind="flare_advance_choice", player_id=player.id, detail=card.id),
    )

def _advance_to(state, player, card, target, board):
    """Teleport to `target` and resolve the landing. Fuel is already paid."""
    origin = player.node_id
    path = shortest_path(origin, target, board=board)
    player = replace(player, node_id=target)
    state = _put_player(state, player)
    option = MoveOption(
        destination_id=target,
        path=path,
        passes_earth=route_passes_earth(origin, target, board=board),
        lands_on_earth=target == board.start_id,
        pulled_back=False,
    )
    events = [Event(
        kind="flare_advance",
        player_id=player.id,
        node_id=target,
        amount=card.fuel_cost,
        detail=card.id,
        path=path,
    )]
    state, player, bonus_events = _arrival_bonuses(state, player, option, board)
    events.extend(bonus_events)
    return _resolve_landing(state, player, board, events, arrived=True, stayed=False)

def _flare_meteor(state, player, card, board):
    if player.fuel < card.fuel_cost:
        return _with_log(
            replace(state, phase=STRANDED, pending=StrandedPending(player.id), last_roll=None),
            Event(kind="flare_meteor", player_id=player.id, detail="insufficient_fuel"),
        )
    player = replace(player, fuel=player.fuel - card.fuel_cost)
    state = _put_player(state, player)
    return _enter_post(state, [Event(
        kind="flare_meteor",
        player_id=player.id,
        amount=card.fuel_cost,
    )])

def _pay_flare_fuel(state, player, cost, board):
    if cost <= 0:
        return state, player, True
    if player.fuel < cost:
        state = _with_log(
            replace(state, phase=STRANDED, pending=StrandedPending(player.id), last_roll=None),
            Event(kind="flare_fuel_short", player_id=player.id, amount=cost),
        )
        return state, player, False
    player = replace(player, fuel=player.fuel - cost)
    state = _put_player(state, player)
    return state, player, True
